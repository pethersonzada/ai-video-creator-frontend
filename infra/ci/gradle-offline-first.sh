#!/usr/bin/env bash
# Public CI only. Prefer a complete offline cache; never retry code errors.
set -Eeuo pipefail
test "${GITHUB_ACTIONS:-}" = true
log_dir=${AVC_BUILD_LOG_DIR:-${RUNNER_TEMP:-/tmp}/avc-build}
mkdir -p "$log_dir"
export AVC_BUILD_LOG_DIR="$log_dir"
export AVC_CI_CENTRAL_MIRROR=1
# Avoid falling into an online Gradle distribution bootstrap during an offline probe.
if [ -x "$HOME/.gradle/avc-distributions/gradle-8.9/bin/gradle" ]; then
  set +e
  bash apps/android/gradle/gradle-build.sh --offline "$@" 2>&1 | tee "$log_dir/offline.log"
  rc=${PIPESTATUS[0]}
  set -e
  if [ "$rc" = 0 ]; then echo "offline_build=PASS"; exit 0; fi
  if ! grep -Eqi 'No cached version|not available for offline mode|No cached resource|offline mode.*(not|missing)' "$log_dir/offline.log"; then exit "$rc"; fi
fi
# Mirror documented by Google Cloud. Fixed dependency coordinates, no new package versions.
bash infra/ci/gradle-retry.sh bash apps/android/gradle/gradle-build.sh "$@"
# Require a second resolution in offline mode. The first build alone is insufficient
# to mark the dependency cache reusable.
bash apps/android/gradle/gradle-build.sh --offline "$@" 2>&1 | tee "$log_dir/offline-verified.log"
echo "offline_build=PASS"
