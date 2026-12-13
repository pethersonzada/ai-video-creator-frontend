#!/usr/bin/env bash
# One-time administrative installation. No APK publication; no sudo rights for the publisher.
set +x
set -euo pipefail
umask 077
[[ $EUID == 0 && $# == 1 && -t 0 ]] || { echo 'Usage: sudo bash bootstrap.sh /home/ubuntu/avc-release'; exit 1; }
owner=ubuntu
checkout="$(realpath "$1")"
[[ "$checkout" == /home/ubuntu/avc-release ]]
revision=98a7ade9ec421983982cbdf50e5ac8c72fad2c75
root=/usr/local/lib/avc-android-release
state=/var/lib/avc-android-release
home=/var/lib/avc-android-ssh
account=avc-android-publish
source=/home/ubuntu/.avc-android-signing
docroot=/srv/avc-android-updates
lock=/srv/.avc-android-publish.lock
fingerprint=4d19237bb263147a7d252cb0d8e64e0c28dd621d1f899e29b2315726901016a2
repo=pethersonzada/ai-video-creator-frontend
for x in git gh java keytool apksigner aapt zipalign openssl python3 ssh-keygen sshd timeout; do command -v "$x" >/dev/null; done
[[ ! -e "$root" && ! -e "$state" && ! -e "$home" ]] || { echo 'Existing/partial installation: inspect before retrying.'; exit 1; }
! id "$account" >/dev/null 2>&1 || { echo 'Account exists; refusing to overwrite.'; exit 1; }
[[ -f "$docroot/experimental/manifest.json" && -d "$docroot/apk" && -f "$lock" && ! -L "$lock" ]]
for d in "$docroot" "$docroot/experimental" "$docroot/apk"; do [[ -d "$d" && ! -L "$d" ]]; done
[[ "$(sha256sum "$source/owner-cert.der" | cut -d' ' -f1)" == "$fingerprint" ]]
(cd "$source";sha256sum -c BACKUP-SHA256SUMS)
curl -fsS --max-time 10 https://137-131-243-114.sslip.io/ready | python3 -c 'import json,sys;assert json.load(sys.stdin)=={"status":"ready","release":"cinema-production-v1"}'
cd /tmp
as_owner(){ runuser -u "$owner" -- env HOME=/home/ubuntu "$@"; }
as_owner gh auth status >/dev/null 2>&1
existing="$(as_owner gh secret list --repo "$repo")"
if grep -Eq "^AVC_ANDROID_PUBLISH_(SSH_KEY|KNOWN_HOSTS)[[:space:]]" <<< "$existing"; then echo "Existing publication secrets; refuse replacement."; exit 1; fi
tmp="$(mktemp -d)"
created=0
changed=0
complete=0
backup=""
cleanup(){
    local rc=$?
    set +e
    if [[ "$complete" != 1 && "$created" == 1 ]]; then
        rm -f "$home/.ssh/authorized_keys"
        if [[ "$changed" == 1 ]]; then
            while read -r path uid gid mode; do chown "$uid:$gid" "$path"; chmod "$mode" "$path"; done < "$backup/permissions.txt"
        fi
        userdel "$account" >/dev/null 2>&1
        rm -rf -- "$root" "$state" "$home"
        echo "Installation rolled back locally; revoke any newly registered transport secrets if present. Original Android key untouched." >&2
    fi
    rm -rf -- "$tmp"
    unset pass AVC_STORE_PASSWORD
    exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
fetch(){
    local path="$1" expected="$2" dest="$3"
    as_owner git -C "$checkout" show "$revision:$path" > "$tmp/$dest"
    [[ "$(git hash-object "$tmp/$dest")" == "$expected" ]] || { echo "Blob mismatch: $path"; exit 1; }
}
fetch deploy/android/automation/publish.py fa987da5cee7808e5721daccf23a8c991e123c77 publish.py
fetch deploy/android/automation/sign-local 95638f75668d2184a750a7d861d7b63151ae2f3d sign-local
fetch deploy/android/publish-release.py d5d74e5aa3cb0cee66c537421253fdfac1d5ef22 publish-release.py
fetch web/android-source/sign-candidate.sh 9a1dedac35069c30a9d144552fac8edffb8e62a4 sign-candidate.sh
fetch web/android-source/make-update-manifest.py 6009ecb8a23b382304b69f9d8b20474e0e51b452 make-update-manifest.py
fetch web/android-source/SignManifest.java.tool b6ab6eabe89d04432b72571f46cff45d60a0ed30 SignManifest.java.tool
python3 -m py_compile "$tmp/publish.py" "$tmp/publish-release.py" "$tmp/make-update-manifest.py"
bash -n "$tmp/sign-local"
bash -n "$tmp/sign-candidate.sh"
read -rs -p 'Existing permanent Android signing password (one-time): ' pass; echo
[[ ${#pass} -ge 16 ]]
export AVC_STORE_PASSWORD="$pass"
keytool -exportcert -keystore "$source/avc-owner.p12" -storetype PKCS12 -alias avc-owner -storepass:env AVC_STORE_PASSWORD -file "$tmp/actual-cert.der" >/dev/null
[[ "$(sha256sum "$tmp/actual-cert.der" | cut -d' ' -f1)" == "$fingerprint" ]]
unset AVC_STORE_PASSWORD
# Record exact original ownership for administrative recovery.
backup="$(mktemp -d /var/backups/ai-video-creator/android-automation.XXXXXX)"
stat -c '%n %u %g %a' "$docroot/experimental" "$docroot/apk" "$lock" > "$backup/permissions.txt"
cp -p "$docroot/experimental/manifest.json" "$backup/manifest.json"
useradd --system --user-group --no-create-home --home-dir "$home" --shell /bin/bash "$account"
created=1
install -d -o root -g root -m 0755 "$root" "$home" "$home/.ssh"
install -d -o "$account" -g "$account" -m 0700 "$state"
for f in publish.py publish-release.py sign-candidate.sh make-update-manifest.py SignManifest.java.tool; do install -o root -g root -m 0644 "$tmp/$f" "$root/$f"; done
install -o root -g root -m 0755 "$tmp/sign-local" "$root/sign-local"
install -o root -g root -m 0644 "$source/owner-cert.der" "$root/owner-cert.der"
install -o "$account" -g "$account" -m 0600 "$source/avc-owner.p12" "$state/avc-owner.p12"
printf '%s\n' "$pass" > "$tmp/passphrase"
unset pass
install -o "$account" -g "$account" -m 0600 "$tmp/passphrase" "$state/passphrase"
rm -f "$tmp/passphrase"
cat > "$root/entry" <<'SH'
#!/bin/bash
set +x
set -euo pipefail
umask 077
[[ "${SSH_ORIGINAL_COMMAND:-}" == publish-android ]] || exit 126
exec /usr/bin/timeout --kill-after=15 600 /usr/bin/python3 -I /usr/local/lib/avc-android-release/publish.py
SH
chmod 0755 "$root/entry"
# Only these two public directories and the existing publication lock are writable.
changed=1
chown "$account:$account" "$docroot/experimental" "$docroot/apk"
chmod 0755 "$docroot/experimental" "$docroot/apk"
chgrp "$account" "$lock";chmod 0660 "$lock"
# The dedicated account has a root-owned home and a locked password; no sudo grant.
passwd -l "$account" >/dev/null
ssh-keygen -q -t ed25519 -N '' -C avc-android-publication -f "$tmp/transport"
printf 'restrict,command="%s/entry" %s\n' "$root" "$(cat "$tmp/transport.pub")" > "$home/.ssh/authorized_keys"
chmod 0644 "$home/.ssh/authorized_keys"
# Refuse an unexpected global SSH auth configuration. Do not modify sshd or existing ops account.
effective="$(sshd -T -C "user=$account,host=localhost,addr=127.0.0.1")"
grep -qx 'authorizedkeyscommand none' <<< "$effective"
grep -qx 'trustedusercakeys none' <<< "$effective"
grep -Eq '^authorizedkeysfile \.ssh/authorized_keys( \.ssh/authorized_keys2)?
grep -qx 'permituserenvironment no' <<< "$effective"
grep -qx 'pubkeyauthentication yes' <<< "$effective"
grep -qx 'usepam yes' <<< "$effective"
# A loopback probe must reject a different command without invoking any signer.
printf '127.0.0.1 %s\n' "$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)" > "$tmp/local-known"
set +e
ssh -F /dev/null -T -i "$tmp/transport" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$tmp/local-known" -o GlobalKnownHostsFile=/dev/null -o ConnectTimeout=5 "$account@127.0.0.1" diagnostic </dev/null
rc=$?
set -e
[[ "$rc" == 126 ]] || { echo "Restricted command probe failed ($rc); no credential registration."; exit 1; }
# Register only the dedicated transport credential, using the owner's existing authenticated CLI.
as_owner gh secret set AVC_ANDROID_PUBLISH_SSH_KEY --repo "$repo" < "$tmp/transport"
printf '137.131.243.114 %s\n' "$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)" | as_owner gh secret set AVC_ANDROID_PUBLISH_KNOWN_HOSTS --repo "$repo"
complete=1
logger -t avc-android-release 'Restricted publisher installed; no APK published'
echo "Provisioned. Recovery metadata: $backup"
echo 'No new APK published. Approve only after all authentication checks pass.'
 <<< "$effective"
grep -qx 'permituserenvironment no' <<< "$effective"
grep -qx 'pubkeyauthentication yes' <<< "$effective"
grep -qx 'usepam yes' <<< "$effective"
# A loopback probe must reject a different command without invoking any signer.
printf '127.0.0.1 %s\n' "$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)" > "$tmp/local-known"
set +e
ssh -F /dev/null -T -i "$tmp/transport" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$tmp/local-known" -o GlobalKnownHostsFile=/dev/null -o ConnectTimeout=5 "$account@127.0.0.1" diagnostic </dev/null
rc=$?
set -e
[[ "$rc" == 126 ]] || { echo "Restricted command probe failed ($rc); no credential registration."; exit 1; }
# Register only the dedicated transport credential, using the owner's existing authenticated CLI.
as_owner gh secret set AVC_ANDROID_PUBLISH_SSH_KEY --repo "$repo" < "$tmp/transport"
printf '137.131.243.114 %s\n' "$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)" | as_owner gh secret set AVC_ANDROID_PUBLISH_KNOWN_HOSTS --repo "$repo"
logger -t avc-android-release 'Restricted publisher installed; no APK published'
echo "Provisioned. Recovery metadata: $backup"
echo 'No new APK published. Approve only after all authentication checks pass.'
