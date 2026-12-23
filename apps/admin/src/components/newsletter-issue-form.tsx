'use client';
// Formulaire d'un nouveau numéro de la lettre d'information. L'envoi part vers tous les abonnés
// confirmés et ne peut pas être annulé : une fenêtre demande donc une confirmation, avec le
// nombre d'abonnés. L'API répond tout de suite ; l'envoi se fait ensuite par la file de tâches,
// et la liste des numéros montre son avancement.

// Résolveur Zod pour React Hook Form.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma de l'API.
import { newsletterIssueSchema } from '@ortm/domain';
// Navigation de Next.js.
import { useRouter } from 'next/navigation';
// Outils React.
import { useState } from 'react';
// Gestion du formulaire.
import { useForm } from 'react-hook-form';
// Types déduits du schéma.
import type { z } from 'zod';
// Messages de Zod en français.
import '../lib/client/zod-fr';
// Erreurs du BFF.
import { errorMessage } from '../lib/client/bff';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Erreurs de l'API placées sous les champs.
import { applyFieldErrors } from '../lib/client/form-errors';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Forme d'un numéro.
import type { NewsletterIssue } from '../lib/types';
// Fenêtre de confirmation.
import { Dialog } from './dialog';
// Styles communs.
import {
  alertClass,
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButton,
  secondaryButton,
  successClass,
} from './styles';

// Valeurs saisies et valeurs validées.
type FormInput = z.input<typeof newsletterIssueSchema>;
type FormOutput = z.output<typeof newsletterIssueSchema>;

// Champs de l'API et champs du formulaire (les mêmes noms).
const FIELDS = { subject: 'subject', body: 'body' } as const;
// Formulaire vide.
const EMPTY: FormInput = { subject: '', body: '' };

// Propriétés.
interface NewsletterIssueFormProps {
  // Abonnés confirmés à cet instant (affiché dans la confirmation).
  confirmed: number;
}

// Formulaire.
export function NewsletterIssueForm({ confirmed }: NewsletterIssueFormProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  const router = useRouter();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Numéro prêt à partir (après validation), en attente de confirmation.
  const [pending, setPending] = useState<FormOutput | null>(null);
  // Envoi en cours et messages.
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  // Formulaire validé par le schéma de l'API.
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(newsletterIssueSchema),
    defaultValues: EMPTY,
  });

  // Saisie valide : on demande confirmation.
  const onSubmit = (values: FormOutput) => {
    setProblem(null);
    setSent(null);
    setPending(values);
  };

  // Envoi confirmé.
  const send = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const issue = await bff<NewsletterIssue>('/bff/api/admin/newsletter/issues', {
        method: 'POST',
        json: pending,
      });
      // Formulaire vidé, fenêtre fermée et liste relue.
      reset(EMPTY);
      setPending(null);
      setSent(`« ${issue.subject} » part vers les abonnés. Suivez l’envoi dans la liste.`);
      router.refresh();
    } catch (error) {
      // Champ refusé par l'API, droit retiré, réseau coupé...
      setPending(null);
      applyFieldErrors(error, FIELDS, setError);
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      method="post"
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-labelledby="lettre-titre"
      className="space-y-4 rounded border border-encre-douce/30 bg-papier p-4"
    >
      <h2 id="lettre-titre" className="text-xl font-bold">
        Nouveau numéro
      </h2>
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {sent && (
        <p role="status" className={successClass}>
          {sent}
        </p>
      )}
      {/* Objet du courriel. */}
      <div>
        <label htmlFor="subject" className={labelClass}>
          Objet
        </label>
        <input
          id="subject"
          type="text"
          aria-invalid={errors.subject ? true : undefined}
          aria-describedby={errors.subject ? 'subject-erreur' : undefined}
          className={inputClass}
          {...register('subject')}
        />
        {errors.subject && (
          <p id="subject-erreur" className={fieldErrorClass}>
            {errors.subject.message}
          </p>
        )}
      </div>
      {/* Texte du courriel. */}
      <div>
        <label htmlFor="body" className={labelClass}>
          Texte
        </label>
        <p id="body-aide" className={hintClass}>
          Texte simple. Le lien de désinscription est ajouté à la fin de chaque courriel.
        </p>
        <textarea
          id="body"
          rows={10}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={errors.body ? 'body-aide body-erreur' : 'body-aide'}
          className={inputClass}
          {...register('body')}
        />
        {errors.body && (
          <p id="body-erreur" className={fieldErrorClass}>
            {errors.body.message}
          </p>
        )}
      </div>
      <button type="submit" disabled={!hydrated || busy} className={primaryButton}>
        Envoyer aux abonnés
      </button>
      {/* Confirmation : l'envoi ne s'annule pas. */}
      <Dialog
        role="alertdialog"
        title="Envoyer ce numéro ?"
        open={pending !== null}
        onClose={() => setPending(null)}
      >
        <p>
          « {pending?.subject} » partira vers{' '}
          {confirmed === 0
            ? 'aucun abonné confirmé pour l’instant'
            : `${confirmed} abonné${confirmed > 1 ? 's' : ''} confirmé${confirmed > 1 ? 's' : ''}`}
          . Un envoi ne peut pas être annulé.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void send()}
            disabled={busy}
            className={primaryButton}
          >
            {busy ? 'Envoi…' : 'Confirmer l’envoi'}
          </button>
          <button type="button" onClick={() => setPending(null)} className={secondaryButton}>
            Annuler
          </button>
        </div>
      </Dialog>
    </form>
  );
}
