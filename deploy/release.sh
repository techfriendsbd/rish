#!/usr/bin/env bash
set -euo pipefail

revision=${1:?Usage: deploy/release.sh <40-character Git revision>}
[[ $revision =~ ^[0-9a-f]{40}$ ]] || { echo "Expected a full Git revision." >&2; exit 2; }
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
state=${RISH_RELEASE_HOME:-/opt/rish}
cd "$root"

if [[ $(git rev-parse HEAD) != "$revision" ]] || [[ -n $(git status --porcelain) ]]; then
  echo "Check out the clean release revision before running this command." >&2
  exit 2
fi

export RISH_IMAGE="rish:$revision"
RISH_ROUTER_CONFIG_HASH=$(sha256sum deploy/haproxy.cfg | cut -d " " -f 1)
export RISH_ROUTER_CONFIG_HASH
if [[ $(docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$RISH_IMAGE") != "$revision" ]]; then
  echo "Load the tested release image before running this command." >&2
  exit 2
fi

exec 9>"$state/release.lock"
flock 9
compose=(docker compose --project-name rish --env-file "$state/production.env"
  -f deploy/compose.yaml -f deploy/compose.vps.yaml)
if grep -qx 'RISH_MAIL_RELAY=1' "$state/production.env"; then
  export RISH_MAIL_IMAGE="rish-mail:$revision"
  if [[ $(docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$RISH_MAIL_IMAGE") != "$revision" ]]; then
    echo "Load the tested Rish mail relay image before running this command." >&2
    exit 2
  fi
  compose+=(-f deploy/compose.mail.yaml)
fi

"${compose[@]}" up -d --wait postgres
"${compose[@]}" run --rm -T --interactive=false migrate
if ! "${compose[@]}" up -d --wait --wait-timeout 120; then
  if [[ -s $state/current-revision ]]; then
    previous=$(<"$state/current-revision")
    echo "Restoring the previous Rish image ($previous)." >&2
    # Previous images must be compatible with the database after forward migrations.
    if docker image inspect "rish-mail:$previous" >/dev/null 2>&1; then
      export RISH_MAIL_IMAGE="rish-mail:$previous"
    fi
    RISH_ORDER_HOLDS_IMAGE="$RISH_IMAGE" RISH_FULFILLMENT_NOTICES_IMAGE="$RISH_IMAGE" RISH_IMAGE="rish:$previous" "${compose[@]}" up -d --wait --wait-timeout 120
  fi
  exit 1
fi

printf '%s\n' "$revision" > "$state/current-revision.new"
mv "$state/current-revision.new" "$state/current-revision"
