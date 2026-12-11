// Page ouverte depuis le lien de désinscription présent dans chaque lettre d'information.

// Types des métadonnées.
import type { Metadata } from 'next';
// Bouton de désinscription (composant client qui lit le jeton).
import { NewsletterToken } from '../../../components/newsletter-token';
// Styles.
import { pageTitle } from '../../../components/styles';

// Page sans intérêt pour un moteur de recherche.
export const metadata: Metadata = {
  title: 'Se désinscrire',
  robots: { index: false, follow: false },
};

// Composant serveur : la page elle-même est statique.
export default function DesinscriptionPage() {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-12">
      <h1 className={pageTitle}>Lettre d’information</h1>
      <NewsletterToken mode="desinscrire" />
    </div>
  );
}
