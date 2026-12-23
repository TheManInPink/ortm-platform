// Mise en page commune à toutes les pages du site public : en-tête, bandeau « À LA UNE »,
// zone principale, bloc des communiqués et pied de page.

// Types des métadonnées et de la fenêtre d'affichage.
import type { Metadata, Viewport } from 'next';
// Lien « Aller au contenu » partagé avec le back-office.
import { SkipLink } from '@ortm/ui';
// Morceaux de la mise en page.
import { CommuniqueBlock } from '../components/communique-block';
import { SiteFooter } from '../components/site-footer';
import { SiteHeader } from '../components/site-header';
import { Ticker } from '../components/ticker';
// Mesure de la vitesse chez les visiteurs.
import { WebVitals } from '../components/web-vitals';
// Champs Open Graph communs.
import { OPEN_GRAPH_BASE } from '../lib/seo';
// Adresses et règle d'indexation.
import { indexingAllowed, publicApiUrl, siteUrl } from '../lib/api';
// Données communes (réglages, bandeau, communiqués), avec le cache ISR.
import { getLayout } from '../lib/data';
// Styles globaux : Tailwind et thème de l'ORTM.
import './global.css';

// Nom complet utilisé tant que les réglages ne sont pas lus.
const DEFAULT_NAME = 'Office de Radio et Télévision du Mali';

// Métadonnées par défaut, calculées au rendu : l'adresse du site vient de l'environnement.
// Les pages donnent leur titre, complété par « · ORTM », et leur adresse canonique.
export function generateMetadata(): Metadata {
  return {
    // Base des adresses relatives (canonique, images Open Graph).
    metadataBase: new URL(siteUrl()),
    title: { default: `ORTM · ${DEFAULT_NAME}`, template: '%s · ORTM' },
    description:
      'Site de l’Office de Radio et Télévision du Mali : actualités, journaux, émissions et directs.',
    applicationName: 'ORTM',
    // Partage sur les réseaux sociaux.
    openGraph: { ...OPEN_GRAPH_BASE, type: 'website' },
    // Une copie de démonstration ou un poste local ne doit pas être indexé.
    robots: indexingAllowed() ? undefined : { index: false, follow: false },
  };
}

// Couleur de la barre du navigateur sur mobile (vert foncé du thème).
export const viewport: Viewport = { themeColor: '#29782c' };

// Composant de mise en page (composant serveur, mis en cache avec les pages).
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Données communes. Sans API, null : la page s'affiche quand même, avec les valeurs par défaut.
  const data = await getLayout();
  const settings = data?.settings;
  // Nom du site réglé dans le back-office.
  const siteName = settings?.siteName || DEFAULT_NAME;
  // Années qui ont des communiqués, sans doublon, de la plus récente à la plus ancienne.
  const years = [...new Set(data?.communiqueArchive.map((entry) => entry.year) ?? [])].sort(
    (a, b) => b - a,
  );
  return (
    // Langue de la page, utilisée par les lecteurs d'écran et les moteurs de recherche.
    <html lang="fr">
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        {/* Premier élément atteint au clavier. */}
        <SkipLink />
        {/* Invisible : envoie les mesures de vitesse quand le visiteur quitte la page. */}
        <WebVitals />
        <SiteHeader logoUrl={settings?.logoUrl ?? null} siteName={siteName} />
        {/* Titres prioritaires choisis par la rédaction. */}
        <Ticker items={[...(data?.home.ticker ?? [])]} />
        {/* Contenu propre à chaque page. Le lien d'évitement mène ici. */}
        <main id="contenu" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
        {/* Dernier communiqué du Conseil des ministres et recherche par date. */}
        <CommuniqueBlock
          latest={data?.communiques.items[0] ?? null}
          photoUrl={settings?.communiquePhotoUrl ?? null}
          years={years}
          apiUrl={publicApiUrl()}
        />
        <SiteFooter
          siteName={siteName}
          address={settings?.address ?? null}
          phone={settings?.phone ?? null}
          email={settings?.email ?? null}
          facebook={settings?.facebook ?? null}
          x={settings?.x ?? null}
          youtube={settings?.youtube ?? null}
          // Sans API, l'année du rendu (la page sera reconstruite dès que l'API répondra).
          copyrightYear={settings?.copyrightYear ?? new Date().getFullYear()}
        />
      </body>
    </html>
  );
}
