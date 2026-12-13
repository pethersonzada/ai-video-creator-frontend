#!/usr/bin/env bash
# Prepare a candidate, never publish or modify services. Execute from a reviewed checkout.
set +x
set -euo pipefail
umask 077
[[ -t 0 ]] || { echo 'Execute pelo Termius em um terminal interativo.';exit 1; }
front_run="${1:?ID do workflow Android aprovado}"
back_run="${2:?ID do workflow backend aprovado}"
[[ "$front_run" =~ ^[0-9]+$ && "$back_run" =~ ^[0-9]+$ ]]
root="$(cd "$(dirname "$0")/../.." && pwd)"
for cmd in gh git java keytool gpg openssl python3 curl unzip sha256sum df; do
 command -v "$cmd" >/dev/null || { echo "Pré-requisito ausente: $cmd. Consulte ANDROID-PUBLICACAO.md.";exit 1; }
done
python3 -c 'import sys;assert sys.version_info>=(3,11),"Python 3.11+ necessário"'
java -version
java_major="$(java -XshowSettings:properties -version 2>&1 | awk -F' = ' '/java.specification.version =/{print $2;exit}')"
[[ "$java_major" =~ ^[0-9]+$ && "$java_major" -ge 21 ]] || { echo 'JDK 21 ou superior necessário.';exit 1; }
export GPG_TTY="$(tty)"
gh auth status >/dev/null
available="$(df -Pk "$HOME" | awk 'NR==2{print $4}')"
[[ "$available" -ge 1572864 ]] || { echo 'Reserve pelo menos 1,5 GiB de espaço livre no HOME.';exit 1; }
echo "Espaço livre no HOME: $((available/1024)) MiB. Nenhum servidor adicional será iniciado."
sdk="${ANDROID_HOME:-$HOME/.avc-android-sdk}"
if [[ ! -x "$sdk/build-tools/35.0.0/apksigner" || ! -x "$sdk/build-tools/35.0.0/aapt" || ! -x "$sdk/build-tools/35.0.0/zipalign" ]];then
 [[ "$(uname -m)" == x86_64 ]] || { echo 'Build-tools Linux oficiais requerem x86_64 neste procedimento. Assine em máquina confiável compatível.';exit 1; }
 read -r -p 'Instalar somente ferramentas Android oficiais no HOME (sem emulador, sem sudo)? [s/N] ' reply
 [[ "$reply" == s || "$reply" == S ]] || exit 1
 tmp="$(mktemp -d "$HOME/.avc-sdk.XXXXXX")";trap 'rm -rf "$tmp"' EXIT
 curl -fLsS --retry 2 --max-time 180 https://dl.google.com/android/repository/commandlinetools-linux-15859902_latest.zip -o "$tmp/tools.zip"
 printf '%s  %s\n' 4e4c464f145a7512b57d088ac6c278c03c9eea610886b35a5e0804e74eedf583 "$tmp/tools.zip"|sha256sum -c
 unzip -q "$tmp/tools.zip" -d "$tmp"
 mkdir -p "$sdk/cmdline-tools"
 [[ ! -e "$sdk/cmdline-tools/avc-pinned" ]] || { echo 'SDK parcial existente; revise antes de substituir.';exit 1; }
 mv "$tmp/cmdline-tools" "$sdk/cmdline-tools/avc-pinned"
 "$sdk/cmdline-tools/avc-pinned/bin/sdkmanager" --sdk_root="$sdk" --licenses
 "$sdk/cmdline-tools/avc-pinned/bin/sdkmanager" --sdk_root="$sdk" --install "build-tools;35.0.0"
 rm -rf "$tmp";trap - EXIT
fi
export ANDROID_HOME="$sdk"
for tool in apksigner aapt zipalign;do test -x "$ANDROID_HOME/build-tools/35.0.0/$tool";done
# Verify exact run branch and successful build jobs; Android emulator may be pending/failed.
python3 - "$front_run" "$back_run" <<'PY'
import json,subprocess,sys
for repo,id,branch,job in [('pethersonzada/ai-video-creator-frontend',sys.argv[1],'feat/cinema-engine-v2','apk'),('pethersonzada/ai-video-creator-backend',sys.argv[2],'feat/cinema-voice-v2','candidate')]:
 data=json.loads(subprocess.check_output(['gh','run','view',id,'--repo',repo,'--json','headBranch,headSha,jobs']))
 assert data['headBranch']==branch and any(x['name']==job and x['conclusion']=='success' for x in data['jobs']),f'Build não aprovado: {repo}'
 print(repo,data['headSha'])
PY
release="$HOME/.avc-candidates/android-$front_run-backend-$back_run"
[[ ! -e "$release" ]] || { echo "Diretório já existe: $release. Preserve a versão anterior e revise manualmente.";exit 1; }
mkdir -p "$release/backend"
gh run download "$back_run" --repo pethersonzada/ai-video-creator-backend --name integrated-backend-candidate --dir "$release/backend"
(cd "$release/backend";sha256sum -c SHA256SUMS)
# No database dump, migrations or service changes before owner approval.
bash "$root/deploy/android/provision-owner-key.sh" --offline
bash "$root/deploy/android/sign-offline-candidate.sh" "$front_run" "$release/android" experimental 'Redesign de autenticação e atualização Android'
python3 "$root/deploy/android/app-links.py" "$HOME/.avc-android-signing/owner-cert.der" --prepare
cp "$root/web/public/.well-known/assetlinks.json" "$release/assetlinks.json"
cp "$root/deploy/android/Caddyfile.fragment" "$release/Caddyfile.fragment"
printf '%s\n' "Preparado: $release" 'Nenhum serviço, banco, domínio ou deployment foi alterado.' 'Guarde o backup GPG da chave fora da VM. Autorize a janela de publicação separadamente.'
