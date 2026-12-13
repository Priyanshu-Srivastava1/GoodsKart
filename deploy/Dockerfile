# One image builds the whole GoodsKart monorepo: API (NestJS), admin (Next.js) and the website (Expo web export).
# docker-compose.prod.yml runs the API and admin from it, and Caddy serves the website files from it.
FROM node:24-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY . .
RUN npm ci
# Public addresses are baked into the website and admin at build time.
ARG DOMAIN
ARG GOOGLE_MAPS_BROWSER_KEY=""
ENV EXPO_PUBLIC_WEB_API_URL=https://api.${DOMAIN}/api/v1 \
    EXPO_PUBLIC_WEBSITE_URL=https://${DOMAIN} \
    EXPO_PUBLIC_GOOGLE_MAPS_BROWSER_KEY=${GOOGLE_MAPS_BROWSER_KEY} \
    NEXT_PUBLIC_API_URL=https://api.${DOMAIN}/api/v1 \
    NEXT_PUBLIC_WEBSITE_URL=https://${DOMAIN} \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build:api && npm run build:admin && npm run build:web
ENV NODE_ENV=production
EXPOSE 4000 3001

FROM caddy:2-alpine AS web
COPY --from=build /app/apps/mobile/dist /srv/www
COPY deploy/Caddyfile /etc/caddy/Caddyfile
