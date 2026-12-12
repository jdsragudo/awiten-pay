FROM node:22.6.0-slim

WORKDIR /app

ENV NODE_ENV=production

# Copy root and workspace manifests first for deterministic layer caching
COPY package*.json ./
COPY apps/server/package.json ./apps/server/package.json
COPY packages/agent/package.json ./packages/agent/package.json
COPY packages/shared/package.json ./packages/shared/package.json

RUN npm ci --omit=dev

# Copy application source with non-root ownership
COPY --chown=node:node . .

USER node

EXPOSE 3001

CMD ["node", "apps/server/src/index.js"]
