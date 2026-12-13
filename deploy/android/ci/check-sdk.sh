#!/usr/bin/env bash
set -Eeuo pipefail
mkdir -p emulator-evidence
exec > >(tee emulator-evidence/sdk-check.log) 2>&1
trap 'rc=$?; printf "SDK CHECK FAILED rc=%s line=%s command=%s\n" "$rc" "$LINENO" "$BASH_COMMAND" >&2; exit "$rc"' ERR
for tool in emulator adb avdmanager sdkmanager; do
  command -v "$tool" || { printf 'SDK tool missing: %s\n' "$tool" >&2; exit 1; }
done
test -f "$ANDROID_HOME/system-images/android-35/google_apis/x86_64/system.img"
timeout 15s emulator -version
timeout 15s emulator -accel-check | tee emulator-evidence/sdk-kvm.log
grep -Fq 'KVM' emulator-evidence/sdk-kvm.log
grep -Fq 'usable' emulator-evidence/sdk-kvm.log
timeout 15s adb version
timeout 20s avdmanager list device > emulator-evidence/sdk-avd-devices.log
grep -Fq 'pixel_2' emulator-evidence/sdk-avd-devices.log
python3 - <<'PY'
import os, shutil
free=shutil.disk_usage(os.environ["RUNNER_TEMP"]).free
print("Free disk after SDK:",free//2**20,"MiB")
if free<7*2**30:raise SystemExit("Insufficient free space after SDK: need 7 GiB")
PY
echo 'SDK CHECK PASSED'
