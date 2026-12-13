#!/usr/bin/env bash
# Prepare a candidate, never publish or modify services. Execute from a reviewed checkout.
set +x
set -euo pipefail
umask 077
[[ -t 0 ]] || { echo 'Execute pelo Termius em um terminal interativo.';exit 1; }
front_run="${1:-49143142919}"
back_run="${2:-49142097689}"
[[ "$back_run" == 49142097689 ]] || { echo "O ativador local está fixado no backend 40ad51a; revise uma nova versão antes de mudar o ID.";exit 1; }
[[ "$front_run" =~ ^[0-9]+$ && "$back_run" =~ ^[0-9]+$ ]]
root="$(cd "$(dirname "$0")/../.." && pwd)"
for cmd in gh git java javac keytool gpg openssl python3 sha256sum df apksigner aapt zipalign; do
 command -v "$cmd" >/dev/null || { echo "Pré-requisito ausente: $cmd. Consulte ANDROID-PUBLICACAO.md.";exit 1; }
done
python3 -c 'import sys;assert sys.version_info>=(3,10),"Python 3.10+ necessário"'
java_major="$(java -XshowSettings:properties -version 2>&1 | awk -F' = ' '/java.specification.version =/{print $2;exit}')"
[[ "$java_major" =~ ^[0-9]+$ && "$java_major" -ge 17 ]] || { echo 'JDK 17+ necessário.';exit 1; }
export GPG_TTY="$(tty)"
gh auth status >/dev/null
available="$(df -Pk "$HOME" | awk 'NR==2{print $4}')"
[[ "$available" -ge 524288 ]] || { echo 'Reserve pelo menos 512 MiB livres no HOME depois de instalar ferramentas.';exit 1; }
echo "Espaço livre: $((available/1024)) MiB. Sem Gradle, SDK completo ou emulador."
export AVC_BUILD_TOOLS=/usr/bin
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
trap 'echo "Preparação incompleta em $release; não publique. Preserve a chave e revise antes de tentar novamente."' ERR
gh run download "$back_run" --repo pethersonzada/ai-video-creator-backend --name integrated-backend-candidate --dir "$release/backend"
(cd "$release/backend";sha256sum -c SHA256SUMS)
[[ "$(cat "$release/backend/revision.txt")" == 40ad51aecee7ff38e49bc6485f4bcc185ecce427 ]]
printf "%s  %s\n" 7fa5ae36cb6f26953a85ee8ec0fcaf1cbe849d49223446a8265606f136071549 "$release/backend/backend-candidate.tar" | sha256sum -c
mkdir -p "$release/maintenance"
backend_ref=e0729f0b3a50cfe4de5e1bcd1ba5d7e6a444da0a
for file in candidate-preflight.sh activate-candidate.sh CANDIDATE-RUNBOOK.md;do
 gh api -H "Accept: application/vnd.github.raw+json" "repos/pethersonzada/ai-video-creator-backend/contents/deploy/$file?ref=$backend_ref" > "$release/maintenance/$file"
done
[[ "$(git hash-object "$release/maintenance/candidate-preflight.sh")" == c4e3b94bf85ed903b105f82f24a6ed8373d6c61a ]]
[[ "$(git hash-object "$release/maintenance/activate-candidate.sh")" == f8323fd4f57b18343520855a0d8611d2deb0654a ]]
[[ "$(git hash-object "$release/maintenance/CANDIDATE-RUNBOOK.md")" == a396da91cac2c78e0e8174711232cde4f788233a ]]
for file in "$release/maintenance/"*.sh;do bash -n "$file";done
# No database dump, migrations or service changes before owner approval.
read -rs -p "Senha forte da chave Android (16+ caracteres): " AVC_STORE_PASSWORD;echo
export AVC_STORE_PASSWORD
trap 'unset AVC_STORE_PASSWORD' EXIT
bash "$root/deploy/android/provision-owner-key.sh" --offline
bash "$root/deploy/android/sign-offline-candidate.sh" "$front_run" "$release/android" experimental 'Redesign de autenticação e atualização Android'
unset AVC_STORE_PASSWORD
cp "$release/android/assetlinks.json" "$release/assetlinks.json"
cp "$root/deploy/android/Caddyfile.fragment" "$release/Caddyfile.fragment"
printf '%s\n' "Preparado: $release" 'Nenhum serviço, banco, domínio ou deployment foi alterado.' 'Guarde o backup GPG da chave fora da VM. Autorize a janela de publicação separadamente.'
