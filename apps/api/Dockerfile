# Image de production de l'API. Contexte : racine du dépôt.
# Commande : docker build -f apps/api/Dockerfile -t ortm-api .

# --- Étape 1 : compilation ----------------------------------------------------------------
# Version LTS de Node.js.
FROM node:26-slim AS build
# Dossier de travail.
WORKDIR /repo
# Gestionnaire de paquets unique du projet (Corepack n'est plus fourni avec Node.js 25+).
RUN npm install --global pnpm@10.33.0
# Nx sans processus résident.
ENV NX_DAEMON=false CI=true
# Fichiers décrivant les dépendances, copiés d'abord pour profiter du cache.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tools/only-pnpm.mjs tools/
COPY apps/api/package.json apps/api/
COPY packages/domain/package.json packages/domain/
COPY packages/database/package.json packages/database/
# Installation conforme au verrouillage.
RUN pnpm install --frozen-lockfile
# Sources.
COPY . .
# Compilation de l'API et de ses bibliothèques.
RUN pnpm nx run api:build
# Extraction de l'API avec ses seules dépendances de production.
RUN pnpm --filter @ortm/api deploy --prod --legacy /out

# --- Étape 2 : migrations (docker build --target migrate) ---------------------------------
# Réutilise l'étape complète, qui contient la CLI Prisma.
FROM build AS migrate
# Pas de message publicitaire de mise à jour dans les journaux.
ENV PRISMA_HIDE_UPDATE_MESSAGE=1
# Applique les migrations et les données de référence (relançables sans risque), puis s'arrête.
CMD ["sh", "-c", "pnpm --filter @ortm/database exec prisma migrate deploy && pnpm --filter @ortm/database exec tsx prisma/seed.ts"]

# --- Étape 3 : exécution ------------------------------------------------------------------
# Image minimale.
FROM node:26-slim AS api
# Environnement de production.
ENV NODE_ENV=production
# Dossier de travail.
WORKDIR /app
# Application seule, sans outils de développement.
COPY --from=build --chown=node:node /out ./
# Compte sans privilège.
USER node
# Port documentaire.
EXPOSE 3333
# Sonde de vie.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3333)+'/api/v1/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
# Démarrage direct : les signaux d'arrêt atteignent bien l'application.
CMD ["node", "--enable-source-maps", "dist/main.js"]
