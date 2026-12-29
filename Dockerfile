# PelliVerse API + site for a Hugging Face Space (Docker SDK, free CPU basic) or any container host.
# No npm packages are needed at runtime: Node 22.18+ runs the TypeScript in worker/src directly.
# No secrets here. Optional settings come from the Space's "Variables and secrets":
#   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (secret) - without them it runs the in-memory demo wedding
#   ALLOWED_ORIGINS - browser origins allowed to call the API (default: GitHub Pages + localhost)
FROM node:22-slim

ENV NODE_ENV=production
WORKDIR /app

# Hugging Face Spaces run containers as uid 1000; the node image's "node" user has that uid.
COPY --chown=node:node package.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node worker/src ./worker/src
COPY --chown=node:node web ./web
RUN rm -rf ./web/test

USER node
EXPOSE 7860
CMD ["sh", "-c", "PORT=${PORT:-7860} exec node server/node-server.mjs"]
