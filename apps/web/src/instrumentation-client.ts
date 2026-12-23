// Exécuté dans le navigateur avant que la page devienne interactive : attrape les erreurs
// JavaScript et les envoie au serveur du site public, qui les nettoie et les transmet.

// Écoute des erreurs de la page.
import { installErrorReporting } from '@ortm/observability/browser';

// Route du même site qui reçoit les signalements.
installErrorReporting('/api/erreurs');
