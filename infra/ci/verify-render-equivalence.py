"""Strict Cinema replay gate: reject changed media, missing evidence or wall time >360s."""
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys

BOARD = '49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83'
BASELINE = 'bb14baf547fbee6a3fec348a02e275717354cc04a1c24e36f669764a1ffcc422'
BASELINE_SECONDS = 536.6371197679999

def digest(file):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def verify(root):
    summary = json.loads((root/'summary.json').read_text())
    media = root/'candidate.mp4'
    actual = digest(media)
    probe = json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(media)]))
    video = [s for s in probe['streams'] if s['codec_type']=='video']
    audio = [s for s in probe['streams'] if s['codec_type']=='audio']
    format_ok = len(probe['streams']) == 2 and len(video) == len(audio) == 1
    if format_ok:
        v,a=video[0],audio[0]
        format_ok=(v['codec_name'],v['width'],v['height'],v['r_frame_rate'],int(v['nb_read_frames']),a['codec_name'],a['sample_rate'])==('h264',720,1280,'30/1',1048,'aac','48000') and abs(float(v['duration'])-float(a['duration']))<=.065
    decoded = subprocess.run(['ffmpeg','-nostdin','-v','error','-xerror','-i',str(media),'-f','null','-']).returncode == 0
    elapsed=summary['elapsed_seconds']
    valid_elapsed=type(elapsed) in (int,float) and math.isfinite(elapsed) and elapsed>0
    checks={
        'exact_board':summary['board_sha256']==BOARD,
        'profile':summary['profile']=='cinema-720',
        'completed':summary['state']=='completed' and summary['frames']==summary['total']==1048 and summary['error'] is None,
        'digest_matches_ledger':actual==summary['digest'] and media.stat().st_size==summary['bytes'],
        'identical_to_verified_cinema':actual==BASELINE,
        'format':format_ok,
        'full_decode':decoded,
        'performance_360s':valid_elapsed and elapsed<=360,
    }
    return {'checks':checks,'pass':all(checks.values()),'sha256':actual,'elapsed_seconds':elapsed,'speedup_percent':(1-elapsed/BASELINE_SECONDS)*100 if valid_elapsed else None}

if __name__=='__main__':
    result=verify(Path(sys.argv[1]));print(json.dumps(result,indent=2));sys.exit(0 if result['pass'] else 1)
