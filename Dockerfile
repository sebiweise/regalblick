# Regalblick als Container: Web-Oberfläche, Bild für den Kindle und MQTT-Anbindung.
#   docker run -p 8080:8080 -v ./data:/data ghcr.io/sebiweise/regalblick
# Konfiguration über Umgebungsvariablen, siehe README.

FROM node:26-alpine AS deps
WORKDIR /app
# pnpm in der Version aus package.json (packageManager); Corepack fehlt ab Node 25.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g "$(node -p "require('./package.json').packageManager")" \
 && pnpm install --frozen-lockfile

FROM deps AS build
COPY tsconfig.json tsconfig.build.json vite.config.mts ./
COPY src ./src
# Web-Oberfläche (React): Vite baut sie nach dist/public
COPY web ./web
RUN pnpm build && pnpm prune --prod

FROM node:26-alpine
# Schriften für die Einblendung von Titel und Autor:in
RUN apk add --no-cache font-dejavu
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data PORT=8080
COPY package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# display.html für Tablets und Browser; die Web-Oberfläche steckt in dist/public
COPY public ./public
# Migrationen der Datenbank, beim Start eingespielt (src/db/index.ts)
COPY drizzle ./drizzle
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "dist/main.js"]
