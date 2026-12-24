#!/bin/bash
set -euo pipefail
[[ $GITHUB_SHA =~ ^[0-9a-f]{40}$ ]]
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
# A checkout doesn't apply the export-subst rule used by git archive.
printf '%s\n' "$GITHUB_SHA" > client/public/revision.txt
node --input-type=module <<'JS'
import fs from 'node:fs';
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
for (const [name, entry] of Object.entries(lock.packages)) {
  if (name && (!entry.resolved?.startsWith('https://registry.npmjs.org/') || !entry.integrity))
    throw new Error('Review dependency source for ' + name);
}
JS
npm ci --ignore-scripts --no-fund --no-audit
npm run build
node_modules/.bin/tsc -p deploy/production/tsconfig.release.json
test "$(cat dist/revision.txt)" = "$GITHUB_SHA"
