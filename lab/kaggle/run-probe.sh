#!/usr/bin/env bash
set -euo pipefail
test -n "$KAGGLE_API_TOKEN" || { echo "Kaggle secret unavailable"; exit 1; }
mkdir -p "$KAGGLE_CONFIG_DIR" "$RUNNER_TEMP/kaggle-probe" kaggle-probe-output
chmod 700 "$KAGGLE_CONFIG_DIR"
owner="$(kaggle config view | python3 -c 'import re,sys; s=sys.stdin.read(); m=re.search(r"(?im)^\s*(?:-\s*)?username\s*:\s*([a-z0-9_-]+)\s*$",s); assert m, "Could not resolve Kaggle account slug"; print(m.group(1))')"
printf '%s\n' authenticated > kaggle-probe-output/auth-status.txt
mode="$(python3 -c 'import json; r=json.load(open("lab/kaggle/request.json")); assert r["mode"] in ("submit","collect"); print(r["mode"])')"
if [[ "$mode" == collect ]]; then
  previous="$(python3 -c 'import json; r=json.load(open("lab/kaggle/request.json")); i=r["submission_run_id"]; assert type(i) is int and i>0; print(i)')"
  ref="$owner/avc-private-gpu-probe-$previous"
  attempts=1
else
  test "$GITHUB_RUN_ATTEMPT" = 1 || { echo "Refusing duplicate submission; use collect."; exit 1; }
  slug="avc-private-gpu-probe-$GITHUB_RUN_ID"
  export PROBE_OWNER="$owner" PROBE_SLUG="$slug"
  cp lab/kaggle/probe.py "$RUNNER_TEMP/kaggle-probe/probe.py"
  python3 - <<'PY'
import json, os
from pathlib import Path
owner, slug = os.environ["PROBE_OWNER"], os.environ["PROBE_SLUG"]
metadata = {"id": owner + "/" + slug, "title": slug.replace("-", " "), "code_file": "probe.py", "language": "python", "kernel_type": "script", "is_private": "true", "enable_gpu": "true", "enable_internet": "false", "dataset_sources": [], "competition_sources": [], "kernel_sources": [], "model_sources": []}
(Path(os.environ["RUNNER_TEMP"]) / "kaggle-probe" / "kernel-metadata.json").write_text(json.dumps(metadata))
PY
  ref="$owner/$slug"
  date -u +%FT%TZ > kaggle-probe-output/submitted-at.txt
  kaggle kernels push -p "$RUNNER_TEMP/kaggle-probe" --accelerator NvidiaTeslaT4 --timeout 600
  attempts=26
fi
printf '%s\n' "$ref" > kaggle-probe-output/notebook-ref.txt
for attempt in $(seq 1 "$attempts"); do
  status="$(kaggle kernels status "$ref")"
  printf '%s\n' "$status" | tee -a kaggle-probe-output/status.txt
  case "${status,,}" in
    *complete*) kaggle kernels output "$ref" -p kaggle-probe-output --file-pattern '^gpu-probe\.json$'; break ;;
    *error*|*failed*|*cancel*) echo "Kaggle execution failed"; exit 1 ;;
  esac
  if [[ "$attempt" != "$attempts" ]]; then sleep 20; fi
done
date -u +%FT%TZ > kaggle-probe-output/poll-ended-at.txt
test -s kaggle-probe-output/gpu-probe.json || { echo "No verified GPU result; no duplicate submission."; exit 1; }
python3 - <<'PY'
import json
d=json.load(open("kaggle-probe-output/gpu-probe.json"))
assert d["gpu_count"] >= 1 and d["checksum_finite"] and d["elapsed_seconds"] > 0
print(json.dumps(d, indent=2))
PY
