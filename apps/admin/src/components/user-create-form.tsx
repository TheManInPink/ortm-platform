'use client';
// Formulaire de création d'un compte. Aucun mot de passe ne circule : l'API envoie à la personne
// un lien d'activation valable 72 heures, et elle choisit elle-même son mot de passe.
// Seuls les rôles de rang inférieur à celui de la personne connectée sont proposés : l'API
// refuserait les autres (pas d'élévation de privilèges).

// Résolveur Zod pour React Hook Form.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma de l'API.
import { createUserSchema } from '@ortm/domain';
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
} from './styles';

// Valeurs saisies et valeurs validées.
type FormInput = z.input<typeof createUserSchema>;
type FormOutput = z.output<typeof createUserSchema>;
// Champs texte du formulaire.
type TextField = 'email' | 'username' | 'displayName' | 'jobTitle';

// Champs de l'API et champs du formulaire (les mêmes noms).
const FIELDS = {
  email: 'email',
  username: 'username',
  displayName: 'displayName',
  jobTitle: 'jobTitle',
  role: 'role',
} as const;

// Propriétés.
interface UserCreateFormProps {
  // Rôles que la personne connectée peut attribuer.
  roles: RoleInfo[];
}

// Formulaire.
export function UserCreateForm({ roles }: UserCreateFormProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  const router = useRouter();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Message général.
  const [problem, setProblem] = useState<string | null>(null);
  // Clé d'idempotence, gardée tant que l'envoi n'a pas abouti.
  const idempotencyKey = useRef<string | null>(null);
  // Formulaire validé par le schéma de l'API. Le rôle par défaut est le plus faible.
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      email: '',
      username: '',
      displayName: '',
      jobTitle: '',
      role: roles.at(-1)?.code ?? 'PERSONNEL',
    },
  });

  // Alerte avant de quitter la page avec des modifications non enregistrées.
  useUnsavedChangesWarning(isDirty && !isSubmitting);

  // Envoi.
  const onSubmit = async (values: FormOutput) => {
    setProblem(null);
    try {
      // Création du compte et envoi de l'invitation.
      idempotencyKey.current ??= crypto.randomUUID();
      const created = await bff<AdminUser>('/bff/api/admin/users', {
        method: 'POST',
        json: { ...values, jobTitle: values.jobTitle || undefined },
        idempotencyKey: idempotencyKey.current,
      });
      // Plus rien en attente, puis la fiche du nouveau compte.
      reset(values);
      router.push(`/comptes/${created.id}?invite=1`);
    } catch (error) {
      // Après une vraie réponse du serveur, un nouvel essai aura une nouvelle clé.
      if (!(error instanceof BffError) || error.status !== 0) idempotencyKey.current = null;
      // Adresse ou identifiant déjà pris, rôle refusé...
      applyFieldErrors(error, FIELDS, setError);
      setProblem(errorMessage(error));
    }
  };

  // Champ texte avec son étiquette, son aide et son erreur.
  const field = (name: TextField, label: string, hint?: string, type = 'text') => (
    <div>
      <label htmlFor={name} className={labelClass}>
        {label}
      </label>
      {hint && (
        <p id={`${name}-aide`} className={hintClass}>
          {hint}
        </p>
      )}
      <input
        id={name}
        type={type}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={
          [hint ? `${name}-aide` : '', errors[name] ? `${name}-erreur` : '']
            .filter(Boolean)
            .join(' ') || undefined
        }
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
    <form method="post" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {field('displayName', 'Nom affiché')}
      {field('email', 'Adresse électronique', 'L’invitation part à cette adresse.', 'email')}
      {field(
        'username',
        'Nom d’utilisateur',
        '3 à 30 caractères : lettres, chiffres, point, tiret.',
      )}
      {field('jobTitle', 'Fonction (facultative)')}
      {/* Rôle. */}
      <div>
        <label htmlFor="role" className={labelClass}>
          Rôle
        </label>
        <select
          id="role"
          aria-invalid={errors.role ? true : undefined}
          className={inputClass}
          {...register('role')}
        >
          {roles.map((role) => (
            <option key={role.code} value={role.code}>
              {role.label}
            </option>
          ))}
        </select>
        {errors.role && <p className={fieldErrorClass}>{errors.role.message}</p>}
      </div>
      <button type="submit" disabled={!hydrated || isSubmitting} className={primaryButton}>
        {isSubmitting ? 'Envoi…' : 'Créer le compte et envoyer l’invitation'}
      </button>
    </form>
  );
}
