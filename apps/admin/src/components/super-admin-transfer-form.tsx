'use client';
// Transfert du rôle de Super-Admin, réservé à son titulaire. Il n'y a qu'un Super-Admin : après
// le transfert, la personne connectée devient Administrateur et toutes ses sessions sont
// fermées. L'API redemande le mot de passe et un code de double authentification, et le
// destinataire doit être un compte actif qui a déjà activé sa double authentification.

// Résolveur Zod pour React Hook Form.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma de l'API.
import { transferSuperAdminSchema } from '@ortm/domain';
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
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Styles communs.
import {
  alertClass,
  dangerButton,
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
} from './styles';

// Valeurs saisies et valeurs validées.
type FormInput = z.input<typeof transferSuperAdminSchema>;
type FormOutput = z.output<typeof transferSuperAdminSchema>;

// Propriétés.
interface SuperAdminTransferFormProps {
  // Comptes qui peuvent recevoir le rôle (actifs, double authentification activée).
  candidates: { id: string; displayName: string; email: string }[];
}

// Formulaire.
export function SuperAdminTransferForm({ candidates }: SuperAdminTransferFormProps) {
  // Appel du BFF.
  const bff = useBff();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Message général.
  const [problem, setProblem] = useState<string | null>(null);
  // Formulaire validé par le schéma de l'API.
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(transferSuperAdminSchema),
    defaultValues: { targetUserId: candidates[0]?.id ?? '', password: '', otp: '' },
  });

  // Envoi.
  const onSubmit = async (values: FormOutput) => {
    setProblem(null);
    try {
      await bff('/bff/api/admin/super-admin/transfer', { method: 'POST', json: values });
      // Toutes les sessions sont fermées par l'API : on efface aussi les cookies du navigateur
      // (sans s'arrêter si cela échoue), puis retour à la connexion.
      await bff('/bff/auth/logout', { method: 'POST' }).catch(() => undefined);
      window.location.assign('/connexion');
    } catch (error) {
      // Mot de passe ou code faux, destinataire non conforme...
      setProblem(errorMessage(error));
    }
  };

  // Aucun destinataire possible : on l'explique.
  if (candidates.length === 0)
    return (
      <p className={hintClass}>
        Aucun compte ne peut recevoir le rôle : il faut un compte actif qui a activé sa double
        authentification.
      </p>
    );

  return (
    <form
      method="post"
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-labelledby="transfert-titre"
      className="space-y-4"
    >
      <h2 id="transfert-titre" className="text-xl font-bold">
        Transférer le rôle de Super-Admin
      </h2>
      <p className={hintClass}>
        Vous deviendrez Administrateur et toutes vos sessions seront fermées. Cette action se défait
        seulement par un nouveau transfert, fait par la personne choisie.
      </p>
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {/* Destinataire. */}
      <div>
        <label htmlFor="targetUserId" className={labelClass}>
          Nouveau Super-Admin
        </label>
        <select id="targetUserId" className={inputClass} {...register('targetUserId')}>
          {candidates.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.displayName} ({candidate.email})
            </option>
          ))}
        </select>
      </div>
      {/* Preuve d'identité. */}
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="transfer-password" className={labelClass}>
            Votre mot de passe
          </label>
          <input
            id="transfer-password"
            type="password"
            autoComplete="current-password"
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={errors.password ? 'transfer-password-erreur' : undefined}
            className={inputClass}
            {...register('password')}
          />
          {errors.password && (
            <p id="transfer-password-erreur" className={fieldErrorClass}>
              {errors.password.message}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="transfer-otp" className={labelClass}>
            Code de double authentification
          </label>
          <input
            id="transfer-otp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-invalid={errors.otp ? true : undefined}
            aria-describedby={errors.otp ? 'transfer-otp-erreur' : undefined}
            className={inputClass}
            {...register('otp')}
          />
          {errors.otp && (
            <p id="transfer-otp-erreur" className={fieldErrorClass}>
              {errors.otp.message}
            </p>
          )}
        </div>
      </div>
      <button type="submit" disabled={!hydrated || isSubmitting} className={dangerButton}>
        {isSubmitting ? 'Transfert…' : 'Transférer le rôle'}
      </button>
    </form>
  );
}
