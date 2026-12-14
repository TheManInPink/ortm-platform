-- Étape 7 : analyse antivirus des fichiers, dimensions des images, et envoi de la lettre
-- d'information par la file de tâches (pg-boss crée lui-même son schéma « pgboss »).

-- État de l'analyse antivirus d'un fichier.
CREATE TYPE "media_scan_status" AS ENUM ('NON_ANALYSE', 'EN_ATTENTE', 'SAIN', 'INFECTE');

-- État de l'envoi d'un numéro à un abonné.
CREATE TYPE "delivery_status" AS ENUM ('EN_ATTENTE', 'ENVOYEE', 'ECHEC');

-- Médias : dimensions après redimensionnement et résultat de l'analyse antivirus.
-- Les fichiers déjà en base gardent « NON_ANALYSE » : ils datent d'avant l'antivirus.
ALTER TABLE "media_assets" ADD COLUMN     "height" INTEGER,
ADD COLUMN     "scan_signature" TEXT,
ADD COLUMN     "scan_status" "media_scan_status" NOT NULL DEFAULT 'NON_ANALYSE',
ADD COLUMN     "scanned_at" TIMESTAMPTZ(3),
ADD COLUMN     "width" INTEGER;

-- Numéros de la lettre d'information.
CREATE TABLE "newsletter_issues" (
    "id" UUID NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_by_id" UUID NOT NULL,
    "recipient_count" INTEGER,
    "prepared_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "newsletter_issues_pkey" PRIMARY KEY ("id")
);

-- Un envoi par numéro et par abonné : c'est ce qui permet de reprendre sans renvoyer deux fois.
CREATE TABLE "newsletter_deliveries" (
    "issue_id" UUID NOT NULL,
    "subscriber_id" UUID NOT NULL,
    "status" "delivery_status" NOT NULL DEFAULT 'EN_ATTENTE',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "sent_at" TIMESTAMPTZ(3),

    CONSTRAINT "newsletter_deliveries_pkey" PRIMARY KEY ("issue_id","subscriber_id")
);

-- Liste des numéros, du plus récent au plus ancien.
CREATE INDEX "newsletter_issues_created_at_idx" ON "newsletter_issues"("created_at" DESC);

-- Clé étrangère vers l'auteur de l'envoi.
CREATE INDEX "newsletter_issues_created_by_id_idx" ON "newsletter_issues"("created_by_id");

-- Compteurs d'un numéro par état (envoyés, en attente, en échec).
CREATE INDEX "newsletter_deliveries_issue_id_status_idx" ON "newsletter_deliveries"("issue_id", "status");

-- Clé étrangère vers l'abonné.
CREATE INDEX "newsletter_deliveries_subscriber_id_idx" ON "newsletter_deliveries"("subscriber_id");

-- Un compte qui a lancé un envoi ne peut pas être supprimé physiquement.
ALTER TABLE "newsletter_issues" ADD CONSTRAINT "newsletter_issues_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Supprimer un numéro supprime ses envois.
ALTER TABLE "newsletter_deliveries" ADD CONSTRAINT "newsletter_deliveries_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "newsletter_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Effacer une adresse efface aussi son historique d'envoi.
ALTER TABLE "newsletter_deliveries" ADD CONSTRAINT "newsletter_deliveries_subscriber_id_fkey" FOREIGN KEY ("subscriber_id") REFERENCES "newsletter_subscribers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Garde-fous : un compteur n'est jamais négatif, et une signature de virus va avec « INFECTE ».
ALTER TABLE "newsletter_issues" ADD CONSTRAINT "newsletter_issues_recipient_count_check" CHECK ("recipient_count" IS NULL OR "recipient_count" >= 0);
ALTER TABLE "newsletter_deliveries" ADD CONSTRAINT "newsletter_deliveries_attempts_check" CHECK ("attempts" >= 0);
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_scan_signature_check" CHECK ("scan_signature" IS NULL OR "scan_status" = 'INFECTE');
