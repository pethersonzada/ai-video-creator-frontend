"""Run both official Supertonic 3 voice styles locally on the shared text."""
import argparse
import importlib.util
import json
import os
import resource
import time
import wave
from pathlib import Path

os.environ.setdefault("OMP_NUM_THREADS", "2")
import numpy as np
import onnxruntime as ort

def elapsed(start):
    return round((time.perf_counter()-start)*1000, 1)

def session(model_path, *_args, **_kwargs):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    opts.inter_op_num_threads = 1
    return ort.InferenceSession(str(model_path), sess_options=opts, providers=["CPUExecutionProvider"])

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("assets", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    text = json.loads((args.output / "vozes-browser.json").read_text())["text"]
    spec = importlib.util.spec_from_file_location("supertonic_helper", args.assets / "helper.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.load_onnx = session
    np.random.seed(1206)
    start = time.perf_counter()
    engine = module.load_text_to_speech(str(args.assets / "onnx"))
    startup = elapsed(start)
    report = []
    for identity in ("F1", "M1"):
        style = module.load_voice_style([str(args.assets / "voice_styles" / (identity+".json"))])
        times = []
        for _ in range(3):
            start = time.perf_counter()
            pcm, duration = engine(text, "pt", style, 8, 1.0)
            times.append(elapsed(start))
        samples = pcm.flatten()[:round(float(duration[0])*engine.sample_rate)]
        peak = max(.001, np.max(np.abs(samples)))
        filename = "supertonic-3-"+identity+".wav"
        with wave.open(str(args.output / filename), "wb") as wav:
            wav.setparams((1, 2, engine.sample_rate, len(samples), "NONE", "not compressed"))
            wav.writeframes(np.int16(samples*.86/peak*32767).tobytes())
        report.append(dict(file=filename, text=text, startupMs=startup, inferMs=times,
                           sampleRate=engine.sample_rate, seconds=len(samples)/engine.sample_rate,
                           rssPeakMiB=round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024, 1)))
    (args.output / "supertonic-bench.json").write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n")

if __name__ == "__main__":
    main()
