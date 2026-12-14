'use client';
// Formulaire de modification d'un compte : identité, rôle et statut (actif ou suspendu).
// Suspendre un compte ferme toutes ses sessions, et changer son adresse annule les liens déjà
// envoyés : c'est l'API qui s'en charge. Un compte invité s'active par son lien, jamais ici.

// Résolveur Zod pour React Hook Form.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma de l'API.
import { updateUserSchema } from '@ortm/domain';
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
// Libellés des statuts.
import { USER_STATUS_LABELS } from '../lib/labels';
// Formes des données.
import type { AdminUser, RoleInfo } from '../lib/types';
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
const api = updateUserSchema.shape;
// Schéma du formulaire : tous les champs sont présents, la fonction peut rester vide.
const formSchema = z.object({
  displayName: api.displayName.unwrap(),
  email: api.email.unwrap(),
  jobTitle: z.string().trim().max(100),
  role: api.role.unwrap(),
  status: api.status.unwrap(),
});

// Valeurs saisies et valeurs validées.
type FormInput = z.input<typeof formSchema>;
type FormOutput = z.output<typeof formSchema>;
// Champs texte.
type TextField = 'displayName' | 'email' | 'jobTitle';

// Champs de l'API et champs du formulaire (les mêmes noms).
const FIELDS = {
  displayName: 'displayName',
  email: 'email',
  jobTitle: 'jobTitle',
  role: 'role',
  status: 'status',
} as const;

// Valeurs du formulaire d'après le compte.
function valuesOf(user: AdminUser): FormInput {
  return {
    displayName: user.displayName,
    email: user.email,
    jobTitle: user.jobTitle ?? '',
    role: user.role.code,
    // Un compte invité reste « actif » ici : son statut n'est pas envoyé.
    status: user.status === 'SUSPENDU' ? 'SUSPENDU' : 'ACTIF',
  };
}

// Propriétés.
interface UserEditFormProps {
  // Compte à modifier.
  user: AdminUser;
  // Rôles proposés : le rôle actuel, et ceux que la personne connectée peut attribuer.
  roles: Pick<RoleInfo, 'code' | 'label'>[];
}

// Formulaire.
export function UserEditForm({ user, roles }: UserEditFormProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  const router = useRouter();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Messages.
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Formulaire.
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(formSchema),
    defaultValues: valuesOf(user),
  });
  // Un compte invité n'a pas encore de statut à choisir.
  const invited = user.status === 'INVITE';

  // Alerte avant de quitter la page avec des modifications non enregistrées.
  useUnsavedChangesWarning(isDirty && !isSubmitting);

  // Envoi.
  const onSubmit = async (values: FormOutput) => {
    setProblem(null);
    setSaved(false);
    // Corps de l'API : fonction vide = aucune ; pas de statut pour un compte invité.
    // Le rôle n'est envoyé que s'il change : l'API revérifie tout rôle reçu, même identique.
    const { status, role, ...rest } = values;
    const body = {
      ...rest,
      jobTitle: rest.jobTitle || null,
      ...(role === user.role.code ? {} : { role }),
      ...(invited ? {} : { status }),
    };
    try {
      const updated = await bff<AdminUser>(`/bff/api/admin/users/${user.id}`, {
        method: 'PATCH',
        json: body,
      });
      // Le formulaire repart du compte enregistré.
      reset(valuesOf(updated));
      setSaved(true);
      router.refresh();
    } catch (error) {
      // Rang insuffisant, adresse déjà prise...
      applyFieldErrors(error, FIELDS, setError);
      setProblem(errorMessage(error));
    }
  };

  // Champ texte avec son étiquette et son erreur.
  const field = (name: TextField, label: string, type = 'text') => (
    <div>
      <label htmlFor={name} className={labelClass}>
        {label}
      </label>
      <input
        id={name}
        type={type}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `${name}-erreur` : undefined}
        className={inputClass}
        {...register(name)}
      />
      {errors[name] && (
        <p id={`${name}-erreur`} className={fieldErrorClass}>
          {errors[name]?.message}
        </p>
      )}
    </div>
  );

  return (
    <form
      method="post"
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-labelledby="identite-titre"
      className="space-y-6"
    >
      <h2 id="identite-titre" className="text-xl font-bold">
        Identité et rôle
      </h2>
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {saved && (
        <p role="status" className={successClass}>
          Compte enregistré.
        </p>
      )}
      <div className="grid gap-6 md:grid-cols-2">
        {field('displayName', 'Nom affiché')}
        {field('email', 'Adresse électronique', 'email')}
        {field('jobTitle', 'Fonction (facultative)')}
        {/* Rôle. */}
        <div>
          <label htmlFor="role" className={labelClass}>
            Rôle
          </label>
          <select id="role" className={inputClass} {...register('role')}>
            {roles.map((role) => (
              <option key={role.code} value={role.code}>
                {role.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {/* Statut : actif ou suspendu. Un compte invité attend son activation. */}
      {invited ? (
        <p className={hintClass}>
          Ce compte attend son activation : la personne doit suivre le lien de son invitation.
        </p>
      ) : (
        <div>
          <label htmlFor="status" className={labelClass}>
            Statut
          </label>
          <p id="status-aide" className={hintClass}>
            Suspendre le compte ferme aussitôt toutes ses sessions.
          </p>
          <select
            id="status"
            aria-describedby="status-aide"
            className={inputClass}
            {...register('status')}
          >
            <option value="ACTIF">{USER_STATUS_LABELS.ACTIF}</option>
            <option value="SUSPENDU">{USER_STATUS_LABELS.SUSPENDU}</option>
          </select>
        </div>
      )}
      <button type="submit" disabled={!hydrated || isSubmitting} className={primaryButton}>
        {isSubmitting ? 'Enregistrement…' : 'Enregistrer le compte'}
      </button>
    </form>
  );
}
