'use client';
// Formulaire des réglages du site : nom, logo, photo du bloc « Communiqué du Conseil des
// ministres », coordonnées, réseaux sociaux et principe des quatre yeux.
// Les clés de l'API contiennent des points (« contact.email »), que React Hook Form lirait comme
// des objets imbriqués : le formulaire utilise donc ses propres noms, traduits à l'envoi.
// Chaque champ est validé avec la règle de l'API (settingsUpdateSchema de @ortm/domain).

// Résolveur Zod pour React Hook Form.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma de l'API.
import { httpsUrlSchema, settingsUpdateSchema } from '@ortm/domain';
// Navigation de Next.js.
import { useRouter } from 'next/navigation';
// Outils React.
import { useState } from 'react';
// Gestion du formulaire.
import { useForm } from 'react-hook-form';
// Zod, pour le schéma du formulaire.
import { z } from 'zod';
// Messages de Zod en français.
import '../lib/client/zod-fr';
// Erreurs du BFF.
import { errorMessage } from '../lib/client/bff';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Erreurs de l'API placées sous les champs.
import { applyFieldErrors } from '../lib/client/form-errors';
// Alerte avant de quitter la page.
import { useUnsavedChangesWarning } from '../lib/client/unsaved-changes';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Formes des données.
import type { SiteSettings } from '../lib/types';
// Téléversement d'une image publique.
import { HeroUpload } from './hero-upload';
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

// Règles de l'API, champ par champ.
const api = settingsUpdateSchema.shape;
// Adresse d'un réseau social : HTTPS, ou vide pour n'en afficher aucune.
const socialUrl = z
  .string()
  .trim()
  .refine((value) => value === '' || httpsUrlSchema.safeParse(value).success, {
    message: 'Adresse complète commençant par https://, ou rien',
  });

// Schéma du formulaire.
const formSchema = z.object({
  siteName: api['site.name'].unwrap(),
  address: api['contact.address'].unwrap(),
  phone: api['contact.phone'].unwrap(),
  email: api['contact.email'].unwrap(),
  facebook: socialUrl,
  x: socialUrl,
  youtube: socialUrl,
  fourEyes: z.boolean(),
  logoMediaId: z.string().nullable(),
  photoMediaId: z.string().nullable(),
});

// Valeurs saisies et valeurs validées.
type FormInput = z.input<typeof formSchema>;
type FormOutput = z.output<typeof formSchema>;

// Clé de l'API de chaque champ du formulaire.
const API_KEYS: Record<keyof FormInput, string> = {
  siteName: 'site.name',
  address: 'contact.address',
  phone: 'contact.phone',
  email: 'contact.email',
  facebook: 'social.facebook',
  x: 'social.x',
  youtube: 'social.youtube',
  fourEyes: 'editorial.fourEyes',
  logoMediaId: 'site.logoMediaId',
  photoMediaId: 'site.communiquePhotoMediaId',
};

// Champ du formulaire de chaque clé de l'API (pour placer ses erreurs).
const FIELDS = Object.fromEntries(
  Object.entries(API_KEYS).map(([field, key]) => [key, field]),
) as Record<string, keyof FormInput>;

// Texte d'un réglage, ou vide.
function text(settings: SiteSettings, key: string): string {
  const value = settings[key];
  return typeof value === 'string' ? value : '';
}

// Valeurs du formulaire d'après les réglages de l'API.
export function valuesOf(settings: SiteSettings): FormInput {
  return {
    siteName: text(settings, 'site.name'),
    address: text(settings, 'contact.address'),
    phone: text(settings, 'contact.phone'),
    email: text(settings, 'contact.email'),
    facebook: text(settings, 'social.facebook'),
    x: text(settings, 'social.x'),
    youtube: text(settings, 'social.youtube'),
    // Seul « false » écrit explicitement désactive la règle, comme dans l'API.
    fourEyes: settings['editorial.fourEyes'] !== false,
    logoMediaId: text(settings, 'site.logoMediaId') || null,
    photoMediaId: text(settings, 'site.communiquePhotoMediaId') || null,
  };
}

// Corps envoyé à l'API : chaque champ sous sa clé, et les réseaux vides deviennent null.
export function toApiSettings(values: FormOutput): Record<string, unknown> {
  return Object.fromEntries(
    (Object.keys(API_KEYS) as (keyof FormOutput)[]).map((field) => {
      const value = values[field];
      return [API_KEYS[field], value === '' ? null : value];
    }),
  );
}

// Image affichée (adresse et description).
type Preview = { url: string; altText: string } | null;

// Propriétés.
interface SettingsFormProps {
  // Réglages actuels (/admin/settings).
  settings: SiteSettings;
  // Adresses publiques actuelles du logo et de la photo (/settings).
  logoUrl: string | null;
  photoUrl: string | null;
}

// Formulaire.
export function SettingsForm({ settings, logoUrl, photoUrl }: SettingsFormProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  const router = useRouter();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Aperçus des images.
  const [logo, setLogo] = useState<Preview>(
    logoUrl ? { url: logoUrl, altText: 'Logo actuel' } : null,
  );
  const [photo, setPhoto] = useState<Preview>(
    photoUrl ? { url: photoUrl, altText: 'Photo actuelle du Conseil des ministres' } : null,
  );
  // Messages.
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Formulaire.
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(formSchema),
    defaultValues: valuesOf(settings),
  });

  // Alerte avant de quitter la page avec des modifications non enregistrées.
  useUnsavedChangesWarning(isDirty && !isSubmitting);

  // Envoi.
  const onSubmit = async (values: FormOutput) => {
    // On efface les anciens messages.
    setProblem(null);
    setSaved(false);
    try {
      // Tous les réglages du formulaire en une fois : l'API les écrit dans une transaction.
      const updated = await bff<SiteSettings>('/bff/api/admin/settings', {
        method: 'PATCH',
        json: toApiSettings(values),
      });
      // Le formulaire repart des réglages enregistrés.
      reset(valuesOf(updated));
      setSaved(true);
      router.refresh();
    } catch (error) {
      // Erreurs sous les champs, puis message général.
      applyFieldErrors(error, FIELDS, setError);
      setProblem(errorMessage(error));
    }
  };

  // Champ texte avec son étiquette, son aide et son erreur.
  const field = (
    name: Exclude<keyof FormInput, 'fourEyes' | 'logoMediaId' | 'photoMediaId'>,
    label: string,
    options: { type?: string; hint?: string; multiline?: boolean } = {},
  ) => {
    // Identifiants des textes liés au champ.
    const hintId = options.hint ? `${name}-aide` : undefined;
    const errorId = errors[name] ? `${name}-erreur` : undefined;
    const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
    // Propriétés communes au champ simple et à la zone de texte.
    const common = {
      id: name,
      'aria-invalid': errors[name] ? true : undefined,
      'aria-describedby': describedBy,
      className: inputClass,
      ...register(name),
    };
    return (
      <div>
        <label htmlFor={name} className={labelClass}>
          {label}
        </label>
        {options.hint && (
          <p id={hintId} className={hintClass}>
            {options.hint}
          </p>
        )}
        {options.multiline ? (
          <textarea rows={3} {...common} />
        ) : (
          <input type={options.type ?? 'text'} {...common} />
        )}
        {errors[name] && (
          <p id={errorId} className={fieldErrorClass}>
            {errors[name]?.message}
          </p>
        )}
      </div>
    );
  };

  return (
    <form method="post" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-8">
      {/* Messages généraux. */}
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {saved && (
        <p role="status" className={successClass}>
          Réglages enregistrés. Le site les affiche dès sa prochaine page.
        </p>
      )}
      {/* Identité du site. */}
      <fieldset className="space-y-6">
        <legend className="text-xl font-bold">Identité</legend>
        {field('siteName', 'Nom du site')}
        <HeroUpload
          hero={logo}
          texts={{
            legend: 'Logo',
            empty: 'Aucun logo : le site affiche le sigle ORTM en texte.',
            remove: 'Retirer le logo',
            done: 'Logo téléversé. Enregistrez les réglages pour le garder.',
          }}
          onUploaded={(media) => {
            setValue('logoMediaId', media.id, { shouldDirty: true });
            setLogo(media.url ? { url: media.url, altText: media.altText } : null);
          }}
          onRemove={() => {
            setValue('logoMediaId', null, { shouldDirty: true });
            setLogo(null);
          }}
        />
        <HeroUpload
          hero={photo}
          texts={{
            legend: 'Photo du Conseil des ministres',
            empty: 'Aucune photo : le bloc des communiqués s’affiche sans image.',
            remove: 'Retirer la photo',
            done: 'Photo téléversée. Enregistrez les réglages pour la garder.',
          }}
          onUploaded={(media) => {
            setValue('photoMediaId', media.id, { shouldDirty: true });
            setPhoto(media.url ? { url: media.url, altText: media.altText } : null);
          }}
          onRemove={() => {
            setValue('photoMediaId', null, { shouldDirty: true });
            setPhoto(null);
          }}
        />
      </fieldset>
      {/* Coordonnées du pied de page. */}
      <fieldset className="space-y-6">
        <legend className="text-xl font-bold">Coordonnées</legend>
        {field('address', 'Adresse postale', { multiline: true })}
        <div className="grid gap-6 md:grid-cols-2">
          {field('phone', 'Téléphone', { type: 'tel' })}
          {field('email', 'Adresse électronique', { type: 'email' })}
        </div>
      </fieldset>
      {/* Réseaux sociaux. */}
      <fieldset className="space-y-6">
        <legend className="text-xl font-bold">Réseaux sociaux</legend>
        <p className={hintClass}>Laissez un champ vide pour ne pas afficher ce réseau.</p>
        {field('facebook', 'Page Facebook', { type: 'url' })}
        {field('x', 'Compte X', { type: 'url' })}
        {field('youtube', 'Chaîne YouTube', { type: 'url' })}
      </fieldset>
      {/* Règle de la rédaction. */}
      <fieldset className="space-y-2">
        <legend className="text-xl font-bold">Rédaction</legend>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" {...register('fourEyes')} />
          <span>
            Principe des quatre yeux : personne ne peut approuver ni publier son propre article.
          </span>
        </label>
      </fieldset>
      {/* Envoi : désactivé pendant la requête. */}
      <button type="submit" disabled={!hydrated || isSubmitting} className={primaryButton}>
        {isSubmitting ? 'Enregistrement…' : 'Enregistrer les réglages'}
      </button>
    </form>
  );
}
