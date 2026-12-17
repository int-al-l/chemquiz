#!/usr/bin/env bash
# Install this file separately. Never execute scripts from a new revision on the host.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
exec 9>.deploy.lock
flock -n 9 || exit 0
repo=https://github.com/int-al-l/chemquiz.git
ref=refs/heads/v2
export GIT_TERMINAL_PROMPT=0
git_src() { git --git-dir=source.git "$@"; }
tip() { timeout 45 git ls-remote --exit-code "$repo" "$ref" | cut -f1; }
running() { [[ -n $(docker compose ps --status running -q funnel) ]]; }
# A manual stop or reboot must not cause an unsolicited start.
running || exit 0
old=$(cat REVISION)
sha=$(tip)
[[ $sha =~ ^[a-f0-9]{40}$ ]]
[[ $sha != "$old" ]] || exit 0
printf 'ChemQuiz v2 %s -> %s\n' "$old" "$sha"
[[ -d source.git ]] || git init --bare -q source.git
depth=()
git_src rev-parse --verify -q "$ref" >/dev/null || depth=(--depth=1)
timeout 360 git --git-dir=source.git fetch --quiet --no-tags "${depth[@]}" "$repo" "+$ref:$ref"
[[ $(git_src rev-parse "$ref") == "$sha" ]] || exit 0

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/src"
git_src archive "$sha" client data server shared test package.json package-lock.json \
  tsconfig.json vite.config.ts vitest.config.ts | tar -xf - -C "$work/src"
chmod -R a+rX "$work/src"
# The Dockerfile is the reviewed, locally installed one. No Docker or Tailscale
# socket, .env, database or credentials are passed into the build.
image=chemquiz-v2:candidate
docker build --pull=false --label "org.opencontainers.image.revision=$sha" -t "$image" -f - "$work/src" < deploy/Dockerfile
# Smoke-test a clean install with runtime permissions before stopping anything.
docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges \
  --user "$(id -u):$(id -g)" --tmpfs /tmp:rw,noexec,nosuid,size=64m --memory 768m \
  -e DB_FILE=/tmp/check.db -e UPLOADS_DIR=/tmp/uploads -e ALLOW_DEMO_SIGN_IN=1 \
  "$image" node --input-type=module -e '
    await import("./server/index.ts");
    const result = await fetch("http://127.0.0.1:3000/api/decks", {signal: AbortSignal.timeout(6000)});
    process.exit(result.ok ? 0 : 1);
  '
[[ $(tip) == "$sha" ]] || { echo "A newer push is pending"; exit 0; }
running || exit 0
# A room lives in process memory. Defer while the host or any player is connected.
connections() {
  docker compose exec -T app cat /proc/net/tcp /proc/net/tcp6 </dev/null |
    awk '$2 ~ /:0BB8$/ && $4 == "01" {n++} END {print n+0}'
}
if [[ $(connections) != 0 ]]; then
  sleep 6
  if [[ $(connections) != 0 ]]; then
    echo "Clients connected, deferring update"
    exit 0
  fi
fi
previous=$(docker inspect --format '{{.Image}}' "$(docker compose ps -q app)")
archive="backups/deploy-$(date -u +%Y%m%dT%H%M%SZ)-${old:0:12}"
mkdir -p "$archive"
cp REVISION "$archive/"
docker tag "$previous" chemquiz-v2:previous

# Keep traffic out until the migration and OIDC checks pass. Back up the DB
# after the last write and keep the original persistent uploads directory.
rollback() {
  trap - EXIT INT TERM
  echo "Deployment failed, restoring $old" >&2
  docker compose stop web app
  if [[ -f "$archive/ready" ]]; then
    mkdir -p "$archive/failed"
    for file in data/chemquiz.db{,-wal,-shm}; do if [[ -f "$file" ]]; then mv "$file" "$archive/failed/"; fi; done
    cp "$archive/chemquiz.db" data/chemquiz.db
  fi
  docker tag "$previous" chemquiz-v2:live
  cp "$archive/REVISION" REVISION
  docker compose up -d --force-recreate --wait --wait-timeout 75 web
  rm -rf "$work"
  exit 1
}
trap rollback EXIT
trap 'exit 1' INT TERM
docker compose stop web app
# Container logs disappear on recreation. Keep only the redacted SSO records.
if ! docker compose logs --no-color --no-log-prefix app |
  awk '/^\{"event":"sso_error","time":"[0-9T:Z.-]+","requestId":"[a-zA-Z0-9-]+","stage":"[a-z]+","reason":"[a-zA-Z0-9_]+"\}$/' > "$archive/sso-errors.jsonl"; then
  echo "Could not archive SSO errors for $old" >&2
fi
python3 - "$archive" <<'PY'
import sqlite3, sys
from pathlib import Path
archive = Path(sys.argv[1])
with sqlite3.connect('file:data/chemquiz.db?mode=ro', uri=True) as db, sqlite3.connect(archive / 'chemquiz.db') as backup:
    db.backup(backup)
    if backup.execute('pragma quick_check').fetchone() != ('ok',):
        raise SystemExit('SQLite backup check failed')
(archive / 'ready').touch()
PY
docker tag "$image" chemquiz-v2:live
docker compose up -d --force-recreate --wait --wait-timeout 75 app
docker compose exec -T app node --input-type=module - <<'JS'
import assert from 'node:assert/strict';
const url = 'http://127.0.0.1:3000';
const me = await (await fetch(url + '/api/me')).json();
assert.equal(me.demo, false);
const login = await fetch(url + '/auth/login', {redirect: 'manual'});
assert.equal(login.status, 302);
const target = new URL(login.headers.get('location'));
assert.equal(target.origin, process.env.ODAN_ISSUER);
assert.equal(target.searchParams.get('redirect_uri'), process.env.PUBLIC_URL + '/auth/callback');
assert.equal(target.searchParams.get('client_id'), process.env.ODAN_CLIENT_ID);
assert.equal(target.searchParams.get('code_challenge_method'), 'S256');
JS
docker compose up -d --no-deps --force-recreate --wait --wait-timeout 45 web
curl --max-time 6 -fsS http://127.0.0.1:18418/api/decks >/dev/null
echo "$sha" > REVISION.new
mv REVISION.new REVISION
trap - EXIT INT TERM
rm -rf "$work"
echo "Deployed $sha"
# Retain the last ten successful pre-migration snapshots and all failed attempts.
touch "$archive/success"
python3 - <<'PY'
from pathlib import Path
import shutil
for marker in sorted(Path('backups').glob('deploy-*/success'))[:-10]:
    shutil.rmtree(marker.parent)
PY
