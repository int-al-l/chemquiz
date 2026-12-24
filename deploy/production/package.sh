#!/bin/bash
set -euo pipefail
[[ $GITHUB_SHA =~ ^[0-9a-f]{40}$ ]]
npm test -- --silent=passed-only --maxWorkers=1 --testTimeout=20000 --hookTimeout=20000
npm prune --omit=dev --ignore-scripts --offline --no-fund --no-audit
# Pack only runtime files from the clean checkout, never the CI workspace.
mv package.json package-lock.json dist node_modules release/
git archive "$GITHUB_SHA" data | tar -xf - -C release
(
  cd release
  export NODE_ENV=production HOST=127.0.0.1 PORT=13000
  export DB_FILE="$RUNNER_TEMP/smoke.db" UPLOADS_DIR="$RUNNER_TEMP/uploads"
  export ODAN_ISSUER=https://sso.odanchem.org PUBLIC_URL=https://quiz.odanchem.org ODAN_CLIENT_ID=offline-test
  node --input-type=module < ../deploy/production/smoke.mjs
)
tar --exclude='*/.bin' --exclude='*/.vite' --exclude='*/.cache' --exclude='*/.vitest-cache' \
  -czf "odanquiz-$GITHUB_SHA.tar.gz" -C release package.json package-lock.json data dist server shared node_modules
sha256sum "odanquiz-$GITHUB_SHA.tar.gz"
