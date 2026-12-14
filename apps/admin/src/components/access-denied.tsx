// Page affichée à la place d'une page du back-office quand le compte n'a pas la permission
// demandée. L'API refuserait de toute façon chaque appel : on le dit tout de suite, avec la
// permission qui manque, au lieu d'afficher une erreur incompréhensible.

// Lien interne de Next.js.
import Link from 'next/link';
// Catalogue des permissions, pour leur libellé.
import { PERMISSIONS, type PermissionCode } from '@ortm/domain';
// Style des liens.
import { linkClass } from './styles';

// Propriétés.
interface AccessDeniedProps {
  // Permission exigée par la page.
  permission: PermissionCode;
}

// Composant serveur.
export function AccessDenied({ permission }: AccessDeniedProps) {
  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Accès refusé</h1>
      <p role="alert" className="mt-4 max-w-prose">
        Votre compte n’a pas la permission « {PERMISSIONS[permission]} ». Si vous en avez besoin,
        demandez-la à un administrateur.
      </p>
      <p className="mt-6">
        <Link href="/" className={linkClass}>
          Revenir au tableau de bord
        </Link>
      </p>
    </main>
  );
}
