// Tests du téléversement d'un fichier joint : contrôles faits avant l'envoi (format, taille).
// L'envoi réussi passe par le parcours Playwright, comme pour les images : dans jsdom, MSW et
// le fetch de Node ne s'entendent pas sur un corps multipart.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { MEDIA_ID, problem, renderWithCsrf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Élément testé.
import { FileUpload, type AttachedFile } from './file-upload';

// Fichier de test (le contenu n'est pas lu par le composant).
function file(name: string, type: string, size = 100) {
  return new File([new Uint8Array(size)], name, { type });
}

// Affiche le composant.
function setup(current: AttachedFile | null = null) {
  // applyAccept: false laisse passer un fichier refusé par l'attribut accept.
  const user = userEvent.setup({ applyAccept: false });
  const onRemove = vi.fn();
  renderWithCsrf(
    <FileUpload legend="Pièce jointe" file={current} onUploaded={vi.fn()} onRemove={onRemove} />,
  );
  return { user, onRemove };
}

describe('FileUpload', () => {
  // Analyse antivirus en cours : état affiché, fichier pas encore ouvrable.
  it('signale l’analyse antivirus en cours', () => {
    setup({ name: 'tarifs.pdf', mediaId: MEDIA_ID, scanStatus: 'EN_ATTENTE' });
    expect(screen.getByText(/Analyse antivirus en cours/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ouvrir le fichier' })).toBeNull();
  });

  // Fichier infecté : retiré, il faut en envoyer un autre.
  it('signale un fichier infecté', () => {
    setup({ name: 'piege.pdf', mediaId: MEDIA_ID, scanStatus: 'INFECTE' });
    expect(screen.getByText(/Virus trouvé : fichier retiré/)).toHaveTextContent(
      'Téléversez un autre fichier.',
    );
  });

  // Fichier sain : il s'ouvre par un lien signé demandé à l'API.
  it('ouvre un fichier sain par un lien signé', async () => {
    // Le navigateur suit le lien : on remplace la navigation par une fonction espion.
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    server.use(
      http.get(`${BFF}/bff/api/admin/media/${MEDIA_ID}/signed-url`, () =>
        HttpResponse.json({ url: 'https://stockage.test/fichier?signature=x', expiresAt: '' }),
      ),
    );
    const { user } = setup({ name: 'tarifs.pdf', mediaId: MEDIA_ID, scanStatus: 'SAIN' });
    expect(screen.getByText('Analysé, aucun virus')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Ouvrir le fichier' }));
    await vi.waitFor(() =>
      expect(assign).toHaveBeenCalledWith('https://stockage.test/fichier?signature=x'),
    );
    vi.unstubAllGlobals();
  });

  // Lien refusé par l'API (analyse relancée entre-temps...).
  it('affiche le refus du lien signé', async () => {
    server.use(
      http.get(`${BFF}/bff/api/admin/media/${MEDIA_ID}/signed-url`, () =>
        HttpResponse.json(problem(409, 'ANALYSE_EN_COURS', 'Analyse antivirus en cours'), {
          status: 409,
        }),
      ),
    );
    const { user } = setup({ name: 'tarifs.pdf', mediaId: MEDIA_ID, scanStatus: 'NON_ANALYSE' });
    await user.click(screen.getByRole('button', { name: 'Ouvrir le fichier' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Analyse antivirus en cours');
  });

  // Fichier actuel affiché avec son poids, et bouton pour le retirer.
  it('montre le fichier actuel et permet de le retirer', async () => {
    const { user, onRemove } = setup({ name: 'communique.pdf', sizeBytes: 245760 });
    expect(screen.getByText('communique.pdf')).toBeVisible();
    expect(screen.getByText('(240 Ko)')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Retirer le fichier' }));
    expect(onRemove).toHaveBeenCalled();
  });

  // Aucun fichier choisi.
  it('demande de choisir un fichier', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Téléverser le fichier' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choisissez d’abord un fichier.');
  });

  // Format refusé.
  it('refuse une image ou un document Word', async () => {
    const { user } = setup();
    await user.upload(
      screen.getByLabelText('Nouveau fichier'),
      file('note.docx', 'application/msword'),
    );
    await user.click(screen.getByRole('button', { name: 'Téléverser le fichier' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Formats acceptés : PDF');
  });

  // PDF trop lourd.
  it('refuse un PDF de plus de 20 Mo', async () => {
    const { user } = setup();
    await user.upload(
      screen.getByLabelText('Nouveau fichier'),
      file('gros.pdf', 'application/pdf', 20 * 1024 * 1024 + 1),
    );
    await user.click(screen.getByRole('button', { name: 'Téléverser le fichier' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ce PDF dépasse 20 Mo.');
  });
});
