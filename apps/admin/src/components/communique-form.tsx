'use client';
// Formulaire d'un communiqué du Conseil des ministres : titre, date de la séance, texte, pièce
// jointe et statut. Le schéma est celui de l'API (communiqueSchema de @ortm/domain).
// - Création : POST avec une clé d'idempotence, puis ouverture de la fiche du communiqué.
// - Modification : PUT, qui remplace le communiqué entier.
// Un communiqué publié doit avoir un texte ou une pièce jointe : c'est l'API qui le vérifie.

// Résolveur Zod pour React Hook Form.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma de l'API.
import { communiqueSchema } from '@ortm/domain';
// Navigation de Next.js.
import { useRouter } from 'next/navigation';
// Outils React.
import { useRef, useState } from 'react';
// Gestion du formulaire.
import { useForm } from 'react-hook-form';
// Types déduits du schéma.
import type { z } from 'zod';
// Messages de Zod en français.
import '../lib/client/zod-fr';
// Erreurs du BFF.
import { BffError, errorMessage } from '../lib/client/bff';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Erreurs de l'API placées sous les champs.
import { applyFieldErrors } from '../lib/client/form-errors';
// Alerte avant de quitter la page.
import { useUnsavedChangesWarning } from '../lib/client/unsaved-changes';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Libellés des statuts.
import { PUBLICATION_STATUS_LABELS } from '../lib/labels';
// Formes des données.
import type { AdminCommunique, PublicationStatus } from '../lib/types';
// Pièce jointe.
import { FileUpload, type AttachedFile } from './file-upload';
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
type FormInput = z.input<typeof communiqueSchema>;
type FormOutput = z.output<typeof communiqueSchema>;

// Champs de l'API et champs du formulaire (les mêmes noms).
const FIELDS = {
  title: 'title',
  sessionDate: 'sessionDate',
  body: 'body',
  documentId: 'documentId',
  status: 'status',
} as const;

// Statuts proposés, dans l'ordre du cycle.
const STATUSES: PublicationStatus[] = ['BROUILLON', 'PUBLIE', 'ARCHIVE'];

// Valeurs de départ du formulaire.
function valuesOf(communique?: AdminCommunique): FormInput {
  // Nouveau communiqué : brouillon vide.
  if (!communique)
    return { title: '', sessionDate: '', body: '', documentId: null, status: 'BROUILLON' };
  // Communiqué existant.
  return {
    title: communique.title,
    sessionDate: communique.sessionDate,
    body: communique.body,
    documentId: communique.documentId,
    status: communique.status,
  };
}

// Fichier affiché d'après le communiqué.
function fileOf(communique?: AdminCommunique): AttachedFile | null {
  if (!communique?.fileName) return null;
  return {
    name: communique.fileName,
    sizeBytes: communique.file?.sizeBytes,
    // Média, pour l'ouvrir par un lien signé, et état de son analyse antivirus.
    mediaId: communique.documentId ?? undefined,
    scanStatus: communique.fileScanStatus,
  };
}

// Propriétés.
interface CommuniqueFormProps {
  // Communiqué à modifier ; absent pour une création.
  communique?: AdminCommunique;
}

// Formulaire.
export function CommuniqueForm({ communique }: CommuniqueFormProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  const router = useRouter();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Pièce jointe affichée.
  const [file, setFile] = useState(fileOf(communique));
  // Messages.
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Clé d'idempotence de la création, gardée tant que l'envoi n'a pas abouti.
  const idempotencyKey = useRef<string | null>(null);
  // Formulaire validé par le schéma de l'API.
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(communiqueSchema),
    defaultValues: valuesOf(communique),
  });

  // Alerte avant de quitter la page avec des modifications non enregistrées.
  useUnsavedChangesWarning(isDirty && !isSubmitting);

  // Envoi.
  const onSubmit = async (values: FormOutput) => {
    // On efface les anciens messages.
    setProblem(null);
    setSaved(false);
    try {
      // Création : le nouveau communiqué, puis sa fiche.
      if (!communique) {
        idempotencyKey.current ??= crypto.randomUUID();
        const created = await bff<AdminCommunique>('/bff/api/admin/communiques', {
          method: 'POST',
          json: values,
          idempotencyKey: idempotencyKey.current,
        });
        // Plus rien en attente : l'alerte de sortie ne se déclenche pas.
        reset(values);
        router.push(`/communiques/${created.id}?enregistre=1`);
        return;
      }
      // Modification : le communiqué entier est remplacé.
      const updated = await bff<AdminCommunique>(`/bff/api/admin/communiques/${communique.id}`, {
        method: 'PUT',
        json: values,
      });
      // Le formulaire repart de la version enregistrée.
      reset(valuesOf(updated));
      setFile(fileOf(updated));
      setSaved(true);
      router.refresh();
    } catch (error) {
      // Après une vraie réponse du serveur, une nouvelle création aura une nouvelle clé.
      if (!(error instanceof BffError) || error.status !== 0) idempotencyKey.current = null;
      // Erreurs sous les champs, puis message général.
      applyFieldErrors(error, FIELDS, setError);
      setProblem(errorMessage(error));
    }
  };

  return (
    <form method="post" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
      {/* Messages généraux. */}
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {saved && (
        <p role="status" className={successClass}>
          Communiqué enregistré.
        </p>
      )}
      {/* Titre. */}
      <div>
        <label htmlFor="title" className={labelClass}>
          Titre
        </label>
        <input
          id="title"
          type="text"
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? 'title-erreur' : undefined}
          className={inputClass}
          {...register('title')}
        />
        {errors.title && (
          <p id="title-erreur" className={fieldErrorClass}>
            {errors.title.message}
          </p>
        )}
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        {/* Date de la séance. */}
        <div>
          <label htmlFor="sessionDate" className={labelClass}>
            Date de la séance
          </label>
          <input
            id="sessionDate"
            type="date"
            aria-invalid={errors.sessionDate ? true : undefined}
            aria-describedby={errors.sessionDate ? 'sessionDate-erreur' : undefined}
            className={inputClass}
            {...register('sessionDate')}
          />
          {errors.sessionDate && (
            <p id="sessionDate-erreur" className={fieldErrorClass}>
              {errors.sessionDate.message}
            </p>
          )}
        </div>
        {/* Statut. */}
        <div>
          <label htmlFor="status" className={labelClass}>
            Statut
          </label>
          <select id="status" className={inputClass} {...register('status')}>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {PUBLICATION_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>
      </div>
      {/* Texte. */}
      <div>
        <label htmlFor="body" className={labelClass}>
          Texte (facultatif avec une pièce jointe)
        </label>
        <p id="body-aide" className={hintClass}>
          HTML simple : paragraphes &lt;p&gt;, intertitres &lt;h2&gt;, listes et liens. Le reste est
          retiré à l’enregistrement.
        </p>
        <textarea
          id="body"
          rows={10}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={errors.body ? 'body-aide body-erreur' : 'body-aide'}
          className={`${inputClass} font-mono text-sm`}
          {...register('body')}
        />
        {errors.body && (
          <p id="body-erreur" className={fieldErrorClass}>
            {errors.body.message}
          </p>
        )}
      </div>
      {/* Pièce jointe : son identifiant fait partie des valeurs envoyées. */}
      <FileUpload
        legend="Pièce jointe"
        file={file}
        onUploaded={(media) => {
          setValue('documentId', media.id, { shouldDirty: true });
          setFile({
            name: media.originalName ?? 'Fichier téléversé',
            sizeBytes: media.sizeBytes,
            mediaId: media.id,
            scanStatus: media.scanStatus ?? null,
          });
        }}
        onRemove={() => {
          setValue('documentId', null, { shouldDirty: true });
          setFile(null);
        }}
      />
      {errors.documentId && <p className={fieldErrorClass}>{errors.documentId.message}</p>}
      {/* Envoi : désactivé pendant la requête. */}
      <button type="submit" disabled={!hydrated || isSubmitting} className={primaryButton}>
        {isSubmitting
          ? 'Enregistrement…'
          : communique
            ? 'Enregistrer les modifications'
            : 'Créer le communiqué'}
      </button>
    </form>
  );
}
