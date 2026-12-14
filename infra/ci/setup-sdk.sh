#!/usr/bin/env bash
set -euo pipefail
# Official, verified Android command line tools. No third-party SDK installer.
root="$RUNNER_TEMP/android-sdk"
mkdir -p "$root/cmdline-tools"
zip="$RUNNER_TEMP/android-tools.zip"
curl -fLsS --retry 2 --max-time 180 https://dl.google.com/android/repository/commandlinetools-linux-15859902_latest.zip -o "$zip"
printf '%s  %s\n' 4e4c464f145a7512b57d088ac6c278c03c9eea610886b35a5e0804e74eedf583 "$zip" | sha256sum -c
unzip -q "$zip" -d "$root/cmdline-tools"
mv "$root/cmdline-tools/cmdline-tools" "$root/cmdline-tools/latest"
export ANDROID_HOME="$root" ANDROID_SDK_ROOT="$root"
if [ -n "${JAVA_HOME_21_X64:-}" ]; then export JAVA_HOME="$JAVA_HOME_21_X64"; else sudo apt-get update -qq; sudo apt-get install -y --no-install-recommends openjdk-21-jdk-headless; export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64; fi
export PATH="$JAVA_HOME/bin:$root/cmdline-tools/latest/bin:$root/platform-tools:$root/emulator:$PATH"
sdkmanager --licenses < <(yes) >/dev/null
sdkmanager --install "$@"
printf 'ANDROID_HOME=%s\nANDROID_SDK_ROOT=%s\nJAVA_HOME=%s\n' "$root" "$root" "$JAVA_HOME" >> "$GITHUB_ENV"
printf '%s\n' "$JAVA_HOME/bin" "$root/cmdline-tools/latest/bin" "$root/platform-tools" "$root/emulator" >> "$GITHUB_PATH"
