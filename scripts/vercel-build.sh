#!/usr/bin/env bash
# Vercel build. With CONVEX_DEPLOY_KEY: copy the server secret into Convex, deploy the Convex
# functions, seed (when OWNER_EMAIL is set) and build Next.js. Without it: build Next.js only,
# so the site can go up before Convex is connected (pages that need data will show an error).
set -euo pipefail
if [ -z "${CONVEX_DEPLOY_KEY:-}" ]; then
  echo "⚠ CONVEX_DEPLOY_KEY is not set: building without the database. Add it in Vercel and redeploy."
  exec npx next build
fi
node scripts/convex-secret.mjs
exec npx convex deploy --cmd-url-env-var-name NEXT_PUBLIC_CONVEX_URL --cmd "npm run build:app"
