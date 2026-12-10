// Mise en page commune à toutes les pages du back-office.

// Types des métadonnées et de la fenêtre d'affichage.
import type { Metadata, Viewport } from 'next';
// Cookies de la requête.
import { cookies } from 'next/headers';
// Lien « Aller au contenu » partagé avec le site public.
import { SkipLink } from '@ortm/ui';
// Jeton anti-CSRF transmis aux composants client.
import { CsrfProvider } from '../lib/client/csrf';
// Nom du cookie anti-CSRF.
import { CSRF_COOKIE } from '../lib/session/session';
// Styles globaux : Tailwind et thème de l'ORTM.
import './global.css';

// Métadonnées par défaut. Les pages des sous-dossiers donneront leur titre, complété par
// « · Back-office ORTM ». La page d'accueil, au même niveau, garde le titre par défaut.
export const metadata: Metadata = {
  title: { default: 'Back-office ORTM', template: '%s · Back-office ORTM' },
  description: 'Espace de travail de la rédaction et de la régie de l’ORTM.',
  // Balise <meta name="robots"> sur toutes les pages : jamais indexé, jamais suivi, jamais
  // gardé en cache par un moteur de recherche.
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
};

// Couleur de la barre du navigateur sur mobile (vert foncé du thème).
export const viewport: Viewport = { themeColor: '#29782c' };

// Composant de mise en page.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Jeton anti-CSRF posé par proxy.ts. Le cookie est HttpOnly : c'est le serveur qui donne sa
  // valeur à la page, et un autre site ne peut pas la lire.
  const csrfToken = (await cookies()).get(CSRF_COOKIE)?.value ?? '';
  return (
    // Langue de la page, utilisée par les lecteurs d'écran.
    <html lang="fr">
      <body className="min-h-dvh font-sans antialiased">
        {/* Premier élément atteint au clavier. */}
        <SkipLink />
        <header className="bg-encre">
          {/* Bande aux trois couleurs du logo, purement décorative. */}
          <div aria-hidden="true" className="flex h-1.5">
            <span className="flex-1 bg-vert-500" />
            <span className="flex-1 bg-jaune-400" />
            <span className="flex-1 bg-rouge-600" />
          </div>
          {/* Fond sombre : on voit tout de suite qu'on n'est pas sur le site public. */}
          <p className="mx-auto max-w-5xl px-4 py-4 text-lg font-bold text-papier">
            ORTM <span className="font-normal">· Back-office</span>
          </p>
        </header>
        <CsrfProvider token={csrfToken}>{children}</CsrfProvider>
      </body>
    </html>
  );
}
