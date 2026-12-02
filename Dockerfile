# EduBridge production image (setup/deployment.md §5). One image, three uses:
#   web       (default)                 npx next start, listening on $PORT (default 3000)
#   worker    command: npm run worker   exactly one instance
#   release   command: npm run db:migrate   once per deploy, with MIGRATION_DATABASE_URL, before the new web starts
# No secrets are baked in: every page is rendered per request and reads its settings when the container starts.
# Development dependencies stay installed: the worker and migrations run TypeScript with tsx.
FROM node:22-bookworm-slim

ENV NEXT_TELEMETRY_DISABLED=1
RUN mkdir -p /app && chown node:node /app
WORKDIR /app
USER node

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY --chown=node:node . .
RUN npm run build

ENV NODE_ENV=production
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh", "-c", "exec npx next start -H 0.0.0.0 -p ${PORT:-3000}"]
