#!/usr/bin/env bash
set -euo pipefail
mkdir -p native-evidence
echo no | avdmanager create avd -n native-preview -k "system-images;android-35;google_apis;x86_64" -d pixel_2 --force
emulator -avd native-preview -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -accel on -memory 2048 -cores 2 -partition-size 3072 >native-evidence/emulator.log 2>&1 &
pid=$!
trap 'if [ -n "${resource_pid:-}" ]; then touch "$resource_stop"; wait "$resource_pid" || true; fi; if [ -n "${api_pid:-}" ]; then kill "$api_pid" 2>/dev/null || true; fi; timeout 15 adb logcat -d -s AndroidRuntime:E >native-evidence/crash.log || true; timeout 10 adb emu kill || true; kill "$pid" 2>/dev/null || true' EXIT
timeout 180 adb wait-for-device
boot=false
for i in $(seq 1 120); do
  kill -0 "$pid"
  if [ "$(timeout 5 adb shell getprop sys.boot_completed | tr -d "\r")" = 1 ]; then boot=true; break; fi
  sleep 1
done
test "$boot" = true
timeout 15 adb shell input keyevent 82
app=$(find native-apks -name app-debug.apk)
tests=$(find native-apks -name app-debug-androidTest.apk)
test -f "$app"; test -f "$tests"
test "$(cat native-apks/revision.txt)" = "$GITHUB_SHA"
(cd native-apks; sha256sum -c SHA256SUMS)
cp native-apks/SHA256SUMS native-evidence/apks.sha256
adb install "$app"
adb install "$tests"
adb shell -T "run-as com.petherson.avc.nativepreview sh -c 'mkdir -p files; cat > files/atelier-fixture.mp4'" < atelier-review-media/candidate.mp4
adb shell run-as com.petherson.avc.nativepreview ls -l files/atelier-fixture.mp4
adb shell cmd uimode night no
timeout 260 adb shell am instrument -w -r -e notClass com.petherson.avc.LiveBackendTest,com.petherson.avc.AccessibilitySmokeTest,com.petherson.avc.PendingJournalSecurityTest,com.petherson.avc.ActualMainActivityTest com.petherson.avc.nativepreview.test/androidx.test.runner.AndroidJUnitRunner | tee native-evidence/instrumentation.txt
grep -F "OK (14 tests)" native-evidence/instrumentation.txt
! grep -E "FAILURES!!!|INSTRUMENTATION_FAILED|shortMsg=" native-evidence/instrumentation.txt
capture_theme() {
  mkdir -p "native-evidence/screenshots/$1"
  for image in 01-entrar 02-criar 03-estudio 04-projetos 05-conta 06-perfil 07-producao 08-storyboard 09-provedores 10-consumo 11-notificacoes 12-preferencias 13-atualizador 14-sobre; do
    timeout 15 adb exec-out run-as com.petherson.avc.nativepreview cat "files/${image}.png" > "native-evidence/screenshots/$1/${image}.png"
    file "native-evidence/screenshots/$1/${image}.png" | grep -q "PNG image data"
    adb shell run-as com.petherson.avc.nativepreview rm "files/${image}.png"
  done
}
capture_theme light
adb shell cmd uimode night yes
timeout 260 adb shell am instrument -w -r -e class com.petherson.avc.NativeScreenshotsTest#captureFixtureScreens com.petherson.avc.nativepreview.test/androidx.test.runner.AndroidJUnitRunner | tee native-evidence/instrumentation-dark.txt
grep -F "OK (1 test)" native-evidence/instrumentation-dark.txt
! grep -E "FAILURES!!!|INSTRUMENTATION_FAILED|shortMsg=" native-evidence/instrumentation-dark.txt
capture_theme dark
adb shell settings put system font_scale 1.3
for theme in light dark; do
  if [ "$theme" = light ]; then adb shell cmd uimode night no; else adb shell cmd uimode night yes; fi
  timeout 120 adb shell am instrument -w -r -e class com.petherson.avc.AccessibilitySmokeTest com.petherson.avc.nativepreview.test/androidx.test.runner.AndroidJUnitRunner | tee "native-evidence/accessibility-$theme.log"
  grep -F "OK (1 test)" "native-evidence/accessibility-$theme.log"
  for suffix in png txt; do adb exec-out run-as com.petherson.avc.nativepreview cat "files/accessibility-$theme.$suffix" > "native-evidence/accessibility-$theme.$suffix"; done
done
adb shell settings put system font_scale 1.0
adb shell cmd uimode night no
timeout 120 adb shell am instrument -w -r -e class com.petherson.avc.PendingJournalSecurityTest com.petherson.avc.nativepreview.test/androidx.test.runner.AndroidJUnitRunner | tee native-evidence/journal-security.txt
grep -F 'OK (3 tests)' native-evidence/journal-security.txt
! grep -E 'FAILURES!!!|INSTRUMENTATION_FAILED|shortMsg=' native-evidence/journal-security.txt
export OWNER_TOKEN="$(cat "$RUNNER_TEMP/ci-invite")"
export BYOK_MASTER_KEY="$(openssl rand -base64 32)"
(cd "$AVC_BACKEND_CHECKOUT"; exec "$RUNNER_TEMP/avc-api-env/bin/python" "$GITHUB_WORKSPACE/infra/ci/isolated-backend.py") >native-evidence/live-http.log 2>&1 &
api_pid=$!
resource_stop="$RUNNER_TEMP/avc-resource-stop"
rm -f "$resource_stop"
python3 infra/ci/measure-pipeline.py "$api_pid" "$resource_stop" native-evidence >native-evidence/resource-monitor.log 2>&1 &
resource_pid=$!
for i in $(seq 1 60); do if curl -fsS --cacert "$CI_TLS_CERT" https://127.0.0.1:8443/ready; then break; fi; kill -0 "$api_pid"; sleep 1; done
curl -fsS --cacert "$CI_TLS_CERT" https://127.0.0.1:8443/ready
adb reverse tcp:8443 tcp:8443
adb shell run-as com.petherson.avc.nativepreview mkdir -p files
adb shell run-as com.petherson.avc.nativepreview test -d files
for name in ci-ca.pem ci-invite; do
  adb shell -T "run-as com.petherson.avc.nativepreview sh -c 'umask 077; cat > files/$name'" < "$RUNNER_TEMP/$name"
  adb shell run-as com.petherson.avc.nativepreview test -s "files/$name"
done
# All registration secrets use masked fields and isolated disposable credentials.
stop="$RUNNER_TEMP/avc-record-stop"
rm -f "$stop"
bash infra/ci/record-segments.sh native-evidence/demo-segments "$stop" >native-evidence/screenrecord.log 2>&1 &
recorder=$!
set +e
timeout 2100 adb shell am instrument -w -r -e class com.petherson.avc.LiveBackendTest com.petherson.avc.nativepreview.test/androidx.test.runner.AndroidJUnitRunner | tee native-evidence/live-instrumentation.txt
status=${PIPESTATUS[0]}
set -e
touch "$stop"
wait "$recorder" || true
touch "$resource_stop"
wait "$resource_pid"
# The preceding run lost adb immediately after instrumentation. Recover transport
# before collecting evidence; never fabricate zero-byte files as successful captures.
device_ready=false
for attempt in 1 2 3 4 5; do
  if [ "$(timeout 5 adb get-state 2>/dev/null || true)" = device ]; then device_ready=true; break; fi
  timeout 10 adb reconnect offline || true
  sleep 2
done
printf 'device_ready=%s\n' "$device_ready" > native-evidence/adb-collection.txt
adb logcat -d -s AVC-stage:W > native-evidence/stage-diagnostics.log || true
adb shell run-as com.petherson.avc.nativepreview ls files | tr -d '\r' | grep '^editor-' | while read -r name; do
  adb exec-out run-as com.petherson.avc.nativepreview cat "files/$name" > "native-evidence/$name"
done || true
grep -F 'POST /api/production/jobs 202' native-evidence/live-http.log > native-evidence/submissions.txt || true
adb exec-out run-as com.petherson.avc.nativepreview cat files/live-recovery.txt > native-evidence/live-recovery.txt || true
"$RUNNER_TEMP/avc-api-env/bin/python" infra/ci/collect-render-evidence.py
for name in workspace provider outline edited-script storyboard render-progress render-slo render-complete player share export failure; do
  if adb shell run-as com.petherson.avc.nativepreview test -f "files/live-$name.png"; then adb exec-out run-as com.petherson.avc.nativepreview cat "files/live-$name.png" > "native-evidence/live-$name.png"; fi
done
adb exec-out run-as com.petherson.avc.nativepreview cat files/live-stage.txt > native-evidence/live-stage.txt || true
"$RUNNER_TEMP/avc-api-env/bin/python" -c 'import psycopg,os; c=psycopg.connect(os.environ["CANDIDATE_ADMIN"]); print(c.execute("SELECT request->\x27production\x27->>\x27operation\x27,status,error_code,attempt FROM video_jobs ORDER BY created_at").fetchall())' > native-evidence/db-stages.txt
# Always preserve evidence, including functional completion after a failed SLO.
for name in live-production.mp4 live-exported.mp4 live-export.txt live-production.png live-measurements.txt live-render-terminal.txt live-render-performance.txt live-functional.txt live-ui-progress.txt; do
  if adb shell run-as com.petherson.avc.nativepreview test -f "files/$name"; then
    adb exec-out run-as com.petherson.avc.nativepreview cat "files/$name" > "native-evidence/$name"
  fi
done
if [ -s native-evidence/live-production.mp4 ]; then
  ffprobe -v error -show_streams -show_format -of json native-evidence/live-production.mp4 > native-evidence/live-media.json
  ffmpeg -v error -i native-evidence/live-production.mp4 -f null -
fi
if [ -s native-evidence/live-exported.mp4 ]; then
  "$RUNNER_TEMP/avc-api-env/bin/python" infra/ci/check-integrated-fp32.py native-evidence
fi
test "$status" = 0
grep -F "OK (1 test)" native-evidence/live-instrumentation.txt
grep -Fx 'physical_review=PASS' native-evidence/editor-checks.txt
grep -Fx 'submitted_edited_script=PASS' native-evidence/editor-checks.txt
grep -Fx 'performance=PASS' native-evidence/live-render-performance.txt
grep -Fx 'render/playback/export/share=PASS' native-evidence/live-functional.txt
test -s native-evidence/live-production.mp4
test -s native-evidence/live-exported.mp4
cmp native-evidence/live-production.mp4 native-evidence/live-exported.mp4
grep -Fx 'export_digest_matches_server=PASS' native-evidence/live-export.txt
adb shell dumpsys meminfo com.petherson.avc.nativepreview > native-evidence/meminfo.txt
adb shell dumpsys gfxinfo com.petherson.avc.nativepreview > native-evidence/gfxinfo.txt
"$RUNNER_TEMP/avc-api-env/bin/python" -c 'import psycopg,os; c=psycopg.connect(os.environ["CANDIDATE_ADMIN"]); print({t:c.execute("SELECT count(*) FROM "+t).fetchone()[0] for t in ("accounts","projects","video_jobs","job_events","byok_calls")})' > native-evidence/db-counts.txt
