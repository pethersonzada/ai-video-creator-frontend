"""Private, non-commercial synthetic accelerator test; no project assets or credentials."""
import json
import subprocess
import time
from pathlib import Path

import torch

assert torch.cuda.is_available(), "CUDA unavailable; CPU fallback is not a pass"
device = torch.device("cuda:0")
props = torch.cuda.get_device_properties(device)
torch.manual_seed(7)
a = torch.randn(2048, 2048, device=device, dtype=torch.float32)
b = torch.randn_like(a)
for _ in range(3):
    c = a @ b
torch.cuda.synchronize()
start = time.perf_counter()
for _ in range(20):
    c = a @ b
torch.cuda.synchronize()
elapsed = time.perf_counter() - start
report = {
    "experiment": "synthetic-cuda-probe",
    "gpu": props.name,
    "gpu_count": torch.cuda.device_count(),
    "vram_bytes_gpu0": props.total_memory,
    "cuda": torch.version.cuda,
    "torch": torch.__version__,
    "matrix_size": 2048,
    "iterations": 20,
    "elapsed_seconds": elapsed,
    "checksum_finite": bool(torch.isfinite(c).all().item()),
}
assert report["checksum_finite"]
try:
    encoders = subprocess.run(["ffmpeg", "-hide_banner", "-encoders"],
                              capture_output=True, text=True, timeout=15, check=True)
    report["ffmpeg_lists_h264_nvenc"] = "h264_nvenc" in encoders.stdout
except (OSError, subprocess.SubprocessError):
    report["ffmpeg_lists_h264_nvenc"] = None
# Listing an encoder is not proof that it can actually encode.
out = Path("/kaggle/working/gpu-probe.json")
out.write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=2))
