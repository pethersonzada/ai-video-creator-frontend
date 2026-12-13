#!/usr/bin/env bash
# Run on owner-authorized host. Default is verification only, no Caddy/systemd change.
set -euo pipefail
umask 077
run_id="${1:?GitHub Actions signed release run ID}"
[[ "$run_id" =~ ^[0-9]+$ ]]
mode="${2:-}"
[[ -z "$mode" || "$mode" == --publish ]]
cert="$HOME/.avc-android-signing/owner-cert.der"
test -s "$cert"
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
repo=pethersonzada/ai-video-creator-frontend
gh run download "$run_id" --repo "$repo" --name android-owner-signed-candidate --dir "$dir"
(cd "$dir";sha256sum -c SHA256SUMS)
args=("$dir" --certificate "$cert")
if [[ "$mode" == --publish ]];then args+=(--publish);fi
python3 "$(dirname "$0")/publish-release.py" "${args[@]}"
