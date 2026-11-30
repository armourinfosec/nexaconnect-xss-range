# Lab validator: Playwright + Chromium simulating NexaConnect users.
# The official Playwright image pins the browser build to the library version.
FROM mcr.microsoft.com/playwright:v1.65.1-noble
WORKDIR /srv/validator
COPY services/validator/package.json services/validator/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY services/validator/ ./
COPY labs /srv/labs
ENV NODE_ENV=production \
    BIND_HOST=0.0.0.0 \
    PORT=7000 \
    LABS_DIR=/srv/labs \
    HOME=/tmp
RUN chown -R pwuser:pwuser /srv/validator
USER pwuser
EXPOSE 7000
HEALTHCHECK --interval=5s --timeout=3s --start-period=10s --retries=12 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:7000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "src/server.js"]
