#!/usr/bin/env bash
# Vercel build. With CONVEX_DEPLOY_KEY: copy the server secret into Convex, build Next.js against
# that deployment, push the Convex functions, then seed (when OWNER_EMAIL is set). `convex deploy`
# runs --cmd before it pushes functions, so seeding has to come after it.
# Without the key: build Next.js only, so the site can go up before Convex is connected.
set -euo pipefail
if [ -z "${CONVEX_DEPLOY_KEY:-}" ]; then
  echo "⚠ CONVEX_DEPLOY_KEY is not set: building without the database. Add it in Vercel and redeploy."
  exec npx next build
fi
node scripts/convex-secret.mjs
npx convex deploy --cmd-url-env-var-name NEXT_PUBLIC_CONVEX_URL \
  --cmd 'printf %s "$NEXT_PUBLIC_CONVEX_URL" > .convex-url && npx next build'
if [ -n "${OWNER_EMAIL:-}" ]; then
  NEXT_PUBLIC_CONVEX_URL="$(cat .convex-url)" npx tsx scripts/seed.ts
fi
