# P0 performance acceptance protocol

Status: no new rendering optimization selected. The previous same-runner single-pass replay had one pair only and strong synthesis/runner drift. Keep 7299134 and Cinema 720 until a controlled result justifies another change. Do not repeat raw pixels, base64, two workers, Mesa, economy or persistent Kokoro experiments under the same conditions.

## Controls and execution

- Fixed synthetic board SHA256 49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83; identical 1048 frames, 720x1280, 30 fps, H264/AAC, same voice model/assets, FFmpeg, Chromium, SwiftShader, software-only renderer, emulator image/config, backend and frontend revisions. Only the explicitly reviewed candidate variable may differ. Record all SHA/version/host CPU/memory values before starting.
- One public standard runner for a matched experiment. Do not compare wall times across runner instances as causal evidence. Keep the emulator and recording policy constant within each pair; an idle emulator is not the integrated Android workload. Report actual integrated workload independently.
- Use a short identical fixed warmup for both variants (not included in measured frame timing), separate fresh browser/voice subprocesses for each measured production; no warmed model reuse across cases unless that is the sole intervention. Cold-start setup and warmup are reported separately.
- Pre-register two alternating pairs A/B and B/A, preferably three pairs with randomized initial order; repeat a pair only for a documented infrastructure failure, never because the timing is unfavorable. Preserve all samples, not just best run. Run full-board pairs only after a targeted microbenchmark shows a meaningful and repeated benefit with exact image identity.
- Report voice, render preparation, frame loop, deferred raster/readback, WebP, transfer, encoder drain, mux, independent validation and elapsed total, plus host CPU and available memory. Overlapping timers are not additive. No stale GPU timer samples. Capture exact bytes/digest/stream properties and decoded integrity for every output, not only first/last frames.
- Compare within each pair: total delta and renderer-only delta separately; report median, range and worst candidate. Require no material degradation in repeated pairs, identical MP4/SRT to baseline and reference, independent validation and complete decode. Formal time gate: each candidate full production <=360 seconds; engineering target <=300 seconds. A faster candidate that remains above 360 is not P0 acceptance.
- For Android, measure from Confirmar produção to visible validated MP4, include actual active MainActivity, recorder and worker. Preserve functional export/share evidence even if SLO fails; failure to validate media remains a functional failure. Never treat synthetic fixture replay as app export.

## Structural investigation, only after editor gate

Existing stage instancing and reusable cube/rod/orb/leaf geometry, cached materials/textures and per-cut shadow maps already limit draw overhead. Previous pose measurements were negligible. Software raster dominates. A change to shader/geometry complexity requires a specific redundant operation demonstrated by frame-level profiling and pixel-identical samples; do not remove shadows, lights, antialiasing, animation, characters, narrative details or frames. The single-pass transparent-card candidate reduces calls but full-board evidence did not demonstrate a stable SLO gain. Retain it as an experiment only, not a candidate dependency.

## Functional and release gates

Keep original limit and separate functional result. Only validated actual exported MP4 with matching server digest and playback/share evidence qualifies as a functional demo. APK preview must be separately installed and local fixture only; no permanent key, Oracle, APK32, stable channel, paid provider or publication. No P1 until P0 acceptance.
