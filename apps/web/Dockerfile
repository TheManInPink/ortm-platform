# Image de production du site public. Contexte : racine du dépôt.
# Commande : docker build -f apps/web/Dockerfile -t ortm-web .

# Étape 1 : compilation
# Version LTS de Node.js, la même que pour l'API.
FROM node:26-slim AS build
# Dossier de travail.
WORKDIR /repo
# Gestionnaire de paquets unique du projet (Corepack n'est plus fourni avec Node.js 25+).
RUN npm install --global pnpm@10.33.0
# Nx sans processus résident, Next.js sans télémétrie, et sortie autonome (voir next.config.ts).
ENV NX_DAEMON=false CI=true NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
# Fichiers décrivant les dépendances, copiés d'abord pour profiter du cache.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tools/only-pnpm.mjs tools/
COPY apps/web/package.json apps/web/
COPY packages/ui/package.json packages/ui/
COPY packages/api-client/package.json packages/api-client/
COPY packages/domain/package.json packages/domain/
COPY packages/observability/package.json packages/observability/
# Installation conforme au verrouillage.
RUN pnpm install --frozen-lockfile
# Sources.
COPY . .
# Compilation, avec le client typé dont l'application dépend.
RUN pnpm nx run web:build

# Étape 2 : exécution
# Image minimale.
FROM node:26-slim AS web
# Production, port d'écoute, et écoute sur toutes les interfaces du conteneur.
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# Dossier de travail.
WORKDIR /app
# Serveur autonome produit par Next.js : seulement les fichiers vraiment utilisés.
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
# Fichiers statiques (JavaScript, CSS) et dossier public, que le serveur autonome ne copie pas.
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
# Compte sans privilège.
USER node
# Port documentaire.
EXPOSE 3000
# Sonde de vie : un fichier statique suffit à montrer que le serveur répond.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/icon.svg').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
# Démarrage direct : les signaux d'arrêt atteignent bien le serveur.
CMD ["node", "apps/web/server.js"]
