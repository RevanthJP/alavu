# Alavu production image. Runs with no API keys (Chrome's built-in speech + typed input).
# Build:  docker compose up --build      Open: http://localhost:3000 in Chrome

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S alavu && adduser -S alavu -G alavu
COPY --from=build /app/public ./public
COPY --from=build --chown=alavu:alavu /app/.next/standalone ./
COPY --from=build --chown=alavu:alavu /app/.next/static ./.next/static
USER alavu
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/api/config >/dev/null || exit 1
CMD ["node", "server.js"]
