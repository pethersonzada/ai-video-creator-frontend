#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=8.9
digest=d725d707bfabd4dfdc958c624003b3c80accc03f7037b5122c4b1d0ef15cecab
cache="$HOME/.gradle/avc-distributions"
mkdir -p "$cache"
if [ ! -x "$cache/gradle-$version/bin/gradle" ]; then
  work="$(mktemp -d "$cache/.bootstrap.XXXXXX")"
  trap 'rm -rf "$work"' EXIT
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --retry 3 --retry-delay 15 --max-time 180 "https://services.gradle.org/distributions/gradle-$version-bin.zip" -o "$work/gradle.zip"
  printf '%s  %s\n' "$digest" "$work/gradle.zip" | sha256sum -c -
  unzip -q "$work/gradle.zip" -d "$work"
  mv "$work/gradle-$version" "$cache/"
fi
exec "$cache/gradle-$version/bin/gradle" --no-daemon "$@"
