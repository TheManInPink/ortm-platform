// Tests des permissions individuelles : cases désactivées pour les permissions qu'on n'a pas,
// date de fin envoyée en fin de journée, et refus ELEVATION_INTERDITE affiché.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Catalogue des permissions.
import { PERMISSIONS, type PermissionCode } from '@ortm/domain';
// Outils communs des tests.
import { meOf, problem, renderWithCsrf, USER_ID, userOf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Éléments testés.
import { toExpiry, UserGrantsForm } from './user-grants-form';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// Catalogue tel que /admin/permissions le renvoie.
const CATALOG = Object.entries(PERMISSIONS).map(([code, label]) => ({
  code: code as PermissionCode,
  label,
}));
// Permissions d'un administrateur (tout sauf role:manage).
const ADMIN = meOf('ADMIN').permissions;

// Affiche le formulaire pour un journaliste.
function setup(own: PermissionCode[] = ADMIN, grants = userOf().grants) {
  const user = userEvent.setup();
  renderWithCsrf(
    <UserGrantsForm
      user={userOf({ grants })}
      catalog={CATALOG}
      rolePermissions={['article:create', 'article:update:own', 'article:submit', 'media:create']}
      ownPermissions={own}
    />,
  );
  return { user };
}

describe('toExpiry', () => {
  // Fin de journée à Bamako (UTC+0).
  it('fixe la fin à 23:59:59 UTC, ou rien', () => {
    expect(toExpiry('2026-12-31')).toBe('2026-12-31T23:59:59.000Z');
    expect(toExpiry('')).toBeNull();
  });
});

describe('UserGrantsForm', () => {
  // Pas d'élévation : role:manage n'est pas à la portée d'un administrateur.
  it('désactive les permissions que la personne connectée n’a pas', () => {
    setup();
    expect(screen.getByLabelText(/Modifier les permissions des rôles/)).toBeDisabled();
    expect(screen.getByLabelText(/Consulter le journal d’audit/)).toBeEnabled();
    expect(screen.getByText('Vous n’avez pas cette permission.')).toBeVisible();
  });

  // Les permissions du rôle sont signalées.
  it('signale les permissions déjà données par le rôle', () => {
    setup();
    expect(screen.getAllByText('Déjà donnée par le rôle.')).toHaveLength(4);
  });

  // Envoi : liste entière, avec la date de fin.
  it('donne une permission jusqu’à une date', async () => {
    const { user } = setup();
    let received: unknown = null;
    server.use(
      http.put(`${BFF}/bff/api/admin/users/${USER_ID}/permissions`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(
          userOf({
            grants: [{ permissionCode: 'audit:read', expiresAt: '2026-12-31T23:59:59.000Z' }],
          }),
        );
      }),
    );
    await user.click(screen.getByLabelText(/Consulter le journal d’audit/));
    await user.type(screen.getByLabelText('Jusqu’au (facultatif)'), '2026-12-31');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les permissions' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Permissions enregistrées.');
    expect(received).toEqual({
      grants: [{ permission: 'audit:read', expiresAt: '2026-12-31T23:59:59.000Z' }],
    });
    // La date relue depuis la réponse reste affichée.
    expect(screen.getByLabelText('Jusqu’au (facultatif)')).toHaveValue('2026-12-31');
  });

  // Refus d'élévation renvoyé par l'API.
  it('affiche le refus ELEVATION_INTERDITE', async () => {
    const { user } = setup();
    server.use(
      http.put(`${BFF}/bff/api/admin/users/${USER_ID}/permissions`, () =>
        HttpResponse.json(
          problem(403, 'ELEVATION_INTERDITE', 'Permissions non détenues : audit:read'),
          { status: 403 },
        ),
      ),
    );
    await user.click(screen.getByLabelText(/Consulter le journal d’audit/));
    await user.click(screen.getByRole('button', { name: 'Enregistrer les permissions' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Permissions non détenues : audit:read',
    );
  });
});
