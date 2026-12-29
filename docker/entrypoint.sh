#!/bin/sh
set -eu
node /app/docker/configure.mjs
node /app/node_modules/wrangler/bin/wrangler.js d1 migrations apply DB \
  --local --config /app/dist/server/wrangler.docker.json \
  --persist-to /app/.wrangler/state
node /app/docker/import-initial-data.mjs
node /app/docker/recover-fuel-sheet.mjs
node /app/docker/restore-september-fuel.mjs
node /app/docker/recover-oil-2026.mjs
node /app/docker/annotate-oil-wellington.mjs
node /app/docker/recover-vita-history.mjs
node /app/docker/price-vita-history.mjs
node /app/docker/regularize-historical-sales.mjs
node /app/docker/apply-review-2027.mjs
exec node /app/node_modules/wrangler/bin/wrangler.js dev \
  --local --config /app/dist/server/wrangler.docker.json \
  --persist-to /app/.wrangler/state --ip 0.0.0.0 --port 3000 \
  --local-protocol http --inspector-port 0
