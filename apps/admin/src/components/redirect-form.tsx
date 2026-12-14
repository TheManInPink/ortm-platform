'use client';
// Formulaire d'une redirection : une ancienne adresse du site (par exemple celle d'un article de
// l'ancien WordPress) envoie vers une page du nouveau site. Le schéma est celui de l'API
// (redirectSchema de @ortm/domain) : on refuse dès la saisie une adresse qui est déjà une page
// du nouveau site. L'API refuse aussi les boucles (A vers B, puis B vers A).
// Enregistrer une ancienne adresse déjà connue remplace sa destination.

// Résolveur Zod pour React Hook Form.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma de l'API.
import { redirectSchema } from '@ortm/domain';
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
// Forme d'une redirection.
import type { RedirectRule } from '../lib/types';
// Styles communs.
import {
  alertClass,
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButton,
  successClass,
} from './styles';

// Valeurs saisies et valeurs validées.
type FormInput = z.input<typeof redirectSchema>;
type FormOutput = z.output<typeof redirectSchema>;

// Champs de l'API et champs du formulaire (les mêmes noms).
const FIELDS = { fromPath: 'fromPath', toPath: 'toPath', permanent: 'permanent' } as const;
// Formulaire vide.
const EMPTY: FormInput = { fromPath: '', toPath: '', permanent: true };

// Formulaire.
export function RedirectForm() {
  // Appel du BFF et navigation.
  const bff = useBff();
  const router = useRouter();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Messages.
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // Formulaire validé par le schéma de l'API.
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(redirectSchema),
    defaultValues: EMPTY,
  });

  // Envoi.
  const onSubmit = async (values: FormOutput) => {
    setProblem(null);
    setSaved(null);
    try {
      const rule = await bff<RedirectRule>('/bff/api/admin/redirects', {
        method: 'PUT',
        json: values,
      });
      // Formulaire vidé pour la suivante, et liste relue.
      reset(EMPTY);
      setSaved(`${rule.fromPath} renvoie maintenant vers ${rule.toPath}.`);
      router.refresh();
    } catch (error) {
      // Boucle, adresse refusée...
      applyFieldErrors(error, FIELDS, setError);
      setProblem(errorMessage(error));
    }
  };

  return (
    <form
      method="post"
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-labelledby="redirection-titre"
      className="space-y-4 rounded border border-encre-douce/30 bg-papier p-4"
    >
      <h2 id="redirection-titre" className="text-xl font-bold">
        Ajouter ou remplacer une redirection
      </h2>
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {saved && (
        <p role="status" className={successClass}>
          {saved}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {/* Ancienne adresse. */}
        <div>
          <label htmlFor="fromPath" className={labelClass}>
            Ancienne adresse
          </label>
          <p id="fromPath-aide" className={hintClass}>
            Chemin seul, par exemple /2023/05/titre-de-l-article
          </p>
          <input
            id="fromPath"
            type="text"
            aria-invalid={errors.fromPath ? true : undefined}
            aria-describedby={errors.fromPath ? 'fromPath-aide fromPath-erreur' : 'fromPath-aide'}
            className={inputClass}
            {...register('fromPath')}
          />
          {errors.fromPath && (
            <p id="fromPath-erreur" className={fieldErrorClass}>
              {errors.fromPath.message}
            </p>
          )}
        </div>
        {/* Destination. */}
        <div>
          <label htmlFor="toPath" className={labelClass}>
            Nouvelle adresse
          </label>
          <p id="toPath-aide" className={hintClass}>
            Page du nouveau site, par exemple /articles/titre-de-l-article
          </p>
          <input
            id="toPath"
            type="text"
            aria-invalid={errors.toPath ? true : undefined}
            aria-describedby={errors.toPath ? 'toPath-aide toPath-erreur' : 'toPath-aide'}
            className={inputClass}
            {...register('toPath')}
          />
          {errors.toPath && (
            <p id="toPath-erreur" className={fieldErrorClass}>
              {errors.toPath.message}
            </p>
          )}
        </div>
      </div>
      {/* Définitive (301) ou temporaire (302). */}
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" {...register('permanent')} />
        <span>
          Redirection définitive (301). Décochez pour une redirection temporaire (302), que les
          moteurs de recherche ne retiennent pas.
        </span>
      </label>
      <button type="submit" disabled={!hydrated || isSubmitting} className={primaryButton}>
        {isSubmitting ? 'Enregistrement…' : 'Enregistrer la redirection'}
      </button>
    </form>
  );
}
