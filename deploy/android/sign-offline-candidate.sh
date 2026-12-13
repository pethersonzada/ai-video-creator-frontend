#!/usr/bin/env bash
# Sign on the owner's host; never upload private key to CI.
set +x
set -euo pipefail
umask 077
run_id="${1:?Android candidate run ID}"
out="${2:?new output directory}"
channel="${3:-experimental}"
changelog="${4:?release changelog}"
[[ "$run_id" =~ ^[0-9]+$ && "$channel" =~ ^(experimental|stable)$ ]]
[[ ! -e "$out" ]] || { echo 'Use um diretório de saída novo.';exit 1; }
key="$HOME/.avc-android-signing/avc-owner.p12"
cert="$HOME/.avc-android-signing/owner-cert.der"
test -s "$key";test -s "$cert"
tools="${AVC_BUILD_TOOLS:-${ANDROID_HOME:-}/build-tools/35.0.0}"
test -x "$tools/apksigner"
repo=pethersonzada/ai-video-creator-frontend
root="$(cd "$(dirname "$0")/../.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp";unset AVC_STORE_PASSWORD' EXIT
gh run download "$run_id" --repo "$repo" --name android-private-candidate --dir "$tmp"
(cd "$tmp";sha256sum -c SHA256SUMS)
if [[ -z "${AVC_STORE_PASSWORD:-}" ]];then read -rs -p 'Senha da chave Android: ' AVC_STORE_PASSWORD;echo;fi
export AVC_STORE_PASSWORD
bash "$root/web/android-source/sign-candidate.sh" "$tmp/ai-video-creator-unsigned.apk" "$key" "$out"
python3 "$root/web/android-source/make-update-manifest.py" "$out/ai-video-creator.apk" "$key" "$out" --channel "$channel" --changelog "$changelog"
unset AVC_STORE_PASSWORD
(cd "$out";sha256sum manifest.json manifest-readable.json >> SHA256SUMS)
cp "$tmp/revision.txt" "$out/revision.txt"
python3 "$root/deploy/android/publish-release.py" "$out" --certificate "$cert"
echo 'Assinado e verificado. Nenhum arquivo publicado; use --publish somente depois de autorização.'
