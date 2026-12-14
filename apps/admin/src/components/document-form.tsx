'use client';
// Formulaire d'un document de la Direction : appel d'offres (avec sa date limite), tarifs ou
// biographie d'un ancien directeur général. Le schéma vient de l'API (documentSchema de
// @ortm/domain), avec deux champs saisis en texte : l'année et la date limite.
// - Création : POST avec une clé d'idempotence, puis ouverture de la fiche du document.
// - Modification : PUT, qui remplace le document entier.
// Pour publier, il faut un fichier, sauf pour une biographie rédigée : l'API le vérifie.

// Résolveur Zod pour React Hook Form.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma de l'API et types de documents.
import { DOCUMENT_TYPES, documentSchema } from '@ortm/domain';
// Navigation de Next.js.
import { useRouter } from 'next/navigation';
// Outils React.
import { useRef, useState } from 'react';
// Gestion du formulaire.
import { useForm } from 'react-hook-form';
// Zod, pour les deux champs saisis en texte.
import { z } from 'zod';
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
// Libellés.
import { DOCUMENT_TYPE_LABELS, PUBLICATION_STATUS_LABELS } from '../lib/labels';
// Formes des données.
import type { AdminDocument, PublicationStatus, Region } from '../lib/types';
// Fichier joint.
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

// Schéma du formulaire : celui de l'API, avec l'année et la date limite saisies telles quelles.
const formSchema = documentSchema.omit({ year: true, deadlineAt: true }).extend({
  // Année sur quatre chiffres, ou rien.
  year: z
    .string()
    .trim()
    .refine((value) => value === '' || /^(19[6-9]\d|20\d\d|2100)$/.test(value), {
      message: 'Une année entre 1960 et 2100',
    }),
  // Date et heure de l'ordinateur (« 2026-12-31T17:00 »), ou rien.
  deadline: z.string().refine((value) => value === '' || !Number.isNaN(new Date(value).getTime()), {
    message: 'Date invalide',
  }),
});

// Valeurs saisies et valeurs validées.
type FormInput = z.input<typeof formSchema>;
type FormOutput = z.output<typeof formSchema>;

// Champs de l'API et champs du formulaire.
const FIELDS = {
  type: 'type',
  title: 'title',
  description: 'description',
  mediaId: 'mediaId',
  year: 'year',
  regionId: 'regionId',
  deadlineAt: 'deadline',
  status: 'status',
} as const;

// Statuts proposés, dans l'ordre du cycle.
const STATUSES: PublicationStatus[] = ['BROUILLON', 'PUBLIE', 'ARCHIVE'];

// Date ISO écrite pour un champ datetime-local, à l'heure de l'ordinateur.
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  // Deux chiffres.
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

// Valeurs de départ du formulaire.
function valuesOf(document?: AdminDocument): FormInput {
  // Nouveau document : un appel d'offres en brouillon.
  if (!document)
    return {
      type: 'APPEL_OFFRES',
      title: '',
      description: '',
      mediaId: null,
      year: String(new Date().getFullYear()),
      regionId: null,
      deadline: '',
      status: 'BROUILLON',
    };
  // Document existant.
  return {
    type: document.type,
    title: document.title,
    description: document.description,
    mediaId: document.mediaId,
    year: document.year === null ? '' : String(document.year),
    regionId: document.regionId,
    deadline: toLocalInput(document.deadlineAt),
    status: document.status,
  };
}

// Fichier affiché d'après le document.
function fileOf(document?: AdminDocument): AttachedFile | null {
  if (!document?.fileName) return null;
  return {
    name: document.fileName,
    sizeBytes: document.file?.sizeBytes,
    // Média, pour l'ouvrir par un lien signé, et état de son analyse antivirus.
    mediaId: document.mediaId ?? undefined,
    scanStatus: document.fileScanStatus,
  };
}

// Corps envoyé à l'API à partir des valeurs du formulaire.
export function toApiDocument(values: FormOutput) {
  // Les champs saisis en texte, convertis.
  const { year, deadline, ...rest } = values;
  return {
    ...rest,
    year: year === '' ? null : Number(year),
    // La date limite n'a de sens que pour un appel d'offres.
    deadlineAt:
      values.type === 'APPEL_OFFRES' && deadline !== '' ? new Date(deadline).toISOString() : null,
  };
}

// Propriétés.
interface DocumentFormProps {
  // Document à modifier ; absent pour une création.
  document?: AdminDocument;
  // Régions proposées.
  regions: Region[];
}

// Formulaire.
export function DocumentForm({ document, regions }: DocumentFormProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  const router = useRouter();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Fichier affiché.
  const [file, setFile] = useState(fileOf(document));
  // Messages.
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Clé d'idempotence de la création, gardée tant que l'envoi n'a pas abouti.
  const idempotencyKey = useRef<string | null>(null);
  // Formulaire.
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    watch,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(formSchema),
    defaultValues: valuesOf(document),
  });
  // Type choisi : la date limite n'apparaît que pour un appel d'offres.
  const type = watch('type');

  // Alerte avant de quitter la page avec des modifications non enregistrées.
  useUnsavedChangesWarning(isDirty && !isSubmitting);

  // Envoi.
  const onSubmit = async (values: FormOutput) => {
    // On efface les anciens messages.
    setProblem(null);
    setSaved(false);
    // Corps de l'API.
    const body = toApiDocument(values);
    try {
      // Création : le nouveau document, puis sa fiche.
      if (!document) {
        idempotencyKey.current ??= crypto.randomUUID();
        const created = await bff<AdminDocument>('/bff/api/admin/documents', {
          method: 'POST',
          json: body,
          idempotencyKey: idempotencyKey.current,
        });
        // Plus rien en attente : l'alerte de sortie ne se déclenche pas.
        reset(values);
        router.push(`/direction/${created.id}?enregistre=1`);
        return;
      }
      // Modification : le document entier est remplacé.
      const updated = await bff<AdminDocument>(`/bff/api/admin/documents/${document.id}`, {
        method: 'PUT',
        json: body,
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
          Document enregistré.
        </p>
      )}
      <div className="grid gap-6 md:grid-cols-2">
        {/* Type. */}
        <div>
          <label htmlFor="type" className={labelClass}>
            Type de document
          </label>
          <select id="type" className={inputClass} {...register('type')}>
            {DOCUMENT_TYPES.map((item) => (
              <option key={item} value={item}>
                {DOCUMENT_TYPE_LABELS[item]}
              </option>
            ))}
          </select>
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
      {/* Présentation, ou biographie rédigée. */}
      <div>
        <label htmlFor="description" className={labelClass}>
          Présentation
        </label>
        <p id="description-aide" className={hintClass}>
          Texte simple, 2 000 caractères au plus. Pour une biographie sans fichier, écrivez-la ici.
        </p>
        <textarea
          id="description"
          rows={6}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={
            errors.description ? 'description-aide description-erreur' : 'description-aide'
          }
          className={inputClass}
          {...register('description')}
        />
        {errors.description && (
          <p id="description-erreur" className={fieldErrorClass}>
            {errors.description.message}
          </p>
        )}
      </div>
      <div className="grid gap-6 md:grid-cols-3">
        {/* Année. */}
        <div>
          <label htmlFor="year" className={labelClass}>
            Année (facultative)
          </label>
          <input
            id="year"
            type="text"
            inputMode="numeric"
            aria-invalid={errors.year ? true : undefined}
            aria-describedby={errors.year ? 'year-erreur' : undefined}
            className={inputClass}
            {...register('year')}
          />
          {errors.year && (
            <p id="year-erreur" className={fieldErrorClass}>
              {errors.year.message}
            </p>
          )}
        </div>
        {/* Région : la valeur vide devient null. */}
        <div>
          <label htmlFor="regionId" className={labelClass}>
            Région (facultative)
          </label>
          <select
            id="regionId"
            className={inputClass}
            {...register('regionId', { setValueAs: (value: string | null) => value || null })}
          >
            <option value="">Aucune région</option>
            {regions.map((region) => (
              <option key={region.id} value={region.id}>
                {region.name}
              </option>
            ))}
          </select>
        </div>
        {/* Date limite, seulement pour un appel d'offres. */}
        {type === 'APPEL_OFFRES' && (
          <div>
            <label htmlFor="deadline" className={labelClass}>
              Date limite de dépôt
            </label>
            <input
              id="deadline"
              type="datetime-local"
              aria-invalid={errors.deadline ? true : undefined}
              aria-describedby={errors.deadline ? 'deadline-aide deadline-erreur' : 'deadline-aide'}
              className={inputClass}
              {...register('deadline')}
            />
            <p id="deadline-aide" className={hintClass}>
              À l’heure de cet ordinateur.
            </p>
            {errors.deadline && (
              <p id="deadline-erreur" className={fieldErrorClass}>
                {errors.deadline.message}
              </p>
            )}
          </div>
        )}
      </div>
      {/* Fichier : son identifiant fait partie des valeurs envoyées. */}
      <FileUpload
        legend="Fichier à télécharger"
        file={file}
        onUploaded={(media) => {
          setValue('mediaId', media.id, { shouldDirty: true });
          setFile({
            name: media.originalName ?? 'Fichier téléversé',
            sizeBytes: media.sizeBytes,
            mediaId: media.id,
            scanStatus: media.scanStatus ?? null,
          });
        }}
        onRemove={() => {
          setValue('mediaId', null, { shouldDirty: true });
          setFile(null);
        }}
      />
      {errors.mediaId && <p className={fieldErrorClass}>{errors.mediaId.message}</p>}
      {/* Envoi : désactivé pendant la requête. */}
      <button type="submit" disabled={!hydrated || isSubmitting} className={primaryButton}>
        {isSubmitting
          ? 'Enregistrement…'
          : document
            ? 'Enregistrer les modifications'
            : 'Créer le document'}
      </button>
    </form>
  );
}
