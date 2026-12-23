// Route POST /bff/erreurs : reçoit les erreurs JavaScript des navigateurs. Elle vérifie que l'envoi
// vient d'une page du back-office, retire tout ce qui est personnel et transmet à GlitchTip. L'adresse
// IP du visiteur n'est ni lue ni transmise.

// Route et client communs aux deux fronts.
import { clientReportHandler, reporterFromEnv } from '@ortm/observability/server';

// 30 signalements par minute au plus pour tout le serveur : assez pour comprendre une panne.
export const POST = clientReportHandler(() => reporterFromEnv('admin'));
