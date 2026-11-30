# XSS Academy training dashboard.
# Build context: repository root (lab manifests and app source are baked in
# so the dashboard can show manifests and vulnerable/secure code excerpts).
FROM node:24-bookworm-slim
WORKDIR /srv/dashboard
COPY services/dashboard/package.json services/dashboard/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY services/dashboard/ ./
COPY labs /srv/labs
COPY services/app/src /srv/app-source/src
ENV NODE_ENV=production \
    BIND_HOST=0.0.0.0 \
    PORT=4000 \
    LABS_DIR=/srv/labs \
    APP_SOURCE_DIR=/srv/app-source \
    DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 4000
HEALTHCHECK --interval=5s --timeout=3s --start-period=10s --retries=12 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "src/server.js"]
