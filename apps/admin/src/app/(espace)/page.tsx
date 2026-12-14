// Tableau de bord : accueil de la personne connectée, raccourcis selon ses droits, derniers
// articles et état de l'API.

// En-têtes de la requête (identifiant posé par proxy.ts).
import { headers } from 'next/headers';
// Lien interne de Next.js.
import Link from 'next/link';
// Vérification des permissions.
import { can } from '@ortm/domain';
// Pastille d'état partagée.
import { ApiStatus } from '@ortm/ui';
// Pastille de statut d'article.
import { StatusBadge } from '../../components/status-badge';
// Styles des liens.
import { linkClass } from '../../components/styles';
// État de l'API.
import { getApiHealth } from '../../lib/api';
// Libellés et acteur.
import { formatDateTime, roleLabel, toActor } from '../../lib/labels';
// Données de l'API.
import { requireActor, serverApi } from '../../lib/server/api';
// Formes des réponses.
import type { AdminArticle, Page } from '../../lib/types';

// Composant serveur : tout est lu sur le serveur, à chaque visite.
export default async function DashboardPage() {
  // Personne connectée (mot de passe provisoire : écran obligatoire).
  const me = await requireActor();
  const actor = toActor(me);
  // Identifiant de corrélation de cette visite.
  const requestId = (await headers()).get('x-request-id') ?? undefined;
  // État de l'API et cinq derniers articles visibles, en parallèle. Pour un administrateur
  // sans double authentification, l'API refuse la liste et on part vers l'écran obligatoire.
  const [status, recent] = await Promise.all([
    getApiHealth(requestId),
    serverApi<Page<AdminArticle>>('/admin/articles', { pageSize: 5 }),
  ]);
  // Raccourcis selon les droits.
  const shortcuts = [
    can(actor, 'article:create') && { href: '/articles/nouveau', label: 'Rédiger un article' },
    { href: '/articles?mes=1', label: 'Mes articles' },
    can(actor, 'article:review') && {
      href: '/articles?statut=EN_RELECTURE',
      label: 'Articles à relire',
    },
    can(actor, 'article:publish') && {
      href: '/articles?statut=APPROUVE',
      label: 'Articles à publier',
    },
    can(actor, 'live:create') && { href: '/directs', label: 'Régie des directs' },
    can(actor, 'communique:manage') && {
      href: '/communiques/nouveau',
      label: 'Nouveau communiqué du Conseil',
    },
    can(actor, 'document:manage') && {
      href: '/direction?type=APPEL_OFFRES',
      label: 'Appels d’offres',
    },
    can(actor, 'user:manage') && { href: '/comptes/nouveau', label: 'Inviter un compte' },
    can(actor, 'settings:manage') && { href: '/reglages', label: 'Réglages du site' },
  ].filter((item) => item !== false);

  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Bonjour {me.displayName}</h1>
      <p className="mt-2 text-encre-douce">Vous êtes connecté en tant que {roleLabel(me.role)}.</p>
      {/* Raccourcis. */}
      <nav aria-label="Raccourcis" className="mt-8">
        <ul className="flex flex-wrap gap-4">
          {shortcuts.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className={linkClass}>
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {/* Derniers articles. */}
      <section aria-labelledby="recents-titre" className="mt-10">
        <h2 id="recents-titre" className="text-xl font-bold">
          Derniers articles modifiés
        </h2>
        {recent.items.length === 0 ? (
          <p className="mt-2 text-encre-douce">Aucun article pour l’instant.</p>
        ) : (
          <ul className="mt-3 divide-y divide-encre-douce/20">
            {recent.items.map((article) => (
              <li key={article.id} className="flex flex-wrap items-center gap-3 py-2">
                <Link href={`/articles/${article.id}`} className={linkClass}>
                  {article.title}
                </Link>
                <StatusBadge status={article.status} />
                <span className="text-sm text-encre-douce">
                  {formatDateTime(article.updatedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {/* État de l'API. */}
      <div className="mt-10">
        <ApiStatus status={status} />
      </div>
    </main>
  );
}
