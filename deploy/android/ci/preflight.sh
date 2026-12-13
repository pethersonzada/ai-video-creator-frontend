#!/usr/bin/env bash
# All host dependencies must be present before downloading the Android SDK.
set -Eeuo pipefail
mkdir -p emulator-evidence
exec > >(tee emulator-evidence/preflight.log) 2>&1
trap 'rc=$?; printf "PRECHECK FAILED rc=%s line=%s command=%s\n" "$rc" "$LINENO" "$BASH_COMMAND" >&2; exit "$rc"' ERR
required=(bash sudo apt-get python3 curl unzip sha256sum git timeout ldd df free lscpu uname id tee grep awk sed mkdir chmod chgrp head env yes mv gh zip find sort openssl du)
for tool in "${required[@]}"; do
  command -v "$tool" >/dev/null || { printf 'Missing base runner dependency: %s\n' "$tool" >&2; exit 1; }
done
test "$(uname -m)" = x86_64
test -c /dev/kvm
sudo chgrp "$(id -gn)" /dev/kvm
sudo chmod 660 /dev/kvm
[[ -r /dev/kvm && -w /dev/kvm ]]
packages=()
if ! command -v ffprobe >/dev/null || ! command -v ffmpeg >/dev/null; then packages+=(ffmpeg); fi
if [[ -n "${JAVA_HOME_21_X64:-}" && -x "$JAVA_HOME_21_X64/bin/java" ]]; then
  java="$JAVA_HOME_21_X64/bin/java"
else
  packages+=(openjdk-21-jdk-headless)
  java=/usr/lib/jvm/java-21-openjdk-amd64/bin/java
fi
if (( ${#packages[@]} )); then
  printf 'Installing missing dependencies: %s\n' "${packages[*]}"
  sudo timeout --kill-after=10s 90s apt-get -o Acquire::Retries=1 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 update -qq
  sudo timeout --kill-after=10s 120s env DEBIAN_FRONTEND=noninteractive apt-get -y --no-install-recommends -o Acquire::Retries=1 -o DPkg::Lock::Timeout=15 install "${packages[@]}"
fi
for tool in ffprobe ffmpeg; do
  command -v "$tool" || { printf 'Missing dependency after installation: %s\n' "$tool" >&2; exit 1; }
  timeout 10s "$tool" -version > "emulator-evidence/host-$tool.log"
  head -n 1 "emulator-evidence/host-$tool.log"
done
timeout 10s "$java" -version
test -x "$(dirname "$java")/javac"
test -x "$(dirname "$java")/keytool"
timeout 10s ffmpeg -hide_banner -decoders > emulator-evidence/host-decoders.log 2>&1
grep -Eq '[[:space:]]h264[[:space:]]' emulator-evidence/host-decoders.log
grep -Eq '[[:space:]]aac[[:space:]]' emulator-evidence/host-decoders.log
# Reclaim unused preinstalled toolchains only on the disposable GitHub-hosted Linux VM.
# Keep Java, Android, Python, Node, and all system dependencies untouched.
if [[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]; then
  for unused in /usr/share/dotnet /usr/local/lib/android/sdk/ndk; do
    if [[ -d "$unused" && ! -L "$unused" ]]; then
      du -sh "$unused" || true
      sudo rm -rf -- "$unused"
    fi
  done
  sudo apt-get clean
fi
df -h | tee emulator-evidence/host-disk.log
free -m | tee emulator-evidence/host-memory.log
lscpu | tee emulator-evidence/host-cpu.log
uname -a | tee emulator-evidence/host-kernel.log
python3 - <<'PY'
import os, pathlib, re, shutil
root=pathlib.Path(os.environ["RUNNER_TEMP"])
disk=shutil.disk_usage(root).free
ram=int(re.search(r"MemAvailable:\s+(\d+)",pathlib.Path("/proc/meminfo").read_text())[1])*1024
print(f"Host preflight: disk={disk//2**20} MiB, memory={ram//2**20} MiB")
# SDK download plus extracted images and 7 GiB runtime reserve; runtime checked again by supervisor.
if disk<12*2**30:raise SystemExit("Insufficient disk before SDK download: need 12 GiB")
if ram<4*2**30:raise SystemExit("Insufficient memory: need 4 GiB")
PY
echo 'HOST PREFLIGHT PASSED'
