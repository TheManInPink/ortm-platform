// Réglages du site public : logo, photo du Conseil des ministres, coordonnées, réseaux sociaux
// et principe des quatre yeux. Le site est prévenu par l'API après chaque enregistrement.

// Types des métadonnées.
import type { Metadata } from 'next';
// Vérification des permissions.
import { can } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../components/access-denied';
import { SettingsForm } from '../../../components/settings-form';
// Acteur.
import { toActor } from '../../../lib/labels';
// Données de l'API.
import { requireActor, serverApi } from '../../../lib/server/api';
// Formes des réponses.
import type { PublicSettings, SiteSettings } from '../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Réglages du site' };

// Page.
export default async function SettingsPage() {
  // Personne connectée, qui doit pouvoir modifier les réglages.
  const me = await requireActor();
  if (!can(toActor(me), 'settings:manage')) return <AccessDenied permission="settings:manage" />;
  // Réglages complets, et adresses publiques des images pour les aperçus.
  const [settings, published] = await Promise.all([
    serverApi<SiteSettings>('/admin/settings'),
    serverApi<PublicSettings>('/settings'),
  ]);
  return (
    <main id="contenu" className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Réglages du site</h1>
      <p className="mt-2 mb-8 text-encre-douce">
        Ces informations apparaissent dans l’en-tête et le pied de page de toutes les pages du site
        public.
      </p>
      <SettingsForm
        settings={settings}
        logoUrl={published['site.logoUrl']}
        photoUrl={published['site.communiquePhotoUrl']}
      />
    </main>
  );
}
