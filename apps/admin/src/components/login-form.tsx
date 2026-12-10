'use client';
// Formulaire de connexion en deux temps : identifiant et mot de passe, puis le code de double
// authentification si l'API le demande (réponse MFA_REQUISE).

// Résolveur qui branche un schéma Zod sur React Hook Form.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma de connexion de l'API.
import { loginSchema } from '@ortm/domain';
// Outils React.
import { useEffect, useState } from 'react';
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
} from './styles';

// Valeurs saisies et valeurs validées.
type LoginInput = z.input<typeof loginSchema>;
type LoginOutput = z.output<typeof loginSchema>;

// Formulaire.
export function LoginForm({ next }: { next: string }) {
  // Appel du BFF.
  const bff = useBff();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Le code de vérification est-il demandé ?
  const [needsCode, setNeedsCode] = useState(false);
  // Erreur générale (identifiants refusés, panne...).
  const [problem, setProblem] = useState<string | null>(null);
  // Connexion réussie : la page change, le bouton reste désactivé.
  const [leaving, setLeaving] = useState(false);
  // Formulaire validé par le schéma de l'API.
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput, unknown, LoginOutput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: '', password: '' },
  });

  // Quand le code est demandé, on place le curseur dans son champ.
  useEffect(() => {
    if (needsCode) setFocus('otp');
  }, [needsCode, setFocus]);

  // Envoi.
  const onSubmit = async (values: LoginOutput) => {
    // On efface l'ancienne erreur.
    setProblem(null);
    // Le code est demandé mais pas saisi.
    if (needsCode && !values.otp) {
      setError('otp', { message: 'Saisissez le code à 6 chiffres de votre application.' });
      return;
    }
    try {
      // Le BFF garde les jetons dans des cookies : la réponse n'en contient aucun.
      await bff('/bff/auth/login', { method: 'POST', json: values });
      // Page demandée au départ, rechargée entièrement avec la nouvelle session.
      setLeaving(true);
      navigateTo(next);
    } catch (error) {
      // Mot de passe correct, code de vérification demandé.
      if (error instanceof BffError && error.code === 'MFA_REQUISE') {
        setNeedsCode(true);
        return;
      }
      // Code refusé : on vide le champ pour un nouvel essai.
      if (needsCode) resetField('otp');
      // Message clair.
      setProblem(errorMessage(error));
    }
  };

  // Identifiants des messages, reliés aux champs pour les lecteurs d'écran.
  return (
    <form method="post" onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-5">
      {/* Erreur générale, annoncée dès qu'elle apparaît. */}
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {/* Identifiant. */}
      <div>
        <label htmlFor="identifier" className={labelClass}>
          Adresse électronique ou nom d’utilisateur
        </label>
        <input
          id="identifier"
          type="text"
          autoComplete="username"
          readOnly={needsCode}
          aria-invalid={errors.identifier ? true : undefined}
          aria-describedby={errors.identifier ? 'identifier-erreur' : undefined}
          className={inputClass}
          {...register('identifier')}
        />
        {errors.identifier && (
          <p id="identifier-erreur" className={fieldErrorClass}>
            {errors.identifier.message}
          </p>
        )}
      </div>
      {/* Mot de passe. */}
      <div>
        <label htmlFor="password" className={labelClass}>
          Mot de passe
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          readOnly={needsCode}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? 'password-erreur' : undefined}
          className={inputClass}
          {...register('password')}
        />
        {errors.password && (
          <p id="password-erreur" className={fieldErrorClass}>
            {errors.password.message}
          </p>
        )}
      </div>
      {/* Code de vérification, seulement quand l'API le demande. */}
      {needsCode && (
        <div>
          <label htmlFor="otp" className={labelClass}>
            Code de vérification
          </label>
          <p id="otp-aide" className={hintClass}>
            Le code à 6 chiffres affiché par votre application, ou l’un de vos codes de secours.
          </p>
          <input
            id="otp"
            type="text"
            autoComplete="one-time-code"
            aria-invalid={errors.otp ? true : undefined}
            aria-describedby={errors.otp ? 'otp-aide otp-erreur' : 'otp-aide'}
            className={inputClass}
            {...register('otp', { setValueAs: (value: string) => value || undefined })}
          />
          {errors.otp && (
            <p id="otp-erreur" className={fieldErrorClass}>
              {errors.otp.message}
            </p>
          )}
        </div>
      )}
      {/* Envoi : désactivé pendant la requête, pour ne pas envoyer deux fois. */}
      <button
        type="submit"
        disabled={!hydrated || isSubmitting || leaving}
        className={primaryButton}
      >
        {isSubmitting || leaving ? 'Connexion…' : needsCode ? 'Valider le code' : 'Se connecter'}
      </button>
    </form>
  );
}
