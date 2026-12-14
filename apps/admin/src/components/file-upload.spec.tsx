// Tests du téléversement d'un fichier joint : contrôles faits avant l'envoi (format, taille).
// L'envoi réussi passe par le parcours Playwright, comme pour les images : dans jsdom, MSW et
// le fetch de Node ne s'entendent pas sur un corps multipart.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Outils communs des tests.
import { renderWithCsrf } from '../../test/fixtures';
// Élément testé.
import { FileUpload } from './file-upload';

// Fichier de test (le contenu n'est pas lu par le composant).
function file(name: string, type: string, size = 100) {
  return new File([new Uint8Array(size)], name, { type });
}

// Affiche le composant.
function setup(current: { name: string; sizeBytes?: number } | null = null) {
  // applyAccept: false laisse passer un fichier refusé par l'attribut accept.
  const user = userEvent.setup({ applyAccept: false });
  const onRemove = vi.fn();
  renderWithCsrf(
    <FileUpload legend="Pièce jointe" file={current} onUploaded={vi.fn()} onRemove={onRemove} />,
  );
  return { user, onRemove };
}

describe('FileUpload', () => {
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
