# NexaConnect business application (intentionally vulnerable — training only).
# Build context: repository root (see docker-compose.yml).
FROM node:24-bookworm-slim AS build
WORKDIR /srv/app
COPY services/app/package.json services/app/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY services/app/ ./
RUN node scripts/build-client.mjs && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
LABEL org.opencontainers.image.title="nexaconnect-app" \
      org.opencontainers.image.description="Intentionally vulnerable NexaConnect app for local XSS training. Do not expose to a network."
ENV NODE_ENV=production \
    BIND_HOST=0.0.0.0 \
    PORT=3000 \
    CONTROL_PORT=9100 \
    DATA_DIR=/data
WORKDIR /srv/app
COPY --from=build /srv/app /srv/app
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000 9100
HEALTHCHECK --interval=5s --timeout=3s --start-period=10s --retries=12 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:9100/control/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "src/server.js"]
