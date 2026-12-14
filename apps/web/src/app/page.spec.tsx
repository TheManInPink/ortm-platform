// Tests de la page d'accueil avec React Testing Library. Les données de l'API sont simulées :
// le test ne dépend d'aucun serveur.

// Rendu et requêtes accessibles.
import { render, screen, within } from '@testing-library/react';
// Type des données de l'accueil.
import type { ArticleCardFragment, HomeQuery } from '@ortm/api-client';
// Page testée.
import HomePage from './page';
// Fonction simulée ci-dessous.
import { getHome } from '../lib/data';

// Simulation de l'accès aux données.
vi.mock('../lib/data', () => ({ getHome: vi.fn() }));

// Article de test.
const article = (id: string, title: string): ArticleCardFragment => ({
  id,
  slug: `article-${id}`,
  title,
  excerpt: `Résumé de ${title}`,
  publishedAt: '2026-12-10T08:00:00.000Z',
  publishedLabel: '10 12, 2026',
  hero: null,
  categories: [{ slug: 'politique', name: 'Politique' }],
  region: null,
});

// Accueil complet : un direct, un journal du jour et un article, dans l'ordre de l'API.
const home: HomeQuery = {
  home: {
    today: '2026-12-10',
    hero: [
      {
        kind: 'DIRECT',
        live: {
          id: 'l1',
          slug: 'session-assemblee',
          title: 'Session de l’Assemblée nationale',
          description: 'En direct de Bamako.',
          status: 'EN_DIRECT',
          channel: { name: 'ORTM 1' },
        },
        newscast: null,
        article: null,
      },
      {
        kind: 'JOURNAL',
        live: null,
        newscast: {
          id: 'n1',
          title: 'Journal de 20 heures',
          summary: 'Les titres du jour.',
          airDate: '2026-12-10',
          slot: { slug: 'jt-20h', label: 'Soir', time: '20:00' },
          channel: { name: 'ORTM 1' },
          thumbnail: null,
        },
        article: null,
      },
      { kind: 'ARTICLE', live: null, newscast: null, article: article('a1', 'Article à la une') },
    ],
    latestArticles: [article('a2', 'Deuxième article'), article('a3', 'Troisième article')],
  },
};

// Page d'accueil.
describe('page d’accueil du site', () => {
  // Chaque test part d'une simulation vierge.
  beforeEach(() => vi.mocked(getHome).mockReset());

  // Ordre du héros.
  it('montre le direct, puis le journal du jour, puis les articles', async () => {
    vi.mocked(getHome).mockResolvedValue(home);
    // Composant serveur asynchrone : on attend son résultat, puis on l'affiche.
    render(await HomePage());
    // Titre de la page pour les lecteurs d'écran.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ORTM');
    // Héros : direct en premier, puis journal, puis article.
    const hero = screen.getByRole('region', { name: /L’essentiel/ });
    const titles = within(hero)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(titles[0]).toContain('Session de l’Assemblée nationale');
    expect(titles[1]).toContain('Journal de 20 heures');
    expect(titles[2]).toContain('Article à la une');
    // Le direct mène à sa page, qui deviendra celle du replay.
    expect(
      within(hero).getByRole('link', { name: 'Session de l’Assemblée nationale' }),
    ).toHaveAttribute('href', '/directs/session-assemblee');
    // Le journal du jour mène à la page des journaux, filtrée sur ce jour et ce créneau.
    expect(within(hero).getByRole('link', { name: 'Journal de 20 heures' })).toHaveAttribute(
      'href',
      '/journaux?creneau=jt-20h&date=2026-12-10',
    );
    // Derniers articles.
    const latest = screen.getByRole('region', { name: 'Derniers articles' });
    expect(within(latest).getByRole('link', { name: 'Deuxième article' })).toHaveAttribute(
      'href',
      '/articles/article-a2',
    );
  });

  // Accueil vide (build sans API).
  it('affiche un message quand rien n’est encore publié', async () => {
    vi.mocked(getHome).mockResolvedValue({ home: { today: '', hero: [], latestArticles: [] } });
    render(await HomePage());
    expect(screen.queryByRole('region', { name: /L’essentiel/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Les articles arrivent bientôt/)).toBeInTheDocument();
  });
});
