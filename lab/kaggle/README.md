# Private GPU research laboratory
Synthetic, non-commercial personal experiments only. Never upload production videos, user storyboards, repository source other than the synthetic probe, or credentials. The official CLI receives the existing secret only through its environment. Notebook is private, internet disabled, one run at a time; requested accelerator T4, requested session timeout 600 seconds. Do not retry failed allocations automatically.
 
The probe measures CPU and CUDA FP32 matrix multiplication with warmup and synchronization, records actual device count, VRAM, driver, CUDA and compares numerical results. FFmpeg runs 90 identical synthetic frames at 720p/1080p and 30 fps, testing libx264 and NVENC separately. A hardware-encoder pass requires actual H.264 output, expected frame count/format and complete decoding. Encoder availability alone is not success. Times include source generation and encoding, not equal quality presets. Process duration is not account quota consumption. Account quota must be read from Kaggle's official UI.
 
Next experiments only after this succeeds: identical Three.js scene with SwiftShader and hardware WebGL, validate UNMASKED_RENDERER_WEBGL; WebGPU adapter + actual workload, no software fallback; Blender Eevee and Cycles with explicit device and render logs; matched voice model CPU/GPU. Tool availability is not acceleration. No installs inside the private offline notebook, no monetized production rendering.
 
Terms: https://www.kaggle.com/terms ; quota: https://www.kaggle.com/docs/efficient-gpu-usage . No production deployment.
