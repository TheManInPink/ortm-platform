-- Contraintes d'intégrité et déclencheurs que le langage Prisma ne sait pas exprimer.
-- La base refuse ainsi un état incohérent même si un programme contient une erreur.

-- ---------------------------------------------------------------------------------------
-- Comptes
-- ---------------------------------------------------------------------------------------

-- La colonne vaut TRUE ou NULL, jamais FALSE : combinée à l'unicité, un seul Super-Admin est possible.
ALTER TABLE "users" ADD CONSTRAINT "users_super_admin_slot_check"
  CHECK ("super_admin_slot" IS NULL OR "super_admin_slot");

-- Les identifiants sont toujours enregistrés en minuscules (pas de doublon « Awa » / « awa »).
ALTER TABLE "users" ADD CONSTRAINT "users_lowercase_check"
  CHECK ("email" = lower("email") AND "username" = lower("username"));

-- Un nom d'utilisateur ne peut pas ressembler à une adresse : la connexion reste sans ambiguïté.
ALTER TABLE "users" ADD CONSTRAINT "users_username_check"
  CHECK (position('@' in "username") = 0);

-- ---------------------------------------------------------------------------------------
-- Articles
-- ---------------------------------------------------------------------------------------

-- Un article publié possède toujours une date de publication.
ALTER TABLE "articles" ADD CONSTRAINT "articles_published_check"
  CHECK ("status" <> 'PUBLIE' OR "published_at" IS NOT NULL);

-- Un article planifié possède toujours une échéance.
ALTER TABLE "articles" ADD CONSTRAINT "articles_scheduled_check"
  CHECK ("status" <> 'PLANIFIE' OR "scheduled_at" IS NOT NULL);

-- Un article archivé possède toujours une date et un motif de retrait.
ALTER TABLE "articles" ADD CONSTRAINT "articles_archived_check"
  CHECK ("status" <> 'ARCHIVE' OR ("archived_at" IS NOT NULL AND "archive_reason" IS NOT NULL));

-- Seul un article publié peut être à la une.
ALTER TABLE "articles" ADD CONSTRAINT "articles_featured_check"
  CHECK (NOT "is_featured" OR "status" = 'PUBLIE');

-- ---------------------------------------------------------------------------------------
-- Recherche plein texte en français, insensible aux accents
-- ---------------------------------------------------------------------------------------

-- Extension standard de suppression des accents.
CREATE EXTENSION IF NOT EXISTS "unaccent" WITH SCHEMA public;

-- Enveloppe immuable, condition nécessaire pour être utilisée dans un index.
CREATE FUNCTION "ortm_unaccent"(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

-- Document de recherche d'un article : titre, chapeau puis texte sans balises.
CREATE FUNCTION "ortm_article_document"(title text, excerpt text, body text) RETURNS tsvector
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$
    SELECT setweight(to_tsvector('french'::regconfig, public.ortm_unaccent(title)), 'A')
        || setweight(to_tsvector('french'::regconfig, public.ortm_unaccent(excerpt)), 'B')
        || setweight(to_tsvector('french'::regconfig, public.ortm_unaccent(regexp_replace(body, '<[^>]*>', ' ', 'g'))), 'C')
  $$;

-- Index inversé correspondant.
CREATE INDEX "articles_search_idx" ON "articles"
  USING GIN ("ortm_article_document"("title", "excerpt", "body"));

-- ---------------------------------------------------------------------------------------
-- Audiovisuel
-- ---------------------------------------------------------------------------------------

-- L'heure d'un créneau respecte le format HH:MM.
ALTER TABLE "newscast_slots" ADD CONSTRAINT "newscast_slots_time_check"
  CHECK ("time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

-- Un journal publié possède toujours une source de lecture.
ALTER TABLE "newscasts" ADD CONSTRAINT "newscasts_playable_check"
  CHECK ("status" <> 'PUBLIE' OR ("provider" IS NOT NULL AND "media_ref" IS NOT NULL));

-- Un épisode publié possède toujours une source de lecture.
ALTER TABLE "episodes" ADD CONSTRAINT "episodes_playable_check"
  CHECK ("status" <> 'PUBLIE' OR ("provider" IS NOT NULL AND "media_ref" IS NOT NULL));

-- Un direct commencé connaît sa vidéo et son heure de début : c'est ce qui rend le replay possible.
ALTER TABLE "live_events" ADD CONSTRAINT "live_events_started_check"
  CHECK (
    "status" IN ('PLANIFIE', 'EN_TEST', 'ANNULE')
    OR ("external_id" IS NOT NULL AND "started_at" IS NOT NULL)
  );

-- Un direct terminé connaît son heure de fin.
ALTER TABLE "live_events" ADD CONSTRAINT "live_events_ended_check"
  CHECK (
    "status" NOT IN ('TERMINE', 'REPLAY_DISPONIBLE', 'REPLAY_INDISPONIBLE')
    OR "ended_at" IS NOT NULL
  );

-- Fonction interdisant la suppression d'un direct déjà diffusé.
CREATE FUNCTION "ortm_protect_live"() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
  BEGIN
    -- Un direct diffusé doit obligatoirement rester consultable sur le site.
    IF OLD."started_at" IS NOT NULL THEN
      RAISE EXCEPTION 'Un direct diffusé ne peut pas être supprimé (id=%)', OLD."id";
    END IF;
    -- Les directs jamais diffusés peuvent être supprimés.
    RETURN OLD;
  END
  $$;

-- Déclencheur associé.
CREATE TRIGGER "live_events_protect"
  BEFORE DELETE ON "live_events"
  FOR EACH ROW EXECUTE FUNCTION "ortm_protect_live"();

-- ---------------------------------------------------------------------------------------
-- Journal d'audit : ajout seulement
-- ---------------------------------------------------------------------------------------

-- Fonction refusant toute modification.
CREATE FUNCTION "ortm_audit_append_only"() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
  BEGIN
    -- Le journal sert de preuve : il ne se réécrit pas.
    RAISE EXCEPTION 'Le journal d''audit est en ajout seulement';
  END
  $$;

-- Interdit la modification et la suppression de lignes.
CREATE TRIGGER "audit_logs_append_only"
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION "ortm_audit_append_only"();

-- ---------------------------------------------------------------------------------------
-- Médias
-- ---------------------------------------------------------------------------------------

-- Un fichier vide n'est jamais accepté.
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_size_check"
  CHECK ("size_bytes" > 0);
