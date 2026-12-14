// Tests des permissions d'un rôle : role:manage jamais cochable, liste entière envoyée.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Catalogue des permissions.
import { PERMISSIONS, type PermissionCode } from '@ortm/domain';
// Outils communs des tests.
import { meOf, renderWithCsrf, ROLE_INFOS } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Élément testé.
import { RolePermissionsForm } from './role-permissions-form';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// Catalogue tel que /admin/permissions le renvoie.
const CATALOG = Object.entries(PERMISSIONS).map(([code, label]) => ({
  code: code as PermissionCode,
  label,
}));
// Rôle « Autre personnel », sans aucune permission.
const PERSONNEL = ROLE_INFOS.find((role) => role.code === 'PERSONNEL');

describe('RolePermissionsForm', () => {
  // Même le Super-Admin ne peut pas donner role:manage à un autre rôle.
  it('ne permet jamais de cocher role:manage', () => {
    if (!PERSONNEL) throw new Error('PERSONNEL');
    renderWithCsrf(
      <RolePermissionsForm
        role={PERSONNEL}
        catalog={CATALOG}
        ownPermissions={meOf('SUPER_ADMIN').permissions}
      />,
    );
    expect(screen.getByLabelText('Modifier les permissions des rôles')).toBeDisabled();
    expect(screen.getByLabelText('Consulter le journal d’audit')).toBeEnabled();
  });

  // Envoi de la nouvelle liste du rôle.
  it('enregistre les permissions cochées', async () => {
    if (!PERSONNEL) throw new Error('PERSONNEL');
    const user = userEvent.setup();
    let received: unknown = null;
    server.use(
      http.put(`${BFF}/bff/api/admin/roles/PERSONNEL/permissions`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(
          ROLE_INFOS.map((role) =>
            role.code === 'PERSONNEL' ? { ...role, permissions: ['audit:read'] } : role,
          ),
        );
      }),
    );
    renderWithCsrf(
      <RolePermissionsForm
        role={PERSONNEL}
        catalog={CATALOG}
        ownPermissions={meOf('SUPER_ADMIN').permissions}
      />,
    );
    await user.click(screen.getByLabelText('Consulter le journal d’audit'));
    await user.click(screen.getByRole('button', { name: 'Enregistrer le rôle Autre personnel' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Permissions du rôle enregistrées.',
    );
    expect(received).toEqual({ permissions: ['audit:read'] });
  });
});
