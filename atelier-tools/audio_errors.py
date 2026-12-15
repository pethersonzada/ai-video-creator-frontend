"""Bounded diagnostic protocol. Never emit exception text, filenames, tokens or narration."""
from contextlib import contextmanager
import subprocess
CODES=frozenset(["voice_setup","voice_phonemes","voice_tokens","voice_inference","voice_alignment","voice_infer","voice_resample","voice_normalize","normalize_input","normalize_filter","normalize_energy","normalize_gain","normalize_output","normalize_peak","master_mix","master_normalize","wave_write","wave_peak","voice_timeline","audio_frame_count","audio_source_format","audio_source_peak","audio_encode","audio_probe","audio_decode","audio_encoded_format","audio_encoded_duration","audio_decoded_length","audio_encoded_metrics","audio_peak","audio_fidelity","audio_report","audio_child","audio_timeout","audio_contract","voice_child","voice_timeout","voice_output","voice_assets","render_child","render_output","audio_mux"])
KINDS=frozenset(("ValueError","TypeError","IndexError","KeyError","RuntimeError","OSError","FileNotFoundError","TimeoutExpired","CalledProcessError","FloatingPointError","OverflowError","InvalidArgument","Fail","RuntimeException","AssertionError","AudioFailure","Unknown"))
class AudioFailure(ValueError):
    def __init__(self,code,kind="AudioFailure",shot=-1,attempt=0):
        self.code=code if code in CODES else "audio_contract"
        self.kind=kind if kind in KINDS else "Unknown"
        self.shot=shot if type(shot) is int and -1<=shot<=127 else -1
        self.attempt=attempt if type(attempt) is int and 0<=attempt<=3 else 0
        super().__init__(self.code)
    def emit(self,retry=False):
        print(f"AVC_AUDIO_{'RETRY' if retry else 'ERROR'} code={self.code} kind={self.kind} shot={self.shot} attempt={self.attempt}",flush=True)
@contextmanager
def boundary(code):
    try:yield
    except AudioFailure:raise
    except Exception as exc:
        raise AudioFailure(code,type(exc).__name__) from None
def guarded_main(fn,code):
    try:fn()
    except AudioFailure as exc:
        exc.emit()
        raise SystemExit(1) from None
    except Exception as exc:
        AudioFailure(code,type(exc).__name__).emit()
        raise SystemExit(1) from None
