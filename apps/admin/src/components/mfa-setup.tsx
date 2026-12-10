'use client';
// Activation de la double authentification, en trois étapes :
// 1. l'API prépare un secret, affiché en QR code (et en texte pour une saisie à la main) ;
// 2. la personne saisit le premier code de son application, ce qui prouve qu'elle l'a bien
//    enregistré, et l'API active la protection ;
// 3. l'API donne dix codes de secours, affichés une seule fois.

// Résolveur Zod pour React Hook Form.
import { zodResolver } from '@hookform/resolvers/zod';
// Schéma du code, partagé avec l'API.
import { otpSchema } from '@ortm/domain';
// Production du QR code dans le navigateur (le secret ne part vers aucun service extérieur).
import QRCode from 'qrcode';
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
  secondaryButton,
} from './styles';

// Valeurs saisies et validées.
type OtpInput = z.input<typeof otpSchema>;
type OtpOutput = z.output<typeof otpSchema>;

// Secret préparé par l'API.
interface Setup {
  // Secret en base32.
  secret: string;
  // QR code, en image SVG.
  qrCode: string;
}

// Propriétés.
interface MfaSetupProps {
  // Page où aller une fois la protection activée.
  next: string;
}

// Composant.
export function MfaSetup({ next }: MfaSetupProps) {
  // Appel du BFF.
  const bff = useBff();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Secret préparé, puis codes de secours reçus.
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  // Préparation en cours, erreur, et case « codes rangés ».
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  // Formulaire du code.
  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<OtpInput, unknown, OtpOutput>({
    resolver: zodResolver(otpSchema),
    defaultValues: { otp: '' },
  });

  // Étape 1 : l'API prépare un secret.
  const prepare = async () => {
    setPreparing(true);
    setProblem(null);
    try {
      // Secret et adresse « otpauth:// » à transformer en QR code.
      const result = await bff<{ secret: string; otpauthUrl: string }>('/bff/api/auth/mfa/setup', {
        method: 'POST',
      });
      // QR code en SVG, sans marge inutile.
      const svg = await QRCode.toString(result.otpauthUrl, { type: 'svg', margin: 1 });
      setSetup({
        secret: result.secret,
        qrCode: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      });
    } catch (error) {
      // Message clair.
      setProblem(errorMessage(error));
    } finally {
      setPreparing(false);
    }
  };

  // Étape 2 : le premier code active la protection.
  const enable = async (values: OtpOutput) => {
    setProblem(null);
    try {
      // L'API renvoie les codes de secours, une seule fois.
      const result = await bff<{ recoveryCodes: string[] }>('/bff/api/auth/mfa/enable', {
        method: 'POST',
        json: values,
      });
      setCodes(result.recoveryCodes);
    } catch (error) {
      // Code faux ou expiré : on vide le champ.
      resetField('otp');
      setProblem(errorMessage(error));
    }
  };

  // Copie des codes dans le presse-papiers.
  const copy = async () => {
    if (!codes) return;
    await navigator.clipboard.writeText(codes.join('\n'));
    setCopied(true);
  };

  // Téléchargement des codes dans un fichier texte.
  const download = () => {
    if (!codes) return;
    const file = new Blob([`Codes de secours ORTM\n\n${codes.join('\n')}\n`], {
      type: 'text/plain;charset=utf-8',
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'codes-de-secours-ortm.txt';
    link.click();
    URL.revokeObjectURL(link.href);
  };

  // Étape 3 : codes de secours.
  if (codes)
    return (
      <section aria-labelledby="codes-titre" className="mt-6 space-y-4">
        <h2 id="codes-titre" className="text-xl font-bold">
          Vos codes de secours
        </h2>
        <p role="status">
          La double authentification est active. Chaque code ci-dessous permet de se connecter une
          seule fois si vous perdez votre téléphone. Ils ne seront plus jamais affichés.
        </p>
        <ol className="grid max-w-md grid-cols-2 gap-2 font-mono text-lg">
          {codes.map((code) => (
            <li key={code} className="rounded border border-encre-douce/40 bg-papier px-3 py-1">
              {code}
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={copy} className={secondaryButton}>
            {copied ? 'Codes copiés' : 'Copier les codes'}
          </button>
          <button type="button" onClick={download} className={secondaryButton}>
            Télécharger les codes
          </button>
        </div>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={saved}
            onChange={(event) => setSaved(event.target.checked)}
          />
          J’ai rangé ces codes en lieu sûr.
        </label>
        <button
          type="button"
          disabled={!saved}
          onClick={() => navigateTo(next)}
          className={primaryButton}
        >
          Continuer
        </button>
      </section>
    );

  return (
    <div className="mt-6 space-y-5">
      {/* Erreur générale. */}
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {/* Étape 1 : rien n'est encore préparé. */}
      {!setup && (
        <button
          type="button"
          onClick={prepare}
          disabled={!hydrated || preparing}
          className={primaryButton}
        >
          {preparing ? 'Préparation…' : 'Configurer la double authentification'}
        </button>
      )}
      {/* Étape 2 : QR code et saisie du premier code. */}
      {setup && (
        <>
          <p>
            Ouvrez votre application d’authentification (FreeOTP, Aegis, Google Authenticator…) et
            scannez ce QR code.
          </p>
          {/* Le QR code est produit ici même : next/image n'apporterait rien. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={setup.qrCode}
            alt="QR code à scanner avec votre application d’authentification"
            width={200}
            height={200}
            className="rounded border border-encre-douce/40 bg-papier p-2"
          />
          <p>
            Impossible de scanner ? Saisissez cette clé à la main :{' '}
            <code data-testid="cle-mfa" className="font-mono text-lg font-semibold">
              {setup.secret.match(/.{1,4}/g)?.join(' ')}
            </code>
          </p>
          <form
            method="post"
            onSubmit={handleSubmit(enable)}
            noValidate
            className="max-w-xs space-y-3"
          >
            <div>
              <label htmlFor="otp" className={labelClass}>
                Code affiché par l’application
              </label>
              <p id="otp-aide" className={hintClass}>
                6 chiffres, renouvelés toutes les 30 secondes.
              </p>
              <input
                id="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                aria-invalid={errors.otp ? true : undefined}
                aria-describedby={errors.otp ? 'otp-aide otp-erreur' : 'otp-aide'}
                className={inputClass}
                {...register('otp')}
              />
              {errors.otp && (
                <p id="otp-erreur" className={fieldErrorClass}>
                  {errors.otp.message}
                </p>
              )}
            </div>
            <button type="submit" disabled={isSubmitting} className={primaryButton}>
              {isSubmitting ? 'Vérification…' : 'Activer'}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
