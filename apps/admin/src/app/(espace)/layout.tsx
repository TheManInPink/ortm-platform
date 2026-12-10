// Mise en page de l'espace de travail (toutes les pages qui demandent une session) : barre de
// navigation, nom de la personne connectée et bouton de déconnexion.

// Lien interne de Next.js.
import Link from 'next/link';
// Bouton de déconnexion.
import { LogoutButton } from '../../components/logout-button';
// Libellé du rôle.
import { roleLabel } from '../../lib/labels';
// Profil (renvoie vers la connexion sans session).
import { getMe } from '../../lib/server/api';

// Liens de la barre de navigation.
const LINKS = [
  { href: '/', label: 'Tableau de bord' },
  { href: '/articles', label: 'Articles' },
  { href: '/compte', label: 'Mon compte' },
];

// Mise en page.
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  // Personne connectée.
  const me = await getMe();
  return (
    <>
      <div className="border-b border-encre-douce/20 bg-papier">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          {/* Navigation principale. */}
          <nav aria-label="Navigation principale">
            <ul className="flex flex-wrap gap-4">
              {LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="font-semibold text-vert-700 hover:underline">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {/* Personne connectée. */}
          <div className="flex items-center gap-3">
            <p className="text-sm">
              <span className="font-semibold">{me.displayName}</span>
              <span className="text-encre-douce"> · {roleLabel(me.role)}</span>
            </p>
            <LogoutButton />
          </div>
        </div>
      </div>
      {children}
    </>
  );
}
