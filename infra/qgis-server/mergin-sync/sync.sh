#!/bin/sh
# Keeps /io/data/<MERGIN_PROJECT_DIR> in step with a Mergin Maps project.
# Uses a dedicated Mergin Maps account with read-only (reader) access.
# The mergin CLI prints its own errors (and can exit 0 after a failed login),
# so a failed attempt is simply retried on the next interval.
set -eu

: "${MERGIN_PROJECT:?Set MERGIN_PROJECT to <workspace>/<project>}"
: "${MERGIN_USERNAME:?Set MERGIN_USERNAME}"
: "${MERGIN_PASSWORD:?Set MERGIN_PASSWORD}"
url="${MERGIN_URL:-https://app.merginmaps.com/}"
dir="/io/data/${MERGIN_PROJECT_DIR:-fcr-maps}"
interval="${MERGIN_SYNC_INTERVAL:-900}"

while true; do
  if [ -d "$dir/.mergin" ]; then
    (cd "$dir" && mergin --url "$url" pull) || echo "Mergin Maps pull failed; retrying in ${interval}s" >&2
  else
    mergin --url "$url" download "$MERGIN_PROJECT" "$dir" || echo "Mergin Maps download failed; retrying in ${interval}s" >&2
  fi
  sleep "$interval"
done
