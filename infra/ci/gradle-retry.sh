#!/usr/bin/env bash
# Retry only explicitly transient dependency transport failures. No refresh or repository changes.
set -Eeuo pipefail
log_dir=${AVC_BUILD_LOG_DIR:-${RUNNER_TEMP:-/tmp}/avc-build}
mkdir -p "$log_dir"
for attempt in 1 2 3; do
  log="$log_dir/attempt-$attempt.log"
  set +e
  "$@" 2>&1 | tee "$log"
  rc=${PIPESTATUS[0]}
  set -e
  if [ "$rc" = 0 ]; then exit 0; fi
  if ! grep -Eq 'Received status code (429|502|503|504) from server|HTTP (429|502|503|504).*Too Many Requests' "$log"; then
    echo "Non-transient build failure; no retry" >&2
    exit "$rc"
  fi
  if [ "$attempt" = 3 ]; then echo "Dependency transport failure after bounded retries" >&2; exit "$rc"; fi
  delay=30; if [ "$attempt" = 2 ]; then delay=90; fi
  echo "Transient dependency transport failure; attempt $attempt/3, backoff ${delay}s" >&2
  sleep "$delay"
done
