// Tests du formulaire de planification d'un direct : champs obligatoires, date envoyée en UTC
// avec une clé d'idempotence, erreur de l'API rattachée au champ.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { LIVE_ID, liveOf, problem, renderWithCsrf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Élément testé.
import { LivePlanForm } from './live-plan-form';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// Chaînes proposées.
const CHANNELS = [
  { id: '0193f5a4-0000-7000-8000-0000000000a1', name: 'ORTM 1', slug: 'ortm1', type: 'TV' },
  {
    id: '0193f5a4-0000-7000-8000-0000000000a2',
    name: 'Radio Mali',
    slug: 'radiomali',
    type: 'RADIO',
  },
];

describe('LivePlanForm', () => {
  beforeEach(() => router.push.mockReset());

  // Champs vides : rien ne part.
  it('demande un titre et une date', async () => {
    const user = userEvent.setup();
    renderWithCsrf(<LivePlanForm channels={CHANNELS} />);
    await user.click(screen.getByRole('button', { name: 'Planifier le direct' }));
    expect(screen.getByLabelText('Titre')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Choisissez la date et l’heure du début')).toBeVisible();
    expect(router.push).not.toHaveBeenCalled();
  });

  // Envoi complet, puis ouverture de la régie du nouveau direct.
  it('planifie le direct puis ouvre sa régie', async () => {
    const user = userEvent.setup();
    let received: { body: unknown; key: string | null } | null = null;
    server.use(
      http.post(`${BFF}/bff/api/admin/lives`, async ({ request }) => {
        received = { body: await request.json(), key: request.headers.get('idempotency-key') };
        return HttpResponse.json(liveOf(), { status: 201 });
      }),
    );
    renderWithCsrf(<LivePlanForm channels={CHANNELS} />);
    await user.type(screen.getByLabelText('Titre'), 'Session de l’Assemblée nationale');
    await user.selectOptions(screen.getByLabelText('Chaîne'), 'ORTM 1');
    await user.type(screen.getByLabelText('Début prévu'), '2026-12-20T10:00');
    await user.click(screen.getByRole('button', { name: 'Planifier le direct' }));
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith(`/directs/${LIVE_ID}`));
    // Date de l'ordinateur convertie en UTC, chaîne envoyée par son identifiant.
    expect(received).toEqual({
      body: {
        title: 'Session de l’Assemblée nationale',
        description: '',
        channelId: CHANNELS[0]?.id,
        scheduledStartAt: new Date('2026-12-20T10:00').toISOString(),
      },
      key: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
  });

  // Date passée refusée par l'API : l'erreur s'affiche sous le champ.
  it('affiche sous le champ l’erreur renvoyée par l’API', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/api/admin/lives`, () =>
        HttpResponse.json(
          problem(400, 'DATE_PASSEE', 'La date de début est passée', [
            { field: 'scheduledStartAt', message: 'Choisissez une date future' },
          ]),
          { status: 400 },
        ),
      ),
    );
    renderWithCsrf(<LivePlanForm channels={CHANNELS} />);
    await user.type(screen.getByLabelText('Titre'), 'Un direct');
    await user.type(screen.getByLabelText('Début prévu'), '2020-01-01T10:00');
    await user.click(screen.getByRole('button', { name: 'Planifier le direct' }));
    expect(await screen.findByText('Choisissez une date future')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('La date de début est passée');
    expect(screen.getByLabelText('Début prévu')).toHaveAttribute('aria-invalid', 'true');
  });
});
