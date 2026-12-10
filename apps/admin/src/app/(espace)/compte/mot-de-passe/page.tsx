// Changement du mot de passe. Écran obligatoire tant que le mot de passe est provisoire.

// Types des métadonnées.
import type { Metadata } from 'next';
// Formulaire.
import { PasswordForm } from '../../../../components/password-form';
// Profil (sans le blocage du mot de passe provisoire : c'est justement ici qu'on le change).
import { getMe } from '../../../../lib/server/api';
// Adresse de retour sûre.
import { safeNext } from '../../../../lib/session/session';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Mot de passe' };

// Propriétés reçues de Next.js.
interface PasswordPageProps {
  // Paramètres d'URL, dont « suite » (page où aller ensuite).
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Page.
export default async function PasswordPage({ searchParams }: PasswordPageProps) {
  // Personne connectée.
  const me = await getMe();
  // Page où aller après un changement obligatoire.
  const suite = (await searchParams)['suite'];
  const next = safeNext(typeof suite === 'string' ? suite : null);
  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Changer mon mot de passe</h1>
      {/* Explication de l'écran obligatoire. */}
      {me.mustChangePassword && (
        <p className="mt-4 max-w-prose rounded border border-jaune-800 bg-jaune-50 p-3">
          Votre mot de passe est provisoire. Choisissez-en un nouveau avant de continuer.
        </p>
      )}
      <PasswordForm required={me.mustChangePassword} next={next} />
    </main>
  );
}
