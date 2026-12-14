// Journaux télévisés, filtrés par chaîne, créneau et date de diffusion.
// Les filtres vivent dans l'adresse (formulaire GET, qui marche aussi sans JavaScript). Chaque
// journal a son lecteur, chargé seulement au clic : une page de douze journaux ne charge pas
// douze lecteurs YouTube.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et redirection.
import Link from 'next/link';
import { redirect } from 'next/navigation';
// Composants.
import { Pagination } from '../../components/pagination';
import { DeferredPlayer } from '../../components/players/deferred-player';
import { MediaPlayer } from '../../components/players/media-player';
import {
  container,
  inputClass,
  labelClass,
  linkClass,
  pageTitle,
  primaryButton,
  secondaryButton,
} from '../../components/styles';
// Données.
import { getNewscasts } from '../../lib/data';
// Filtres.
import {
  hasNewscastFilters,
  isCleanSearch,
  newscastsHref,
  parseNewscastFilters,
  type SearchParams,
} from '../../lib/filters';
// Mise en forme et choix du lecteur.
import { formatDay } from '../../lib/format';
import { planPlayer } from '../../lib/players';

// Nombre de journaux par page.
const PAGE_SIZE = 12;

// Propriétés reçues de Next.js.
interface NewscastsPageProps {
  searchParams: Promise<SearchParams>;
}

// Titre et adresse canonique selon les filtres.
export async function generateMetadata({ searchParams }: NewscastsPageProps): Promise<Metadata> {
  const filters = parseNewscastFilters(await searchParams);
  return {
    title: filters.date ? `Journaux du ${formatDay(filters.date)}` : 'Journaux télévisés',
    description: 'Les journaux télévisés de l’ORTM, par chaîne, par créneau et par date.',
    alternates: { canonical: newscastsHref(filters) },
  };
}

// Composant serveur.
export default async function NewscastsPage({ searchParams }: NewscastsPageProps) {
  // Filtres nettoyés, et adresse propre (sinon on y redirige).
  const params = await searchParams;
  const filters = parseNewscastFilters(params);
  const href = newscastsHref(filters);
  if (!isCleanSearch(params, href)) redirect(href);
  // Journaux, créneaux et chaînes.
  const { newscasts, newscastSlots, channels } = await getNewscasts({
    page: filters.page,
    pageSize: PAGE_SIZE,
    channel: filters.chaine,
    slot: filters.creneau,
    date: filters.date,
  });
  // Chaînes qui ont des journaux (celles des créneaux), dans l'ordre des chaînes.
  const slotChannels = new Set(newscastSlots.map((slot) => slot.channel.slug));
  const tvChannels = channels.filter((channel) => slotChannels.has(channel.slug));
  // Un filtre est-il actif ?
  const filtered = hasNewscastFilters(filters);
  return (
    <div className={`${container} space-y-8 py-8`}>
      <h1 className={pageTitle}>Journaux télévisés</h1>
      {/* Filtres. La clé recrée le formulaire quand l'adresse change (réinitialisation). */}
      <search>
        <form
          key={href}
          action="/journaux"
          method="get"
          className="grid gap-4 rounded bg-papier p-4 md:grid-cols-2 lg:grid-cols-4"
        >
          <div>
            <label htmlFor="filtre-chaine" className={labelClass}>
              Chaîne
            </label>
            <select
              id="filtre-chaine"
              name="chaine"
              defaultValue={filters.chaine ?? ''}
              className={inputClass}
            >
              <option value="">Toutes</option>
              {tvChannels.map((channel) => (
                <option key={channel.id} value={channel.slug}>
                  {channel.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filtre-creneau" className={labelClass}>
              Créneau
            </label>
            <select
              id="filtre-creneau"
              name="creneau"
              defaultValue={filters.creneau ?? ''}
              className={inputClass}
            >
              <option value="">Tous</option>
              {newscastSlots.map((slot) => (
                <option key={slot.id} value={slot.slug}>
                  {slot.label} ({slot.channel.name}, {slot.time})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filtre-date" className={labelClass}>
              Date de diffusion
            </label>
            <input
              id="filtre-date"
              name="date"
              type="date"
              defaultValue={filters.date ?? ''}
              className={inputClass}
            />
          </div>
          {/* Boutons : appliquer, et tout effacer quand un filtre est actif. */}
          <div className="flex flex-wrap items-end gap-3">
            <button type="submit" className={primaryButton}>
              Filtrer
            </button>
            {filtered ? (
              <Link href="/journaux" className={secondaryButton}>
                Réinitialiser les filtres
              </Link>
            ) : null}
          </div>
        </form>
      </search>
      {/* Résultats. */}
      <section aria-labelledby="resultats" className="space-y-4">
        <h2 id="resultats" className="text-xl font-bold text-encre">
          {newscasts.total === 0
            ? 'Aucun journal'
            : `${newscasts.total} journa${newscasts.total > 1 ? 'ux' : 'l'}`}
          {newscasts.pageCount > 1 ? (
            <span className="font-normal text-encre-douce">
              {' '}
              · page {Math.min(filters.page, newscasts.pageCount)} sur {newscasts.pageCount}
            </span>
          ) : null}
        </h2>
        {newscasts.items.length > 0 ? (
          <ul className="grid gap-6 md:grid-cols-2">
            {newscasts.items.map((newscast) => {
              // Lecteur choisi selon la source (YouTube, flux HLS ou fichier).
              const plan = planPlayer(newscast.player);
              return (
                <li key={newscast.id}>
                  <article className="flex h-full flex-col gap-3 rounded border border-encre-douce/20 bg-papier p-4">
                    <p className="text-sm font-bold tracking-wide text-rouge-700 uppercase">
                      {newscast.channel.name} · {newscast.slot.label}
                    </p>
                    <h3 className="text-lg leading-snug font-bold text-encre">{newscast.title}</h3>
                    <p className="text-sm text-encre-douce">
                      Diffusé le {formatDay(newscast.airDate)} à {newscast.slot.time}
                    </p>
                    {newscast.summary ? <p>{newscast.summary}</p> : null}
                    {plan ? (
                      <DeferredPlayer
                        label={`Regarder : ${newscast.title}`}
                        poster={newscast.thumbnail}
                      >
                        <MediaPlayer
                          plan={plan}
                          title={newscast.title}
                          element="video"
                          poster={newscast.thumbnail?.url}
                        />
                      </DeferredPlayer>
                    ) : (
                      <p className="text-sm text-encre-douce">La vidéo arrive bientôt.</p>
                    )}
                  </article>
                </li>
              );
            })}
          </ul>
        ) : newscasts.total > 0 ? (
          // Numéro de page trop grand.
          <p>
            Cette page n’existe pas.{' '}
            <Link href={newscastsHref({ ...filters, page: 1 })} className={linkClass}>
              Revenir à la première page
            </Link>
          </p>
        ) : (
          <p>
            Aucun journal ne correspond à ces critères.
            {filtered ? (
              <>
                {' '}
                <Link href="/journaux" className={linkClass}>
                  Voir tous les journaux
                </Link>
              </>
            ) : null}
          </p>
        )}
        <Pagination
          page={filters.page}
          pageCount={newscasts.pageCount}
          hrefFor={(page) => newscastsHref({ ...filters, page })}
        />
      </section>
    </div>
  );
}
