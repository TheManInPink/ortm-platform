// Tests du formulaire des réglages : traduction des clés de l'API, réseaux vides envoyés comme
// « null », adresses non HTTPS refusées, et refus de permission affiché.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { problem, renderWithCsrf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Éléments testés.
import { SettingsForm, toApiSettings, valuesOf } from './settings-form';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// Réglages tels que /admin/settings les renvoie.
const SETTINGS = {
  'site.name': 'Office de Radio et Télévision du Mali',
  'site.logoMediaId': null,
  'site.communiquePhotoMediaId': null,
  'contact.address': 'Rue de la Marne, Bozola, BP 171 Bamako, Mali',
  'contact.phone': '+223 20 21 20 19',
  'contact.email': 'contact@ortm.test',
  'social.facebook': 'https://www.facebook.com/ortmofficiel',
  'social.x': null,
  'social.youtube': 'https://www.youtube.com/@ORTMRN1957',
  'editorial.fourEyes': true,
};

// Affiche le formulaire.
function setup() {
  const user = userEvent.setup();
  renderWithCsrf(<SettingsForm settings={SETTINGS} logoUrl={null} photoUrl={null} />);
  return { user };
}

describe('valuesOf et toApiSettings', () => {
  // Aller-retour : mêmes clés, réseaux vides en null.
  it('retrouve les clés de l’API', () => {
    expect(toApiSettings(valuesOf(SETTINGS))).toEqual(SETTINGS);
  });

  // Une règle absente vaut « activée », comme dans l'API.
  it('active les quatre yeux par défaut', () => {
    expect(valuesOf({}).fourEyes).toBe(true);
    expect(valuesOf({ 'editorial.fourEyes': false }).fourEyes).toBe(false);
  });
});

describe('SettingsForm', () => {
  // Adresse non sécurisée refusée avant l'envoi.
  it('refuse une adresse de réseau en http', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText('Compte X'), 'http://x.com/ortm');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les réglages' }));
    expect(
      await screen.findByText('Adresse complète commençant par https://, ou rien'),
    ).toBeVisible();
    expect(screen.getByLabelText('Compte X')).toHaveAttribute('aria-invalid', 'true');
  });

  // Envoi : toutes les clés, et un réseau vidé devient null.
  it('enregistre les réglages avec les clés de l’API', async () => {
    const { user } = setup();
    let received: Record<string, unknown> | null = null;
    server.use(
      http.patch(`${BFF}/bff/api/admin/settings`, async ({ request }) => {
        received = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...SETTINGS, ...received });
      }),
    );
    await user.clear(screen.getByLabelText('Téléphone'));
    await user.type(screen.getByLabelText('Téléphone'), '+223 20 00 00 00');
    await user.clear(screen.getByLabelText('Page Facebook'));
    await user.click(screen.getByRole('button', { name: 'Enregistrer les réglages' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Réglages enregistrés.');
    expect(received).toMatchObject({
      'contact.phone': '+223 20 00 00 00',
      'social.facebook': null,
      'editorial.fourEyes': true,
    });
  });

  // Refus de permission : le message de l'API s'affiche.
  it('affiche le refus de permission', async () => {
    const { user } = setup();
    server.use(
      http.patch(`${BFF}/bff/api/admin/settings`, () =>
        HttpResponse.json(problem(403, 'INTERDIT', 'Permission requise : settings:manage'), {
          status: 403,
        }),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Enregistrer les réglages' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Permission requise : settings:manage',
    );
  });

  // Les deux images ont leurs propres textes.
  it('propose le logo et la photo du Conseil', () => {
    setup();
    expect(screen.getByRole('group', { name: 'Logo' })).toBeVisible();
    expect(screen.getByRole('group', { name: 'Photo du Conseil des ministres' })).toBeVisible();
    expect(screen.getByText('Aucun logo : le site affiche le sigle ORTM en texte.')).toBeVisible();
  });
});
