// Configuration Next.js du back-office.

// Type de la configuration, pour l'autocomplétion et la vérification.
import type { NextConfig } from 'next';

// En-têtes envoyés avec toutes les réponses, fichiers statiques compris. La politique de
// sécurité du contenu (CSP), plus stricte, arrivera à l'étape 9 de la feuille de route.
const securityHeaders = [
  // Le back-office ne doit jamais apparaître dans un moteur de recherche. Cet en-tête couvre
  // aussi ce qui n'est pas une page HTML (images, fichiers, futures exportations).
  { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
  // Le navigateur ne devine jamais le type d'un fichier.
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Un autre site ne reçoit que notre domaine, jamais l'adresse complète de la page.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Le back-office ne peut pas être affiché dans un cadre (protection contre le « clickjacking »).
  { key: 'X-Frame-Options', value: 'DENY' },
  // Pas de caméra, de micro ni de localisation : le back-office n'en a pas besoin.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

// Configuration.
const nextConfig: NextConfig = {
  // Serveur autonome (.next/standalone) pour l'image Docker, qui n'a alors pas besoin de
  // node_modules. Le Dockerfile l'active avec NEXT_OUTPUT=standalone. On ne l'active pas
  // partout, parce que sous Windows ses liens symboliques demandent des droits d'administrateur.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  // La bibliothèque de composants est livrée en TypeScript : Next.js la compile avec l'application.
  transpilePackages: ['@ortm/ui'],
  // Configuration TypeScript de l'application. tsconfig.json ne fait que pointer vers elle et vers
  // celle des tests, pour que l'éditeur trouve le bon projet pour chaque fichier.
  typescript: { tsconfigPath: 'tsconfig.app.json' },
  // On n'annonce pas « X-Powered-By: Next.js ».
  poweredByHeader: false,
  // Vérifications supplémentaires de React en développement.
  reactStrictMode: true,
  // En-têtes appliqués à toutes les adresses.
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

// On exporte la configuration.
export default nextConfig;
