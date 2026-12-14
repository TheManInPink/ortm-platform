'use client';
// Formulaire de planification d'un direct : titre, description, chaîne et date de début.
// La date est saisie à l'heure de l'ordinateur puis envoyée en UTC. Le direct est créé chez
// YouTube par l'API, puis la régie de ce direct s'ouvre.

// Validation des champs avec Zod.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma de l'API.
import { createLiveSchema } from '@ortm/domain';
// Navigation de Next.js.
import { useRouter } from 'next/navigation';
// Outils React.
import { useRef, useState } from 'react';
// Gestion du formulaire.
import { useForm } from 'react-hook-form';
// Zod, pour le schéma du formulaire.
import { z } from 'zod';
// Messages de Zod en français.
import '../lib/client/zod-fr';
// Erreurs du BFF.
import { BffError, errorMessage } from '../lib/client/bff';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Formes des données.
import type { AdminLive, Channel } from '../lib/types';
// Styles communs.
import {
  alertClass,
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButton,
} from './styles';

// Schéma du formulaire : celui de l'API, avec la date saisie telle quelle (« 2026-12-20T10:00 »)
// et la chaîne choisie dans une liste (vide = aucune).
const formSchema = createLiveSchema.pick({ title: true, description: true }).extend({
  channelId: z.string(),
  scheduledStart: z
    .string()
    .min(1, 'Choisissez la date et l’heure du début')
    .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Date invalide'),
});
// Valeurs saisies et valeurs validées.
type FormInput = z.input<typeof formSchema>;
type FormOutput = z.output<typeof formSchema>;
// Champs du formulaire.
type FieldName = keyof FormInput;
// Champ du formulaire qui correspond à un champ de l'API.
const API_FIELDS: Record<string, FieldName> = {
  title: 'title',
  description: 'description',
  channelId: 'channelId',
  scheduledStartAt: 'scheduledStart',
};

// Propriétés.
interface LivePlanFormProps {
  // Chaînes proposées.
  channels: Channel[];
}

// Formulaire.
export function LivePlanForm({ channels }: LivePlanFormProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  const hydrated = useHydrated();
  const router = useRouter();
  // Message d'erreur général.
  const [problem, setProblem] = useState<string | null>(null);
  // Clé d'idempotence, gardée tant que l'envoi n'a pas abouti (voir le formulaire d'article).
  const idempotencyKey = useRef<string | null>(null);
  // Formulaire.
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(formSchema),
    defaultValues: { title: '', description: '', channelId: '', scheduledStart: '' },
  });

  // Envoi.
  const onSubmit = async (values: FormOutput) => {
    setProblem(null);
    try {
      idempotencyKey.current ??= crypto.randomUUID();
      // Date locale convertie en UTC, chaîne vide convertie en « aucune ».
      const created = await bff<AdminLive>('/bff/api/admin/lives', {
        method: 'POST',
        json: {
          title: values.title,
          description: values.description,
          channelId: values.channelId || null,
          scheduledStartAt: new Date(values.scheduledStart).toISOString(),
        },
        idempotencyKey: idempotencyKey.current,
      });
      // La régie du nouveau direct.
      router.push(`/directs/${created.id}`);
    } catch (error) {
      // Nouvelle clé sauf après une coupure réseau.
      if (!(error instanceof BffError) || error.status !== 0) idempotencyKey.current = null;
      // Erreurs rattachées à un champ (par exemple une date passée).
      if (error instanceof BffError)
        for (const item of error.errors) {
          const field = API_FIELDS[item.field.split('.')[0] ?? ''];
          if (field) setError(field, { message: item.message });
        }
      // Message général.
      setProblem(errorMessage(error));
    }
  };

  // Liens entre un champ, son aide et son erreur.
  const describedBy = (name: FieldName, hint?: string) =>
    [hint, errors[name] ? `${name}-erreur` : undefined].filter(Boolean).join(' ') || undefined;

  return (
    <form method="post" noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {/* Titre affiché sur le site et sur YouTube. */}
      <div>
        <label htmlFor="title" className={labelClass}>
          Titre
        </label>
        <input
          id="title"
          type="text"
          maxLength={100}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={describedBy('title')}
          className={inputClass}
          {...register('title')}
        />
        {errors.title && (
          <p id="title-erreur" className={fieldErrorClass}>
            {errors.title.message}
          </p>
        )}
      </div>
      {/* Description. */}
      <div>
        <label htmlFor="description" className={labelClass}>
          Description
        </label>
        <textarea
          id="description"
          rows={4}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={describedBy('description')}
          className={inputClass}
          {...register('description')}
        />
        {errors.description && (
          <p id="description-erreur" className={fieldErrorClass}>
            {errors.description.message}
          </p>
        )}
      </div>
      {/* Chaîne. */}
      <div>
        <label htmlFor="channelId" className={labelClass}>
          Chaîne
        </label>
        <select
          id="channelId"
          aria-invalid={errors.channelId ? true : undefined}
          aria-describedby={describedBy('channelId')}
          className={inputClass}
          {...register('channelId')}
        >
          <option value="">Aucune chaîne</option>
          {channels.map((channel) => (
            <option key={channel.id} value={channel.id}>
              {channel.name}
            </option>
          ))}
        </select>
        {errors.channelId && (
          <p id="channelId-erreur" className={fieldErrorClass}>
            {errors.channelId.message}
          </p>
        )}
      </div>
      {/* Début prévu. */}
      <div>
        <label htmlFor="scheduledStart" className={labelClass}>
          Début prévu
        </label>
        <p id="scheduledStart-aide" className={hintClass}>
          Heure de votre ordinateur. Le direct pourra démarrer plus tôt depuis la régie.
        </p>
        <input
          id="scheduledStart"
          type="datetime-local"
          aria-invalid={errors.scheduledStart ? true : undefined}
          aria-describedby={describedBy('scheduledStart', 'scheduledStart-aide')}
          className={inputClass}
          {...register('scheduledStart')}
        />
        {errors.scheduledStart && (
          <p id="scheduledStart-erreur" className={fieldErrorClass}>
            {errors.scheduledStart.message}
          </p>
        )}
      </div>
      <button type="submit" disabled={!hydrated || isSubmitting} className={primaryButton}>
        {isSubmitting ? 'Planification…' : 'Planifier le direct'}
      </button>
    </form>
  );
}
