-- Retrait définitif des résultats du BAC et du DEF et des CV d'agents (décision du 2 décembre 2026).
-- Ces documents contenaient des données personnelles, souvent de mineurs : ils sortent du projet.

-- On supprime d'abord les lignes concernées, sinon le changement de type échouerait.
DELETE FROM "institutional_documents" WHERE "type" IN ('CV_AGENT', 'RESULTAT_BAC', 'RESULTAT_DEF');

-- La permission spéciale qui encadrait leur publication n'a plus de raison d'être.
-- La suppression se propage aux rôles et aux comptes qui la détenaient.
DELETE FROM "permissions" WHERE "code" = 'document:publish-sensitive';

-- PostgreSQL ne sait pas retirer une valeur d'énumération : on crée un nouveau type puis on bascule.
BEGIN;
CREATE TYPE "document_type_new" AS ENUM ('APPEL_OFFRES', 'TARIF', 'BIOGRAPHIE_DG');
ALTER TABLE "institutional_documents" ALTER COLUMN "type" TYPE "document_type_new" USING ("type"::text::"document_type_new");
ALTER TYPE "document_type" RENAME TO "document_type_old";
ALTER TYPE "document_type_new" RENAME TO "document_type";
DROP TYPE "public"."document_type_old";
COMMIT;

-- La filière (propre au BAC) et l'indicateur « sensible » ne servent plus.
ALTER TABLE "institutional_documents" DROP COLUMN "is_sensitive",
DROP COLUMN "stream";
