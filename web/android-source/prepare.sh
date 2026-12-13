#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Generate the standard Android project from exact Capacitor packages, then apply tracked native source.
npm install --no-audit --no-fund --save-exact @capacitor/core@7.4.3 @capacitor/android@7.4.3 @capacitor/cli@7.4.3 @capacitor/app@7.1.2
npm run build
test -f dist/studio.html
npx --no-install cap add android
cp android-source/*.java android/app/src/main/java/com/petherson/avc/
python3 android-source/configure.py
npx --no-install cap sync android
