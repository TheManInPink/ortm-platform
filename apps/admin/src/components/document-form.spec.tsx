// Tests du formulaire des documents de la Direction : date limite réservée aux appels
// d'offres, conversion des champs pour l'API, création et erreurs par champ.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { DOCUMENT_ID, documentOf, problem, REGION_ID, renderWithCsrf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Éléments testés.
import { DocumentForm, toApiDocument, toLocalInput } from './document-form';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// Régions proposées.
const REGIONS = [{ id: REGION_ID, name: 'Kayes', slug: 'kayes' }];

describe('toApiDocument', () => {
  // Valeurs communes.
  const base = {
    title: 'Tarifs 2026',
    description: '',
    mediaId: null,
    regionId: null,
    status: 'BROUILLON' as const,
  };

  // Année en nombre, date limite en UTC pour un appel d'offres.
  it('convertit l’année et la date limite', () => {
    expect(
      toApiDocument({ ...base, type: 'APPEL_OFFRES', year: '2026', deadline: '2026-12-31T17:00' }),
    ).toMatchObject({ year: 2026, deadlineAt: new Date('2026-12-31T17:00').toISOString() });
  });

  // Pas de date limite hors appel d'offres, et année vide = aucune.
  it('retire la date limite des autres types', () => {
    expect(
      toApiDocument({ ...base, type: 'TARIF', year: '', deadline: '2026-12-31T17:00' }),
    ).toMatchObject({ year: null, deadlineAt: null });
  });

  // Aller-retour du champ date et heure.
  it('écrit une date ISO pour le champ date et heure', () => {
    const iso = new Date('2026-12-31T17:00').toISOString();
    expect(toLocalInput(iso)).toBe('2026-12-31T17:00');
    expect(toLocalInput(null)).toBe('');
  });
});

describe('DocumentForm', () => {
  beforeEach(() => router.push.mockReset());

  // La date limite disparaît pour les tarifs et les biographies.
  it('ne montre la date limite que pour un appel d’offres', async () => {
    const user = userEvent.setup();
    renderWithCsrf(<DocumentForm regions={REGIONS} />);
    expect(screen.getByLabelText('Date limite de dépôt')).toBeVisible();
    await user.selectOptions(screen.getByLabelText('Type de document'), 'TARIF');
    expect(screen.queryByLabelText('Date limite de dépôt')).not.toBeInTheDocument();
  });

  // Année hors limites refusée avant l'envoi.
  it('refuse une année impossible', async () => {
    const user = userEvent.setup();
    renderWithCsrf(<DocumentForm regions={REGIONS} />);
    await user.type(screen.getByLabelText('Titre'), 'Un appel d’offres');
    await user.clear(screen.getByLabelText('Année (facultative)'));
    await user.type(screen.getByLabelText('Année (facultative)'), '1850');
    await user.click(screen.getByRole('button', { name: 'Créer le document' }));
    expect(await screen.findByText('Une année entre 1960 et 2100')).toBeVisible();
  });

  // Création complète.
  it('crée un appel d’offres avec sa région et sa date limite', async () => {
    const user = userEvent.setup();
    let received: unknown = null;
    server.use(
      http.post(`${BFF}/bff/api/admin/documents`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(documentOf(), { status: 201 });
      }),
    );
    renderWithCsrf(<DocumentForm regions={REGIONS} />);
    await user.type(screen.getByLabelText('Titre'), 'Acquisition d’émetteurs FM');
    await user.selectOptions(screen.getByLabelText('Région (facultative)'), 'Kayes');
    await user.clear(screen.getByLabelText('Année (facultative)'));
    await user.type(screen.getByLabelText('Année (facultative)'), '2026');
    await user.type(screen.getByLabelText('Date limite de dépôt'), '2026-12-31T17:00');
    await user.click(screen.getByRole('button', { name: 'Créer le document' }));
    await vi.waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/direction/${DOCUMENT_ID}?enregistre=1`),
    );
    expect(received).toEqual({
      type: 'APPEL_OFFRES',
      title: 'Acquisition d’émetteurs FM',
      description: '',
      mediaId: null,
      regionId: REGION_ID,
      status: 'BROUILLON',
      year: 2026,
      deadlineAt: new Date('2026-12-31T17:00').toISOString(),
    });
  });

  // Publication sans fichier refusée par l'API : message sous le champ du fichier.
  it('affiche l’erreur de l’API sous le fichier', async () => {
    const user = userEvent.setup();
    server.use(
      http.put(`${BFF}/bff/api/admin/documents/${DOCUMENT_ID}`, () =>
        HttpResponse.json(
          problem(400, 'VALIDATION', 'Données invalides', [
            { field: 'mediaId', message: 'Un fichier est obligatoire pour publier' },
          ]),
          { status: 400 },
        ),
      ),
    );
    renderWithCsrf(<DocumentForm document={documentOf()} regions={REGIONS} />);
    await user.selectOptions(screen.getByLabelText('Statut'), 'PUBLIE');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));
    expect(await screen.findByText('Un fichier est obligatoire pour publier')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Données invalides');
  });
});
