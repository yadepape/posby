# Dockerfile multi-stage pour optimiser la taille de l'image

# Stage 1: Build du frontend React
FROM node:18-alpine AS frontend-builder

WORKDIR /app/client

# Copier les fichiers de dépendances
COPY client/package*.json ./

# Installer les dépendances
RUN npm ci --only=production

# Copier le code source
COPY client/ ./

# Build de l'application React
RUN npm run build

# Stage 2: Setup du backend Node.js
FROM node:18-alpine AS backend-builder

WORKDIR /app/server

# Copier les fichiers de dépendances
COPY server/package*.json ./

# Installer les dépendances
RUN npm ci --only=production

# Stage 3: Image finale
FROM node:18-alpine

# Installer les dépendances système nécessaires
RUN apk add --no-cache \
    postgresql-client \
    curl \
    && rm -rf /var/cache/apk/*

# Créer un utilisateur non-root
RUN addgroup -g 1001 -S nodejs && \
    adduser -S posbi -u 1001

WORKDIR /app

# Copier les dépendances du backend
COPY --from=backend-builder --chown=posbi:nodejs /app/server/node_modules ./server/node_modules

# Copier le code du backend
COPY --chown=posbi:nodejs server/ ./server/

# Copier le build du frontend
COPY --from=frontend-builder --chown=posbi:nodejs /app/client/build ./client/build

# Copier les fichiers de configuration
COPY --chown=posbi:nodejs package*.json ./

# Créer les dossiers nécessaires
RUN mkdir -p uploads logs && \
    chown -R posbi:nodejs uploads logs

# Exposer le port
EXPOSE 5000

# Changer vers l'utilisateur non-root
USER posbi

# Variables d'environnement par défaut
ENV NODE_ENV=production
ENV PORT=5000

# Commande de santé
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:5000/api/health || exit 1

# Commande de démarrage
CMD ["node", "server/app.js"]
