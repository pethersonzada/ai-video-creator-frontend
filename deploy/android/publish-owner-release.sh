#!/usr/bin/env bash
# Explicitly authorized publication only. Never copy a keystore into Caddy.
set +x
set -euo pipefail
umask 022
[[ $EUID == 0 && $# == 2 && -t 0 ]] || { echo 'Uso: sudo bash publish-owner-release.sh DIRETORIO_ANDROID CERTIFICADO_PUBLICO_DER';exit 1; }
release="$(realpath "$1")";cert="$(realpath "$2")";here="$(cd "$(dirname "$0")" && pwd)"
origin=https://137-131-243-114.sslip.io
curl -fsS --max-time 8 "$origin/ready" | python3 -c 'import sys,json;assert json.load(sys.stdin)=={"status":"ready","release":"cinema-production-v1"}'
curl -fsS --max-time 8 "$origin/api/auth/capabilities" | python3 -c 'import sys,json;assert json.load(sys.stdin)["emailRegistration"] is True'
(cd "$release";sha256sum -c SHA256SUMS)
fingerprint="$(apksigner verify --verbose --print-certs "$release/ai-video-creator.apk" | awk '/Signer #1 certificate SHA-256 digest:/{print $NF}')"
[[ "$fingerprint" == "$(sha256sum "$cert" | cut -d' ' -f1)" ]]
python3 "$here/publish-release.py" "$release" --certificate "$cert"
read -r -p 'Digite PUBLICAR-ANDROID para publicar APK e manifesto HTTPS: ' answer
[[ "$answer" == PUBLICAR-ANDROID ]] || exit 1
exec 9>/run/lock/ai-video-ops.lock
flock -n 9
config=/etc/caddy/Caddyfile
[[ -f "$config" && ! -L "$config" ]]
stamp="$(date -u +%Y%m%dT%H%M%SZ)-$$"
backup="/var/backups/ai-video-creator/caddy-$stamp"
install -d -m 0700 "$backup"
cp -p "$config" "$backup/Caddyfile"
temp="$(mktemp /etc/caddy/.avc-release.XXXXXX)"
changed=0;success=0;checkdir=""
cleanup(){
 code=$?
 set +e
 if [[ "$success" != 1 && "$changed" == 1 ]];then
  install -o root -g root -m 0644 "$backup/Caddyfile" "$config"
  systemctl reload caddy || echo 'Rollback Caddy requer intervenção local.'
 fi
 rm -f "$temp"
 if [[ -n "$checkdir" ]];then rm -rf "$checkdir";fi
 exit "$code"
}
trap cleanup EXIT
python3 - "$config" "$here/Caddyfile.fragment" "$temp" <<'PY'
import pathlib,re,sys
source,fragment,out=map(pathlib.Path,sys.argv[1:])
s=source.read_text()
begin='# AVC_ANDROID_DISTRIBUTION_V1'
end='# END_AVC_ANDROID_DISTRIBUTION_V1'
if begin in s:
 assert s.count(begin)==s.count(end)==1,'Existing markers ambiguous'
 out.write_text(s)
else:
 assert '137-131-243-114.sslip.io {' in s and '@android_manifest' not in s and '@android_apk' not in s,'Unexpected Caddyfile; review manually'
 pattern=r'(?m)^([ \t]+)handle \{\n[ \t]+respond 404\n[ \t]+\}'
 matches=list(re.finditer(pattern,s));assert len(matches)==1,'Unexpected fallback; review manually'
 indent=matches[0][1]
 block='\n'.join(indent+line if line else '' for line in [begin,*fragment.read_text().splitlines(),end,''])
 out.write_text(s[:matches[0].start()]+block+'\n'+s[matches[0].start():])
PY
caddy validate --config "$temp" --adapter caddyfile
# Publish immutable APK and signed manifest; no other directory contents exposed.
python3 "$here/publish-release.py" "$release" --certificate "$cert" --publish
if ! cmp -s "$temp" "$config";then
 changed=1
 chmod --reference="$config" "$temp";chown --reference="$config" "$temp"
 mv -T "$temp" "$config"
 systemctl reload caddy
fi
channel="$(python3 -c 'import base64,json,sys;print(json.loads(base64.b64decode(json.load(open(sys.argv[1]))["payload"]))["channel"])' "$release/manifest.json")"
apk_url="$(python3 -c 'import base64,json,sys;print(json.loads(base64.b64decode(json.load(open(sys.argv[1]))["payload"]))["url"])' "$release/manifest.json")"
# Use authenticated manifest for values (verified before publication); no arbitrary URLs.
[[ "$channel" == experimental || "$channel" == stable ]]
[[ "$apk_url" =~ ^https://137-131-243-114\.sslip\.io/android-updates/apk/[0-9a-f]{64}\.apk$ ]]
checkdir="$(mktemp -d)"
curl -fsS --max-time 12 "$origin/android-updates/$channel/manifest.json" -o "$checkdir/manifest"
cmp -s "$checkdir/manifest" "$release/manifest.json"
code="$(curl -sS --max-time 12 -H 'Range: bytes=0-15' -o "$checkdir/range" -w '%{http_code}' "$apk_url")"
[[ "$code" == 206 ]]
head -c 16 "$release/ai-video-creator.apk" | cmp -s - "$checkdir/range"
rm -rf "$checkdir"
success=1
echo "Publicado: $apk_url"
echo "Manifesto: $origin/android-updates/$channel/manifest.json"
echo 'HTTPS, manifesto e HTTP Range conferidos. Instalação e atualização física ainda precisam ser testadas.'
