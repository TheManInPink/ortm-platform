// Données et outils communs aux tests du back-office.

// Catalogue des rôles.
import { ROLES, type RoleCode } from '@ortm/domain';
// Rendu de React Testing Library.
import { render, type RenderResult } from '@testing-library/react';
// Type d'un élément React.
import type { ReactElement } from 'react';
// Fournisseur du jeton anti-CSRF.
import { CsrfProvider } from '../src/lib/client/csrf';
// Formes des données.
import type { AdminArticle, AdminLive, Me } from '../src/lib/types';

// Jeton anti-CSRF des tests (43 caractères base64url).
export const CSRF = 'jeton-csrf-de-test-0123456789abcdefghijklmn';

// Affiche un composant client dans la page, avec le jeton anti-CSRF disponible. Le fournisseur
// est passé en « wrapper » : il reste en place quand le test appelle rerender().
export function renderWithCsrf(ui: ReactElement): RenderResult {
  return render(ui, {
    wrapper: ({ children }) => <CsrfProvider token={CSRF}>{children}</CsrfProvider>,
  });
}

// Profil d'une personne ayant un rôle donné.
export function meOf(role: RoleCode, overrides: Partial<Me> = {}): Me {
  // Définition du rôle dans le domaine.
  const definition = ROLES.find((item) => item.code === role);
  if (!definition) throw new Error(role);
  // Profil complet.
  return {
    id: `id-${role.toLowerCase()}`,
    role,
    rank: definition.rank,
    permissions: [...definition.permissions],
    email: `${role.toLowerCase()}@ortm.test`,
    username: role.toLowerCase(),
    displayName: `Compte ${role.toLowerCase()}`,
    mfaEnabled: false,
    mfaVerified: false,
    mustChangePassword: false,
    ...overrides,
  };
}

// Faux jeton d'accès (JWT non signé) qui expire dans le nombre de secondes donné. Le BFF ne
// lit que la date d'expiration : la signature est le travail de l'API.
export function accessToken(secondsLeft: number): string {
  // Partie centrale en base64url.
  const exp = Math.floor(Date.now() / 1000) + secondsLeft;
  const payload = btoa(JSON.stringify({ sub: 'id-test', exp }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  // En-tête, contenu, signature.
  return `eyJhbGciOiJIUzI1NiJ9.${payload}.signature`;
}

// Réponse d'erreur au format de l'API.
export function problem(status: number, code: string, detail: string, errors: unknown[] = []) {
  return { type: 'about:blank', title: code, status, code, detail, errors, requestId: 'req' };
}

// Identifiants fixes.
export const ARTICLE_ID = '0193f5a4-0000-7000-8000-000000000001';
export const CATEGORY_ID = '0193f5a4-0000-7000-8000-0000000000c1';
export const REGION_ID = '0193f5a4-0000-7000-8000-0000000000e1';

// Direct de test.
export const LIVE_ID = '0193f5a4-0000-7000-8000-0000000000d1';

// Direct de test, planifié.
export function liveOf(overrides: Partial<AdminLive> = {}): AdminLive {
  return {
    id: LIVE_ID,
    slug: 'session-assemblee-ab12cd',
    title: 'Session de l’Assemblée nationale',
    description: 'Débats en direct.',
    status: 'PLANIFIE',
    isLive: false,
    channel: { name: 'ORTM 1', slug: 'ortm1' },
    scheduledStartAt: '2026-12-20T10:00:00.000Z',
    startedAt: null,
    endedAt: null,
    checkedAt: null,
    lastError: null,
    replayReadyAt: null,
    createdById: 'id-editeur',
    ...overrides,
  };
}

// Article de test, en brouillon.
export function articleOf(overrides: Partial<AdminArticle> = {}): AdminArticle {
  return {
    id: ARTICLE_ID,
    slug: 'un-titre',
    title: 'Un titre',
    excerpt: 'Un chapeau',
    body: '<p>Le texte.</p>',
    byline: 'Compte journaliste',
    hero: null,
    heroId: null,
    region: null,
    regionId: null,
    categories: [],
    status: 'BROUILLON',
    version: 3,
    authorId: 'id-journaliste',
    authorName: 'Compte journaliste',
    createdAt: '2026-12-09T10:00:00.000Z',
    updatedAt: '2026-12-09T11:00:00.000Z',
    publishedAt: null,
    scheduledAt: null,
    archiveReason: null,
    availableActions: ['SOUMETTRE', 'ARCHIVER'],
    reviews: [],
    ...overrides,
  };
}
