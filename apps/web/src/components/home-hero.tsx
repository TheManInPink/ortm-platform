// Héros de l'accueil. L'API donne les éléments dans l'ordre voulu par la rédaction : d'abord
// les directs en cours, puis les journaux du jour, puis les articles à la une. Le premier
// élément est mis en grand, les suivants sont listés à côté.
// Les pages propres aux directs et aux journaux arrivent à l'étape 5 : en attendant, leurs
// liens ouvrent directement le lecteur vidéo.

// Lien interne de Next.js.
import Link from 'next/link';
// Type des éléments du héros.
import type { HomeQuery } from '@ortm/api-client';
// Date du jour en toutes lettres.
import { formatDay } from '../lib/format';

// Un élément du héros.
type HeroItem = HomeQuery['home']['hero'][number];

// Ce qu'on affiche, quel que soit le type de l'élément.
interface HeroView {
  // Clé React.
  key: string;
  // Étiquette au-dessus du titre et ses couleurs.
  badge: string;
  badgeClass: string;
  // Titre et texte d'accroche.
  title: string;
  text: string;
  // Détail sous le titre (chaîne, heure, date).
  detail: string | null;
  // Image, s'il y en a une.
  image: { url: string; altText: string } | null;
  // Destination du lien, interne ou vers le lecteur vidéo.
  href: string | null;
  // Vrai si le lien ouvre le lecteur vidéo (hors du site).
  external: boolean;
}

// Couleurs des étiquettes : texte et fond dont le contraste est vérifié dans packages/ui.
const BADGES = {
  DIRECT: 'bg-rouge-700 text-papier',
  JOURNAL: 'bg-jaune-400 text-encre',
  ARTICLE: 'bg-vert-700 text-papier',
};

// Transforme un élément de l'API en vue affichable (null si l'élément est incomplet).
export function heroView(item: HeroItem, index: number): HeroView | null {
  // Direct en cours.
  if (item.kind === 'DIRECT' && item.live)
    return {
      key: `direct-${item.live.id}`,
      badge: item.live.status === 'EN_DIRECT' ? 'En direct' : 'Direct',
      badgeClass: BADGES.DIRECT,
      title: item.live.title,
      text: item.live.description,
      detail: item.live.channel?.name ?? null,
      image: null,
      href: item.live.player?.url ?? null,
      external: true,
    };
  // Journal du jour.
  if (item.kind === 'JOURNAL' && item.newscast)
    return {
      key: `journal-${item.newscast.id}`,
      badge: 'Journal du jour',
      badgeClass: BADGES.JOURNAL,
      title: item.newscast.title,
      text: item.newscast.summary,
      detail: `${item.newscast.channel.name} · ${item.newscast.slot.label} (${item.newscast.slot.time})`,
      image: item.newscast.thumbnail,
      href: item.newscast.player?.url ?? null,
      external: true,
    };
  // Article à la une.
  if (item.kind === 'ARTICLE' && item.article)
    return {
      key: `article-${item.article.id}-${index}`,
      badge: 'À la une',
      badgeClass: BADGES.ARTICLE,
      title: item.article.title,
      text: item.article.excerpt,
      detail: item.article.publishedLabel,
      image: item.article.hero,
      href: `/articles/${item.article.slug}`,
      external: false,
    };
  // Type inconnu (nouveauté de l'API) : on l'ignore.
  return null;
}

// Titre cliquable d'un élément.
function HeroLink({ view }: { view: HeroView }) {
  // Pas de destination : titre simple.
  if (!view.href) return <>{view.title}</>;
  // Lecteur vidéo : nouvel onglet, annoncé aux lecteurs d'écran.
  if (view.external)
    return (
      <a
        href={view.href}
        target="_blank"
        rel="noopener noreferrer"
        className="hover:text-vert-700 hover:underline after:absolute after:inset-0"
      >
        {view.title}
        <span className="sr-only"> (ouvre le lecteur vidéo dans un nouvel onglet)</span>
      </a>
    );
  // Article du site.
  return (
    <Link
      href={view.href}
      className="hover:text-vert-700 hover:underline after:absolute after:inset-0"
    >
      {view.title}
    </Link>
  );
}

// Propriétés du héros.
export interface HomeHeroProps {
  // Éléments donnés par l'API.
  items: HomeQuery['home']['hero'];
  // Date du jour (« 2026-12-10 »), pour le titre des journaux.
  today: string;
}

// Composant serveur.
export function HomeHero({ items, today }: HomeHeroProps) {
  // Éléments affichables.
  const views = items
    .map((item, index) => heroView(item, index))
    .filter((view): view is HeroView => view !== null);
  // Rien de prêt : la section n'apparaît pas.
  if (views.length === 0) return null;
  // Premier élément en grand, les autres en liste.
  const [main, ...others] = views as [HeroView, ...HeroView[]];
  return (
    <section aria-labelledby="hero-titre" className="space-y-4">
      <h2 id="hero-titre" className="text-2xl font-bold text-encre">
        L’essentiel{today ? <span className="sr-only"> du {formatDay(today)}</span> : null}
      </h2>
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Élément principal. */}
        <article className="relative overflow-hidden rounded border border-encre-douce/20 bg-papier lg:col-span-2">
          {main.image ? (
            // Image principale de la page : chargée en priorité (meilleur LCP).
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={main.image.url}
              alt={main.image.altText}
              width={960}
              height={540}
              fetchPriority="high"
              className="aspect-video w-full object-cover"
            />
          ) : null}
          <div className="space-y-3 p-5">
            <p>
              <span className={`rounded px-2 py-1 text-sm font-black uppercase ${main.badgeClass}`}>
                {main.badge}
              </span>
            </p>
            <h3 className="text-2xl leading-tight font-black text-encre sm:text-3xl">
              <HeroLink view={main} />
            </h3>
            {main.detail ? <p className="text-sm text-encre-douce">{main.detail}</p> : null}
            {main.text ? <p className="text-lg text-encre-douce">{main.text}</p> : null}
          </div>
        </article>
        {/* Éléments suivants. */}
        {others.length > 0 ? (
          <ul className="space-y-4">
            {others.map((view) => (
              <li key={view.key}>
                <article className="relative rounded border border-encre-douce/20 bg-papier p-4">
                  <p className="mb-2">
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-black uppercase ${view.badgeClass}`}
                    >
                      {view.badge}
                    </span>
                  </p>
                  <h3 className="leading-snug font-bold text-encre">
                    <HeroLink view={view} />
                  </h3>
                  {view.detail ? (
                    <p className="mt-1 text-sm text-encre-douce">{view.detail}</p>
                  ) : null}
                </article>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
