"""Bounded private, non-commercial synthetic experiment; never reads credentials."""
import json
import os
import platform
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

import torch

def command(args, seconds=30):
    start = time.perf_counter()
    try:
        result = subprocess.run(args, capture_output=True, text=True, timeout=seconds)
        return {"returncode": result.returncode, "seconds": round(time.perf_counter()-start, 4),
                "stdout": result.stdout[-8000:], "stderr": result.stderr[-2500:]}
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {"returncode": None, "seconds": round(time.perf_counter()-start, 4),
                "error": type(exc).__name__}

def matrix(device, a_cpu, b_cpu, iterations=20):
    a, b = a_cpu.to(device), b_cpu.to(device)
    sync = torch.cuda.synchronize if device.type == "cuda" else lambda: None
    for _ in range(3):
        c = a @ b
    sync()
    start = time.perf_counter()
    for _ in range(iterations):
        c = a @ b
    sync()
    elapsed = time.perf_counter() - start
    return c.cpu(), {"seconds": elapsed, "iterations": iterations,
                    "gflops": 2 * a.shape[0] ** 3 * iterations / elapsed / 1e9,
                    "finite": bool(torch.isfinite(c).all().item())}

def encode(codec, width, height, directory):
    path = str(Path(directory) / f"{codec}-{height}.mp4")
    common = ["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-y",
              "-f", "lavfi", "-i", f"testsrc2=size={width}x{height}:rate=30",
              "-frames:v", "90", "-an", "-pix_fmt", "yuv420p", "-c:v", codec]
    options = ["-preset", "fast", "-crf", "23"] if codec == "libx264" else ["-preset", "p4", "-cq", "23"]
    run = command(common + options + [path], 45)
    run["codec_requested"] = codec
    run["width"], run["height"], run["frames_requested"] = width, height, 90
    if run["returncode"] == 0 and Path(path).is_file():
        check = command(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0",
                         "-show_entries", "stream=codec_name,width,height,r_frame_rate,nb_read_frames",
                         "-of", "json", path])
        decode = command(["ffmpeg", "-v", "error", "-xerror", "-i", path, "-f", "null", "-"])
        run["bytes"] = Path(path).stat().st_size
        run["probe"] = json.loads(check["stdout"]) if check["returncode"] == 0 else check
        streams = run["probe"].get("streams", [])
        run["verified"] = bool(streams and streams[0].get("codec_name") == "h264"
                               and streams[0].get("width") == width and streams[0].get("height") == height
                               and streams[0].get("r_frame_rate") == "30/1"
                               and str(streams[0].get("nb_read_frames")) == "90"
                               and decode["returncode"] == 0)
        run["fps_end_to_end"] = 90 / run["seconds"]
    else:
        run["verified"] = False
    return run

def main():
    started = time.monotonic()
    assert torch.cuda.is_available(), "CUDA unavailable; CPU fallback is not a pass"
    torch.manual_seed(7)
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    torch.backends.cuda.matmul.allow_tf32 = False
    a = torch.randn(2048, 2048, dtype=torch.float32)
    b = torch.randn_like(a)
    cpu_result, cpu = matrix(torch.device("cpu"), a, b)
    gpu_result, gpu = matrix(torch.device("cuda:0"), a, b)
    props = torch.cuda.get_device_properties(0)
    report = {
        "experiment": "synthetic-cuda-probe", "gpu": props.name,
        "gpu_count": torch.cuda.device_count(), "vram_bytes_gpu0": props.total_memory,
        "devices": [{"name": torch.cuda.get_device_properties(i).name,
                     "vram_bytes": torch.cuda.get_device_properties(i).total_memory,
                     "capability": list(torch.cuda.get_device_capability(i))}
                    for i in range(torch.cuda.device_count())],
        "cuda": torch.version.cuda, "torch": torch.__version__,
        "cpu_threads": torch.get_num_threads(), "cpu_arch": platform.machine(),
        "matrix_size": 2048, "iterations": 20, "elapsed_seconds": gpu["seconds"],
        "checksum_finite": gpu["finite"], "cpu_matmul": cpu, "gpu_matmul": gpu,
        "matmul_close": bool(torch.allclose(cpu_result, gpu_result, rtol=1e-3, atol=0.01)),
        "nvidia_smi": command(["nvidia-smi", "--query-gpu=name,memory.total,driver_version", "--format=csv,noheader"]),
        "tools": {name: bool(shutil.which(name)) for name in ("ffmpeg","ffprobe","blender","chromium","google-chrome")},
        "quota": {"remaining_hours": None, "session_limit_seconds_requested": 600,
                  "note": "Account quota is not inferred from process duration; consult official account UI."}
    }
    assert report["checksum_finite"] and report["matmul_close"]
    encoders = command(["ffmpeg", "-hide_banner", "-encoders"])
    report["ffmpeg_lists_h264_nvenc"] = "h264_nvenc" in encoders.get("stdout","")
    with tempfile.TemporaryDirectory() as directory:
        report["encoding"] = [encode(codec, width, height, directory)
                              for width, height in ((1280,720),(1920,1080))
                              for codec in ("libx264","h264_nvenc")]
    report["process_elapsed_seconds"] = round(time.monotonic()-started, 4)
    report["encoding_note"] = "Same 90-frame synthetic source, 30 FPS. CRF/CQ are not equivalent quality. No CPU fallback for NVENC."
    out = Path("/kaggle/working/gpu-probe.json")
    out.write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))

if __name__ == "__main__":
    main()
