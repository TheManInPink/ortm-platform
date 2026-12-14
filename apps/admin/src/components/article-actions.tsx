'use client';
// Boutons d'action éditoriale d'un article (soumettre, approuver, publier, archiver...).
// La liste des boutons est calculée par le serveur avec les règles de @ortm/domain : actions
// possibles depuis le statut (availableActions) et permissions de la personne (/auth/me).
// Les actions destructives demandent une confirmation, et certaines un motif ou une date.

// Schéma des actions, partagé avec l'API.
import { articleTransitionSchema, type EditorialAction } from '@ortm/domain';
// Navigation de Next.js.
import { useRouter } from 'next/navigation';
// Outils React.
import { useState } from 'react';
// Messages de Zod en français.
import '../lib/client/zod-fr';
// Erreurs du BFF.
import { BffError, errorMessage } from '../lib/client/bff';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Libellés.
import { ACTION_DONE, ACTION_LABELS } from '../lib/labels';
// Formes des données.
import type { AdminArticle, FieldError } from '../lib/types';
// Fenêtres.
import { ConflictDialog } from './conflict-dialog';
import { Dialog } from './dialog';
// Styles communs.
import {
  alertClass,
  dangerButton,
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButton,
  secondaryButton,
  successClass,
} from './styles';

// Ce qu'il faut demander avant d'envoyer une action.
type Need = 'commentaire' | 'motif' | 'date' | 'confirmation';

// Actions qui ouvrent une fenêtre. Les autres partent au premier clic.
const NEEDS: Partial<Record<EditorialAction | 'SUPPRIMER', Need>> = {
  DEMANDER_CORRECTION: 'commentaire',
  PLANIFIER: 'date',
  PUBLIER: 'confirmation',
  DEPUBLIER: 'motif',
  ARCHIVER: 'motif',
  SUPPRIMER: 'confirmation',
};

// Actions destructives : bouton rouge et confirmation.
const DESTRUCTIVE = new Set<EditorialAction | 'SUPPRIMER'>(['DEPUBLIER', 'ARCHIVER', 'SUPPRIMER']);

// Texte de chaque fenêtre.
const DIALOGS: Partial<
  Record<EditorialAction | 'SUPPRIMER', { title: string; text: string; confirm: string }>
> = {
  DEMANDER_CORRECTION: {
    title: 'Demander une correction',
    text: 'L’article retourne à son auteur avec votre commentaire.',
    confirm: 'Renvoyer à l’auteur',
  },
  PLANIFIER: {
    title: 'Planifier la publication',
    text: 'L’article sera publié automatiquement à la date choisie.',
    confirm: 'Planifier',
  },
  PUBLIER: {
    title: 'Publier cet article ?',
    text: 'Il sera visible tout de suite sur le site public.',
    confirm: 'Publier',
  },
  DEPUBLIER: {
    title: 'Dépublier cet article ?',
    text: 'Il disparaît du site tout de suite et devra repasser par la relecture.',
    confirm: 'Dépublier',
  },
  ARCHIVER: {
    title: 'Archiver cet article ?',
    text: 'Il est retiré du site et de la rédaction. Il pourra être restauré en brouillon.',
    confirm: 'Archiver',
  },
  SUPPRIMER: {
    title: 'Supprimer cet article ?',
    text: 'Il disparaîtra du back-office. Cette action ne peut pas être annulée ici.',
    confirm: 'Supprimer définitivement',
  },
};

// Propriétés.
interface ArticleActionsProps {
  // Article concerné.
  article: Pick<AdminArticle, 'id' | 'version'>;
  // Actions permises, calculées par le serveur.
  actions: EditorialAction[];
  // Droit de supprimer l'article.
  canDelete: boolean;
  // Vrai s'il reste des modifications non enregistrées dans le formulaire.
  blocked: boolean;
}

// Composant.
export function ArticleActions({ article, actions, canDelete, blocked }: ArticleActionsProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  const router = useRouter();
  // Fenêtre ouverte et ce qu'on y saisit.
  const [open, setOpen] = useState<EditorialAction | 'SUPPRIMER' | null>(null);
  const [text, setText] = useState('');
  const [date, setDate] = useState('');
  const [dialogError, setDialogError] = useState<string | null>(null);
  // Envoi en cours, messages et conflit.
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ text: string; details: FieldError[] } | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);

  // Rien à proposer. Le bloc reste pourtant tant qu'il a un message : après « Soumettre »,
  // la page relue n'offre plus d'action à l'autrice, et la confirmation disparaîtrait avec lui.
  if (actions.length === 0 && !canDelete && !message) return null;

  // Traite une erreur de l'API.
  const fail = (error: unknown) => {
    // Conflit de version ou de statut : on propose de recharger.
    if (error instanceof BffError && error.status === 409) {
      setOpen(null);
      setConflict(error.message);
      return;
    }
    // Message, avec le détail des champs (par exemple un article incomplet).
    setOpen(null);
    setProblem({
      text: errorMessage(error),
      details: error instanceof BffError ? error.errors : [],
    });
  };

  // Envoie une action éditoriale.
  const send = async (action: EditorialAction) => {
    // Données propres à l'action.
    const extra =
      NEEDS[action] === 'commentaire'
        ? { comment: text }
        : NEEDS[action] === 'motif'
          ? { reason: text }
          : NEEDS[action] === 'date'
            ? { scheduledAt: date ? new Date(date).toISOString() : '' }
            : {};
    // Vérification avec le schéma de l'API avant l'envoi.
    const parsed = articleTransitionSchema.safeParse({
      action,
      version: article.version,
      ...extra,
    });
    if (!parsed.success) {
      setDialogError(parsed.error.issues[0]?.message ?? 'Données invalides.');
      return;
    }
    setBusy(true);
    try {
      // Une clé par clic confirmé : un double envoi n'applique l'action qu'une fois.
      await bff(`/bff/api/admin/articles/${article.id}/transitions`, {
        method: 'POST',
        json: parsed.data,
        idempotencyKey: crypto.randomUUID(),
      });
      setOpen(null);
      setMessage(ACTION_DONE[action]);
      // La page est relue : nouveau statut, nouvelle version, nouveaux boutons.
      router.refresh();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  // Supprime l'article (suppression logique dans l'API).
  const remove = async () => {
    setBusy(true);
    try {
      await bff(`/bff/api/admin/articles/${article.id}`, { method: 'DELETE' });
      // Retour à la liste, qui affiche une confirmation.
      router.push('/articles?supprime=1');
    } catch (error) {
      fail(error);
      setBusy(false);
    }
  };

  // Ouvre la fenêtre d'une action, ou l'envoie tout de suite.
  const start = (action: EditorialAction | 'SUPPRIMER') => {
    setMessage(null);
    setProblem(null);
    if (!NEEDS[action] && action !== 'SUPPRIMER') return void send(action);
    setText('');
    setDate('');
    setDialogError(null);
    setOpen(action);
  };

  // Ce que demande la fenêtre ouverte.
  const need = open ? NEEDS[open] : undefined;
  const dialog = open ? DIALOGS[open] : undefined;

  return (
    <section aria-labelledby="actions-titre" className="rounded border border-encre-douce/30 p-4">
      <h2 id="actions-titre" className="text-lg font-bold">
        Actions
      </h2>
      {/* Modifications en attente : les actions agiraient sur la version enregistrée. */}
      {blocked && (
        <p className={hintClass}>
          Enregistrez d’abord vos modifications pour changer le statut de l’article.
        </p>
      )}
      {/* Les boutons, désactivés pendant un envoi. */}
      <div className="mt-3 flex flex-wrap gap-3">
        {actions.map((action) => (
          <button
            key={action}
            type="button"
            disabled={!hydrated || busy || blocked}
            onClick={() => start(action)}
            className={DESTRUCTIVE.has(action) ? dangerButton : primaryButton}
          >
            {ACTION_LABELS[action]}
          </button>
        ))}
        {canDelete && (
          <button
            type="button"
            disabled={!hydrated || busy}
            onClick={() => start('SUPPRIMER')}
            className={dangerButton}
          >
            Supprimer
          </button>
        )}
      </div>
      {/* Résultat. */}
      {message && (
        <p role="status" className={`mt-3 ${successClass}`}>
          {message}
        </p>
      )}
      {problem && (
        <div role="alert" className={`mt-3 ${alertClass}`}>
          <p>{problem.text}</p>
          {problem.details.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {problem.details.map((item) => (
                <li key={`${item.field}-${item.message}`}>{item.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {/* Fenêtre de confirmation, de motif ou de date. */}
      <Dialog
        role={open && DESTRUCTIVE.has(open) ? 'alertdialog' : 'dialog'}
        title={dialog?.title ?? ''}
        open={open !== null}
        onClose={() => setOpen(null)}
      >
        <form
          method="post"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (open === 'SUPPRIMER') void remove();
            else if (open) void send(open);
          }}
        >
          <p>{dialog?.text}</p>
          {/* Commentaire ou motif obligatoire. */}
          {(need === 'commentaire' || need === 'motif') && (
            <div className="mt-4">
              <label htmlFor="action-texte" className={labelClass}>
                {need === 'commentaire' ? 'Commentaire pour l’auteur' : 'Motif'}
              </label>
              <textarea
                id="action-texte"
                rows={4}
                value={text}
                onChange={(event) => setText(event.target.value)}
                aria-invalid={dialogError ? true : undefined}
                aria-describedby={dialogError ? 'action-erreur' : undefined}
                className={inputClass}
              />
            </div>
          )}
          {/* Date de publication. */}
          {need === 'date' && (
            <div className="mt-4">
              <label htmlFor="action-date" className={labelClass}>
                Date et heure de publication
              </label>
              <p id="action-date-aide" className={hintClass}>
                Heure de votre ordinateur.
              </p>
              <input
                id="action-date"
                type="datetime-local"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                aria-invalid={dialogError ? true : undefined}
                aria-describedby={
                  dialogError ? 'action-date-aide action-erreur' : 'action-date-aide'
                }
                className={inputClass}
              />
            </div>
          )}
          {dialogError && (
            <p id="action-erreur" className={fieldErrorClass}>
              {dialogError}
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={busy}
              className={open && DESTRUCTIVE.has(open) ? dangerButton : primaryButton}
            >
              {busy ? 'Envoi…' : dialog?.confirm}
            </button>
            <button type="button" onClick={() => setOpen(null)} className={secondaryButton}>
              Annuler
            </button>
          </div>
        </form>
      </Dialog>
      {/* Conflit 409. */}
      <ConflictDialog message={conflict} onClose={() => setConflict(null)} />
    </section>
  );
}
