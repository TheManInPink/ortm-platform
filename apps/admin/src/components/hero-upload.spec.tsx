// Tests du téléversement de l'illustration : contrôles faits avant l'envoi (format, taille,
// description).

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Outils communs des tests.
import { renderWithCsrf } from '../../test/fixtures';
// Élément testé.
import { HeroUpload } from './hero-upload';

// Fichier image de test (le contenu n'est pas lu par le composant).
function image(name = 'photo.png', type = 'image/png', size = 100) {
  return new File([new Uint8Array(size)], name, { type });
}

// Affiche le composant avec des fonctions espionnes.
function setup() {
  // applyAccept: false laisse passer un fichier refusé par l'attribut accept, pour vérifier
  // que le composant le refuse lui aussi.
  const user = userEvent.setup({ applyAccept: false });
  renderWithCsrf(<HeroUpload hero={null} onUploaded={vi.fn()} onRemove={vi.fn()} />);
  return { user };
}

describe('HeroUpload', () => {
  // Rendu sans illustration.
  it('indique qu’il n’y a pas encore d’illustration', () => {
    setup();
    expect(screen.getByText('Aucune illustration pour l’instant.')).toBeVisible();
  });

  // Format refusé avant l'envoi.
  it('refuse un fichier qui n’est pas une image', async () => {
    const { user } = setup();
    await user.upload(screen.getByLabelText('Nouvelle image'), image('note.txt', 'text/plain'));
    await user.click(screen.getByRole('button', { name: 'Téléverser l’image' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Formats acceptés');
  });

  // Taille refusée avant l'envoi.
  it('refuse une image de plus de 8 Mo', async () => {
    const { user } = setup();
    await user.upload(
      screen.getByLabelText('Nouvelle image'),
      image('grande.png', 'image/png', 8 * 1024 * 1024 + 1),
    );
    await user.click(screen.getByRole('button', { name: 'Téléverser l’image' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('L’image dépasse 8 Mo.');
  });

  // Description obligatoire.
  it('exige une description de l’image', async () => {
    const { user } = setup();
    await user.upload(screen.getByLabelText('Nouvelle image'), image());
    await user.click(screen.getByRole('button', { name: 'Téléverser l’image' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Décrivez l’image');
  });

  // L'envoi réussi n'est pas testé ici : dans jsdom, le fetch de Node (undici) et MSW ne
  // s'entendent pas sur la longueur d'un corps multipart. Le parcours Playwright téléverse une
  // vraie image à travers le BFF jusqu'à l'API.
});
