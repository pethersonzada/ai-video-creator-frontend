#!/usr/bin/env bash
# Only disposable CI emulator. Preserve all segments until instrumentation ends.
set -Eeuo pipefail
out=${1:?output directory}
stop=${2:?stop marker}
mkdir -p "$out"
i=0
while [ ! -e "$stop" ]; do
  i=$((i+1))
  name=$(printf 'segment-%03d.mp4' "$i")
  remote="/sdcard/avc-$name"
  adb shell rm -f "$remote"
  adb shell screenrecord --size 540x960 --bit-rate 1800000 --time-limit 120 "$remote" &
  recorder=$!
  while kill -0 "$recorder" 2>/dev/null && [ ! -e "$stop" ]; do sleep 1; done
  if [ -e "$stop" ]; then timeout 10 adb shell pkill -2 screenrecord || true; fi
  wait "$recorder" || true
  timeout 20 adb pull "$remote" "$out/$name" || true
  if [ -s "$out/$name" ] && ffprobe -v error -show_entries format=duration -of csv=p=0 "$out/$name" > "$out/$name.duration"; then
    adb shell rm -f "$remote"
  else
    rm -f "$out/$name" "$out/$name.duration"
    echo "Invalid recording segment $i" >&2
  fi
done
