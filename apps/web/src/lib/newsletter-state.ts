// État affiché sous les formulaires de la lettre d'information. Il est dans son propre fichier :
// un fichier « use server » (newsletter.ts) ne peut exporter que des fonctions asynchrones.

// Résultat affiché sous un formulaire.
export interface NewsletterState {
  // Rien d'envoyé, réussite ou erreur.
  status: 'idle' | 'success' | 'error';
  // Message à afficher.
  message: string;
  // Champ en cause, pour le marquer invalide.
  field?: 'email' | 'consent';
  // Saisie renvoyée avec une erreur : React vide le formulaire après chaque envoi, et la
  // personne n'a ainsi rien à retaper.
  values?: { email: string; consent: boolean };
}

// État de départ des formulaires.
export const initialNewsletterState: NewsletterState = { status: 'idle', message: '' };
