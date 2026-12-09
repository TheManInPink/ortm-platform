// Mise en page commune à toutes les pages du site public.

// Types des métadonnées et de la fenêtre d'affichage.
import type { Metadata, Viewport } from 'next';
// Lien « Aller au contenu » partagé avec le back-office.
import { SkipLink } from '@ortm/ui';
// Styles globaux : Tailwind et thème de l'ORTM.
import './global.css';

// Métadonnées par défaut. Les pages des sous-dossiers donneront leur titre, complété par
// « · ORTM ». La page d'accueil, au même niveau que ce fichier, garde le titre par défaut.
export const metadata: Metadata = {
  title: { default: 'ORTM · Office de Radio et Télévision du Mali', template: '%s · ORTM' },
  description:
    'Site de l’Office de Radio et Télévision du Mali : actualités, journaux, émissions et directs.',
  applicationName: 'ORTM',
};

// Couleur de la barre du navigateur sur mobile (vert foncé du thème).
export const viewport: Viewport = { themeColor: '#29782c' };

// Composant de mise en page.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Langue de la page, utilisée par les lecteurs d'écran et les moteurs de recherche.
    <html lang="fr">
      <body className="min-h-dvh font-sans antialiased">
        {/* Premier élément atteint au clavier. */}
        <SkipLink />
        <header className="bg-papier">
          {/* Bande aux trois couleurs du logo, purement décorative. */}
          <div aria-hidden="true" className="flex h-1.5">
            <span className="flex-1 bg-vert-500" />
            <span className="flex-1 bg-jaune-400" />
            <span className="flex-1 bg-rouge-600" />
          </div>
          {/* Nom du site. Le vrai logo, lu dans les réglages de l'API, arrivera à l'étape 4. */}
          <p className="mx-auto max-w-5xl px-4 py-4 text-2xl font-black text-vert-700 italic">
            ORTM
          </p>
        </header>
        {children}
      </body>
    </html>
  );
}
