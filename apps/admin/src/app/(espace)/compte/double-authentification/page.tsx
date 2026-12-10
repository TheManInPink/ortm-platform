// Activation de la double authentification. Écran obligatoire pour les administrateurs quand
// l'API l'exige (elle refuse alors leurs autres demandes avec le code MFA_A_ACTIVER).

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Assistant d'activation.
import { MfaSetup } from '../../../../components/mfa-setup';
// Style des liens.
import { linkClass } from '../../../../components/styles';
// Profil, d'abord débarrassé du mot de passe provisoire.
import { requireActor } from '../../../../lib/server/api';
// Adresse de retour sûre.
import { safeNext } from '../../../../lib/session/session';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Double authentification' };

// Propriétés reçues de Next.js.
interface MfaPageProps {
  // Paramètres d'URL : « obligatoire » et « suite ».
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Page.
export default async function MfaPage({ searchParams }: MfaPageProps) {
  // Personne connectée (le mot de passe provisoire passe avant).
  const me = await requireActor();
  // Paramètres.
  const params = await searchParams;
  const suite = params['suite'];
  const next = safeNext(typeof suite === 'string' ? suite : null);
  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Double authentification</h1>
      {me.mfaEnabled ? (
        // Déjà active : rien à faire.
        <>
          <p className="mt-4">La double authentification est active sur votre compte.</p>
          <p className="mt-4">
            <Link href={next} className={linkClass}>
              Continuer
            </Link>
          </p>
        </>
      ) : (
        <>
          {/* Explication de l'écran obligatoire. */}
          {params['obligatoire'] === '1' && (
            <p className="mt-4 max-w-prose rounded border border-jaune-800 bg-jaune-50 p-3">
              Votre rôle exige la double authentification. Activez-la pour continuer.
            </p>
          )}
          <p className="mt-4 max-w-prose">
            En plus du mot de passe, la connexion demandera un code à 6 chiffres affiché par une
            application sur votre téléphone. Un mot de passe volé ne suffit alors plus.
          </p>
          <MfaSetup next={next} />
        </>
      )}
    </main>
  );
}
