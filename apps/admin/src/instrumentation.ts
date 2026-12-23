// Suivi des erreurs du serveur Next.js du back-office. Next.js appelle onRequestError pour chaque
// erreur survenue pendant le rendu d'une page, une route ou une action. Sans SENTRY_DSN, rien
// n'est envoyé.

// Type fourni par Next.js.
import type { Instrumentation } from 'next';

// Signale l'erreur, avec l'identifiant de la requête posé par proxy.ts.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  // Le client utilise des modules de Node.js, absents de l'environnement « edge ».
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // Chargé seulement quand une erreur arrive.
  const { reporterFromEnv, reportRequestError } = await import('@ortm/observability/server');
  await reportRequestError(reporterFromEnv('admin'), error, request, context);
};
