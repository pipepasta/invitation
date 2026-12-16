#!/usr/bin/env bash
# Run a void command against one deploy target, with that target's lock file.
# usage: scripts/void.sh <stg|production> <void args...>
#   e.g. scripts/void.sh stg deploy --platform cloudflare
# A deploy always gets --require-email, so it stops rather than ship a Worker that cannot notify.
set -euo pipefail
target="${1:?usage: scripts/void.sh <stg|production> <void args...>}"
shift
cd "$(dirname "$0")/.."
lock="locks/${target}.json"

if [[ -f "$lock" ]]; then cp "$lock" void.lock.json; else rm -f void.lock.json; fi
trap 'if [[ -f void.lock.json ]]; then mv void.lock.json "$lock"; fi' EXIT

export RSVP_TARGET="$target"
# void deploy runs its own build; build once through npm first so the client PII check runs on the same inputs.
if [[ "${1:-}" == deploy ]]; then
  mise exec -- npm run build
  [[ " $* " == *" --require-email "* ]] || set -- "$@" --require-email
fi
mise exec -- npx void "$@"
