"""Test-only evidence adapter for the public synthetic CI runner.

It preserves a private diagnostic copy of the exact approved fixture after
rendering; the original output remains subject to the independent verifier
and normal ledger deletion and access controls.
"""
import hashlib
import json
import os
from pathlib import Path
import shutil
from atelier_renderer import AtelierRenderer
from cinema_direction import DirectionBoard

EXPECTED="49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83"

class SyntheticCaptureRenderer(AtelierRenderer):
    def render_with_phases(self,board,profile,output,progress,cancelled,phase):
        super().render_with_phases(board,profile,output,progress,cancelled,phase)
        assert os.environ.get("GITHUB_ACTIONS")=="true"
        root=Path(os.environ["AVC_RENDER_ROOT"]).resolve()
        assert root==Path(os.environ["RUNNER_TEMP"]).resolve()/"avc-render"
        assert output.resolve().parent==root
        raw=DirectionBoard.model_validate(board).model_dump_json(exclude_none=True).encode()
        if hashlib.sha256(raw).hexdigest()!=EXPECTED or profile!="cinema-720":
            return
        subtitle=output.with_suffix(".srt")
        if output.is_symlink() or subtitle.is_symlink() or not output.is_file() or not subtitle.is_file():
            return
        if not 0<output.stat().st_size<=128*1024*1024 or not 0<subtitle.stat().st_size<=128*1024:
            return
        dest=Path(os.environ["GITHUB_WORKSPACE"])/"native-evidence"/"synthetic-validation"
        dest.mkdir(mode=0o700,parents=True,exist_ok=True)
        for source,name in ((output,"fixture.mp4"),(subtitle,"fixture.srt")):
            target=dest/name
            shutil.copyfile(source,target)
            target.chmod(0o600)
        (dest/"fixture.json").write_text(json.dumps({"board_sha256":EXPECTED,"profile":profile,
            "mp4_sha256":hashlib.sha256((dest/"fixture.mp4").read_bytes()).hexdigest(),
            "srt_sha256":hashlib.sha256((dest/"fixture.srt").read_bytes()).hexdigest(),
            "classification":"synthetic diagnostic only; not validated or exported"},indent=2))
