#!/usr/bin/env bash
set -euo pipefail
umask 077
# Use only a dedicated owner-controlled PKCS12 keystore. Never put it in this repository.
unsigned="$(realpath "${1:?unsigned APK}")"
keystore="$(realpath "${2:?owner PKCS12 file}")"
out="${3:?output directory}"
tools="${AVC_BUILD_TOOLS:-${ANDROID_HOME:-}/build-tools/35.0.0}"
[[ -x "$tools/apksigner" && -x "$tools/zipalign" ]] || { echo "Ferramentas de assinatura ausentes."; exit 1; }
mkdir -p "$out"
tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT
"$tools/zipalign" -p -f 4 "$unsigned" "$tmp/aligned.apk"
args=(--ks "$keystore" --ks-key-alias avc-owner --out "$out/ai-video-creator.apk")
# In local mode apksigner prompts for the password. CI may set the protected env variables.
if [[ -n "${AVC_STORE_PASSWORD:-}" ]];then args+=(--ks-pass env:AVC_STORE_PASSWORD --key-pass env:AVC_STORE_PASSWORD);fi
"$tools/apksigner" sign "${args[@]}" "$tmp/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$out/ai-video-creator.apk" > "$out/signing.txt"
"$tools/zipalign" -c -p 4 "$out/ai-video-creator.apk"
python3 - "$out" <<'PY'
import pathlib,sys,json,re
p=pathlib.Path(sys.argv[1])
m=re.search(r'Signer #1 certificate SHA-256 digest: ([0-9a-fA-F]{64})', (p/'signing.txt').read_text())
if not m:raise SystemExit('Cannot verify signer')
fp=':'.join(re.findall('..',m.group(1).upper()))
(p/'assetlinks.json').write_text(json.dumps([{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"com.petherson.avc","sha256_cert_fingerprints":[fp]}}],indent=2)+'\n')
PY
(cd "$out"; sha256sum ai-video-creator.apk assetlinks.json > SHA256SUMS)
