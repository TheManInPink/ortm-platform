'use client';
// Changement du mot de passe. Il est obligatoire à la première connexion, quand un
// administrateur a donné un mot de passe provisoire.

// Résolveur Zod pour React Hook Form.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma de l'API (12 caractères au moins pour le nouveau mot de passe).
import { changePasswordSchema } from '@ortm/domain';
// Outils React.
import { useState } from 'react';
// Gestion du formulaire.
import { useForm } from 'react-hook-form';
// Bibliothèque de validation.
import { z } from 'zod';
// Messages de Zod en français.
import '../lib/client/zod-fr';
// Erreurs du BFF.
import { BffError, errorMessage } from '../lib/client/bff';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Changement de page avec rechargement.
import { navigateTo } from '../lib/client/navigate';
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

// Schéma de l'API, avec une confirmation qui doit être identique.
const passwordFormSchema = changePasswordSchema
  .extend({ confirmation: z.string() })
  .refine((values) => values.confirmation === values.newPassword, {
    path: ['confirmation'],
    message: 'Les deux mots de passe ne sont pas identiques.',
  });

// Valeurs du formulaire.
type PasswordValues = z.infer<typeof passwordFormSchema>;

// Champs du formulaire, dans l'ordre d'affichage.
const FIELDS = [
  { name: 'currentPassword', label: 'Mot de passe actuel', autoComplete: 'current-password' },
  { name: 'newPassword', label: 'Nouveau mot de passe', autoComplete: 'new-password' },
  { name: 'confirmation', label: 'Nouveau mot de passe, encore', autoComplete: 'new-password' },
] as const;

// Propriétés.
interface PasswordFormProps {
  // Vrai si le mot de passe actuel est provisoire.
  required: boolean;
  // Page où aller après le changement obligatoire.
  next: string;
}

// Formulaire.
export function PasswordForm({ required, next }: PasswordFormProps) {
  // Appel du BFF.
  const bff = useBff();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Message général : erreur ou réussite.
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Formulaire.
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PasswordValues>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmation: '' },
  });

  // Envoi.
  const onSubmit = async (values: PasswordValues) => {
    // On efface les anciens messages.
    setProblem(null);
    setDone(false);
    try {
      // La confirmation reste dans le navigateur : l'API ne reçoit que les deux mots de passe.
      await bff('/bff/api/auth/password', {
        method: 'POST',
        json: { currentPassword: values.currentPassword, newPassword: values.newPassword },
      });
      // Changement obligatoire : on continue vers la page demandée.
      if (required) {
        navigateTo(next);
        return;
      }
      // Sinon, simple confirmation.
      reset();
      setDone(true);
    } catch (error) {
      if (error instanceof BffError) {
        // Erreurs rattachées à un champ (mot de passe actuel faux, nouveau trop faible).
        const fieldErrors = error.errors.filter(
          (item) => item.field === 'currentPassword' || item.field === 'newPassword',
        );
        for (const item of fieldErrors)
          setError(item.field as 'currentPassword' | 'newPassword', { message: item.message });
        // Nouveau mot de passe identique à l'ancien.
        if (error.code === 'MOT_DE_PASSE_IDENTIQUE')
          setError('newPassword', { message: error.message });
        // Le message est déjà sous le bon champ.
        if (fieldErrors.length > 0 || error.code === 'MOT_DE_PASSE_IDENTIQUE') return;
      }
      // Message général.
      setProblem(errorMessage(error));
    }
  };

  return (
    <form
      method="post"
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="mt-6 max-w-md space-y-5"
    >
      {/* Messages généraux. */}
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {done && (
        <p role="status" className={successClass}>
          Votre mot de passe est changé. Vos autres appareils ont été déconnectés.
        </p>
      )}
      {/* Les trois champs. */}
      {FIELDS.map((field) => (
        <div key={field.name}>
          <label htmlFor={field.name} className={labelClass}>
            {field.label}
          </label>
          {field.name === 'newPassword' && (
            <p id="newPassword-aide" className={hintClass}>
              12 caractères au moins. Une phrase facile à retenir est plus sûre qu’un mot compliqué.
            </p>
          )}
          <input
            id={field.name}
            type="password"
            autoComplete={field.autoComplete}
            aria-invalid={errors[field.name] ? true : undefined}
            aria-describedby={
              [
                field.name === 'newPassword' ? 'newPassword-aide' : '',
                errors[field.name] ? `${field.name}-erreur` : '',
              ]
                .filter(Boolean)
                .join(' ') || undefined
            }
            className={inputClass}
            {...register(field.name)}
          />
          {errors[field.name] && (
            <p id={`${field.name}-erreur`} className={fieldErrorClass}>
              {errors[field.name]?.message}
            </p>
          )}
        </div>
      ))}
      {/* Envoi. */}
      <button type="submit" disabled={!hydrated || isSubmitting} className={primaryButton}>
        {isSubmitting ? 'Enregistrement…' : 'Changer le mot de passe'}
      </button>
    </form>
  );
}
