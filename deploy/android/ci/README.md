# Mandatory Android emulator gate

Incident: workflow 49155889567, candidate 24, commit 2a3f6cffc2b2bb1c51d2f099d1d3c9e32ce2315c. Evidence artifact 16694623398: Emulator 37.3.10.0, KVM installed and usable, accel=on, x86_64 Google APIs API35; fatal userdata allocation requested 12288.00 MB, available 10759.74 MB. No APK was installed. The old EXIT trap then ran logcat without a device until the job was cancelled.

Keep ubuntu-24.04 standard runner, API35, KVM, official SDK setup (command line tools digest pinned), fresh AVD, explicit 3072 MB userdata, 2 cores and 2048 MB guest RAM. Record actual emulator and ADB versions. Require host free disk >=7 GiB and memory >=4 GiB. Use current swiftshader graphics mode, no snapshots or metrics. No software CPU fallback, no cache without measured benefit. Evaluate ReactiveCircus/android-emulator-runner: it also supports explicit disk size, but current source launches a background process and polls ADB. Retain local supervisor because this incident specifically requires monitoring the process and bounding every command; no extra third-party dependency.

Official references:
- https://docs.github.com/en/actions/reference/runners/github-hosted-runners
- https://developer.android.com/studio/run/emulator-commandline
- https://developer.android.com/studio/run/emulator-acceleration
- https://github.com/ReactiveCircus/android-emulator-runner/blob/main/src/emulator-manager.ts

Report phases: artifact integrity; A infrastructure; B application (actual WebView, FLAG_SECURE, private UI, navigation, invalid OAuth return, actual encrypted vault); C upgrade (same debug certificate N+1, private file, encrypted vault, wrong signer, downgrade, signed manifest, tamper, controlled HTTP resume); D synthetic codec export (MediaCodec/MediaMuxer, extracted and fully decoded MP4). Browser/native regression tests cover controlled valid and invalid OAuth and traditional login with mock backend. Real Google, real app account, physical updater delivery and production cinematic export remain separate. WebCodecs availability is logged, not a full encode proof; gallery export is not covered by this synthetic codec probe. Do not label these as passed without evidence.

Release gate continues to require successful apk and emulator jobs on the same run plus successful native-auth and browser workflows on the exact SHA. Only owner manual approval triggers restricted Oracle publication. No permanent signing secrets enter CI. No production data or credentials are used. No Ateliê changes. Standard private runner consumes included quota; verify account budget separately.
