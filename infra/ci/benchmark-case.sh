#!/usr/bin/env bash
set -Eeuo pipefail
board=${1:?verified board}
profile=${2:?profile}
out=${3:?output directory}
mkdir -p "$out"
lscpu > "$out/host-cpu.txt"
free -m > "$out/host-memory.txt"
set +e
/usr/bin/time -v -o "$out/resources.txt" "$RUNNER_TEMP/avc-api-env/bin/python" infra/ci/benchmark-render.py "$board" "$profile" "$out" 2>&1 | tee "$out/stages.log"
status=${PIPESTATUS[0]}
set -e
printf '%s\n' "$status" > "$out/exit-status.txt"
if [ "$status" = 0 ]; then
  ffprobe -v error -show_streams -show_format -of json "$out/candidate.mp4" > "$out/ffprobe.json"
  ffmpeg -v error -i "$out/candidate.mp4" -vf 'fps=1/3,scale=180:-1,tile=4x4' -frames:v 1 -y "$out/contact-sheet.png"
fi
exit "$status"
