#!/usr/bin/env bash
# Owner-operated; no service changes. Do not run with bash -x.
set +x
set -euo pipefail
umask 077
[[ -t 0 ]] || { echo 'Execute em terminal interativo confiável.';exit 1; }
for cmd in java keytool gpg openssl sha256sum;do command -v "$cmd" >/dev/null||{ echo "Instale $cmd antes.";exit 1; };done
export GPG_TTY="$(tty)"
dir="$HOME/.avc-android-signing"
mkdir -m 700 -p "$dir";chmod 700 "$dir"
key="$dir/avc-owner.p12"
if [[ -z "${AVC_STORE_PASSWORD:-}" ]];then read -rs -p 'Senha forte da chave Android: ' AVC_STORE_PASSWORD;echo;fi
[[ "${#AVC_STORE_PASSWORD}" -ge 16 ]] || { echo 'Use pelo menos 16 caracteres.';exit 1; }
export AVC_STORE_PASSWORD
trap 'unset AVC_STORE_PASSWORD confirm' EXIT
if [[ ! -e "$key" ]];then
 read -rs -p 'Confirme a senha: ' confirm;echo
 [[ "$confirm" == "$AVC_STORE_PASSWORD" ]]||{ echo 'Senhas diferentes.';exit 1; }
 unset confirm
 keytool -genkeypair -keystore "$key" -storetype PKCS12 -alias avc-owner -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=AI Video Creator Owner' -storepass:env AVC_STORE_PASSWORD -keypass:env AVC_STORE_PASSWORD
else
 echo 'Chave existente preservada.'
fi
chmod 600 "$key"
keytool -exportcert -keystore "$key" -alias avc-owner -storepass:env AVC_STORE_PASSWORD -file "$dir/owner-cert.der"
if [[ ! -e "$dir/avc-owner.p12.gpg" ]];then
 echo 'Escolha uma senha de backup independente e guarde-a fora desta VM.'
 gpg --symmetric --cipher-algo AES256 -o "$dir/avc-owner.p12.gpg" "$key"
fi
# Verify restore before relying on backup. Never print the key.
tmp="$(mktemp -d)";trap 'rm -rf "$tmp";unset AVC_STORE_PASSWORD confirm' EXIT
gpg --decrypt --output "$tmp/restore.p12" "$dir/avc-owner.p12.gpg"
cmp -s "$key" "$tmp/restore.p12"||{ echo 'Backup não corresponde à chave.';exit 1; }
(cd "$dir"; sha256sum avc-owner.p12.gpg owner-cert.der > BACKUP-SHA256SUMS)
echo "Cópia criptografada validada em $dir; transfira .gpg e BACKUP-SHA256SUMS para armazenamento privado fora da VM."
echo 'Certificado público:'
openssl x509 -inform DER -in "$dir/owner-cert.der" -noout -fingerprint -sha256
if [[ "${1:-}" == --offline ]];then exit 0;fi
read -r -p 'Enviar chave aos secrets do ambiente protegido android-signing já configurado? [s/N] ' answer
if [[ "$answer" == s || "$answer" == S ]];then
 command -v gh >/dev/null || { echo 'GitHub CLI não instalado. Chave e backup preservados.';exit 1; }
 gh auth status >/dev/null
 # Require environment protection configured by owner first. Never print secret material.
 repo=pethersonzada/ai-video-creator-frontend
 gh api "repos/$repo/environments/android-signing" --silent
 base64 -w0 "$key" | gh secret set AVC_KEYSTORE_B64 --repo "$repo" --env android-signing
 printf '%s' "$AVC_STORE_PASSWORD" | gh secret set AVC_STORE_PASSWORD --repo "$repo" --env android-signing
 echo 'Secrets enviados ao ambiente. Nenhum valor exibido.'
fi
