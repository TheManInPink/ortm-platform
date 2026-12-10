// Tests unitaires du back-office (Vitest, React Testing Library et MSW).

// Conversion d'une adresse de fichier en chemin.
import { fileURLToPath } from 'node:url';
// Transformation du JSX pour les tests.
import react from '@vitejs/plugin-react';
// Fonction de configuration.
import { defineConfig } from 'vitest/config';

// « server-only » lève une erreur hors des composants serveur de Next.js. Dans les tests, on le
// remplace par sa version vide, celle que Next.js utilise côté serveur. On calcule seulement le
// chemin, sans chercher le paquet : Nx lit ce fichier pour construire son graphe, même dans
// l'image Docker du site, où les dépendances du back-office ne sont pas installées.
const serverOnlyEmpty = fileURLToPath(
  new URL('./node_modules/server-only/empty.js', import.meta.url),
);

// On exporte la configuration.
export default defineConfig(() => ({
  // Racine du projet.
  root: import.meta.dirname,
  // Cache propre à ce projet.
  cacheDir: '../../node_modules/.vite/apps/admin',
  // Prise en charge de React.
  plugins: [react()],
  // Remplacement de « server-only ».
  resolve: { alias: [{ find: /^server-only$/, replacement: serverOnlyEmpty }] },
  test: {
    // Nom affiché.
    name: 'admin',
    // Exécution unique.
    watch: false,
    // describe, it, expect et vi disponibles partout.
    globals: true,
    // Faux navigateur pour afficher les composants.
    environment: 'jsdom',
    // Adresse de la fausse page (le BFF est appelé sur cette origine).
    environmentOptions: { jsdom: { url: 'http://localhost:3000' } },
    // Vérifications du DOM et serveur MSW (fausses réponses du BFF et de l'API).
    setupFiles: ['./vitest.setup.ts'],
    // Variables fixes : les tests ne dépendent pas du fichier .env du poste.
    env: {
      API_URL: 'http://api.test',
      BFF_SHARED_SECRET: 'secret-partage-de-test',
      ADMIN_ORIGIN: '',
    },
    // Fichiers de test, à côté du code testé.
    include: ['src/**/*.spec.{ts,tsx}'],
    // Rapport standard.
    reporters: ['default'],
    // Couverture.
    coverage: { reportsDirectory: './test-output/vitest/coverage', provider: 'v8' as const },
  },
}));
