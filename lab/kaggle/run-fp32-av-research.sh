#!/usr/bin/env bash
# Exactly one private personal noncommercial ML research submission. Never a production dispatcher.
set +x
set -Eeuo pipefail
test "${GITHUB_RUN_ATTEMPT}" = 1 || { echo 'No duplicate submission'; exit 1; }
test -n "${KAGGLE_API_TOKEN:-}" || { echo 'Kaggle secret unavailable';exit 1; }
umask 077
mkdir -p "$KAGGLE_CONFIG_DIR" "$RUNNER_TEMP/kaggle-research" kaggle-research-output
owner="$(kaggle config view | python3 -c 'import re,sys; m=re.search(r"(?im)^\s*(?:-\s*)?username\s*:\s*([a-z0-9_-]+)\s*$",sys.stdin.read());assert m;print(m.group(1))')"
export RESEARCH_OWNER="$owner"
export RESEARCH_SLUG="avc-private-fp32-alignment-$GITHUB_RUN_ID"
export RESEARCH_DIR="$RUNNER_TEMP/kaggle-research"
python3 - <<'PY'
import os,json,hashlib,base64
from pathlib import Path
board=Path("prior/native-evidence/render-benchmark-board.json").read_bytes()
assert hashlib.sha256(board).hexdigest()=="49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83"
root=Path(os.environ["RESEARCH_DIR"])
(root/"research.py").write_text("BOARD_B64="+repr(base64.b64encode(board).decode())+"\n"+Path("lab/kaggle/fp32-av-research.py").read_text())
meta={"id":os.environ["RESEARCH_OWNER"]+"/"+os.environ["RESEARCH_SLUG"],"title":os.environ["RESEARCH_SLUG"].replace("-"," "),"code_file":"research.py","language":"python","kernel_type":"script","is_private":"true","enable_gpu":"true","enable_internet":"true","dataset_sources":[],"competition_sources":[],"kernel_sources":[],"model_sources":[]}
(root/"kernel-metadata.json").write_text(json.dumps(meta))
compile((root/"research.py").read_text(),"research.py","exec")
PY
# No credentials are passed to the notebook; network access is for pinned public dependencies only.
ref="$owner/$RESEARCH_SLUG"
printf '%s\n' "$ref" > kaggle-research-output/notebook-ref.txt
date -u +%FT%TZ > kaggle-research-output/submitted-at.txt
kaggle kernels push -p "$RESEARCH_DIR" --accelerator NvidiaTeslaT4 --timeout 2400
# One bounded status collection; no retries of remote jobs or quota workarounds.
for attempt in $(seq 1 55);do
 status="$(kaggle kernels status "$ref")"
 printf '%s\n' "$status" | tee -a kaggle-research-output/status.txt
 case "${status,,}" in
   *complete*) kaggle kernels output "$ref" -p kaggle-research-output --file-pattern '(^|/)avc-fp32-research/(research\.json|experimental\.mp4|experimental\.srt|cuda-consistency\.json|media-validation\.json|audio-report\.json|production\.voice\.json|production\.json|contact-sheet\.png|[^/]+\.log)$'; break ;;
   *error*|*failed*|*cancel*) kaggle kernels output "$ref" -p kaggle-research-output --file-pattern '(^|/)avc-fp32-research/(research\.json|[^/]+\.log)$' || true;exit 1 ;;
 esac
 if ((attempt<55));then sleep 45;fi
done
python3 - <<'PY'
from pathlib import Path
import json,hashlib
r=list(Path("kaggle-research-output").rglob("research.json"))
assert len(r)==1,"No terminal research evidence; do not resubmit"
p=r[0].parent;result=json.loads(r[0].read_text());assert result["status"]=="PASS"
for name,key in (("experimental.mp4","mp4_sha256"),("experimental.srt","srt_sha256")):
 assert hashlib.sha256((p/name).read_bytes()).hexdigest()==result[key]
PY
