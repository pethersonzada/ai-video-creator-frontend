#!/usr/bin/env bash
# Runs only inside an ephemeral public CI runner, under a single hard cgroup.
set -Eeuo pipefail
test "${GITHUB_ACTIONS:-}" = true
out="$GITHUB_WORKSPACE/capacity-budget"
mkdir -p "$out"
cg="/sys/fs/cgroup$(awk -F: '$1==0{print $3}' /proc/self/cgroup)"
test "$(cat "$cg/memory.max")" = 805306368
test "$(cat "$cg/memory.swap.max")" = 0
printf 'vm_total_mib=1024\nreserved_os_mib=256\naggregate_cgroup_mib=768\nswap=0\n' > "$out/budget.txt"
cp "$cg/memory.events" "$out/memory-events-before.txt"
pgbin="$(pg_config --bindir)"
"$pgbin/postgres" --version > "$out/postgres-version.txt"
pgdata="$RUNNER_TEMP/avc-budget-pg"
socket="$RUNNER_TEMP/avc-budget-socket"
api_pid=
monitor=
cleanup(){
  rc=$?
  trap - EXIT
  set +e
  if [ -n "$monitor" ]; then kill "$monitor" 2>/dev/null; wait "$monitor" 2>/dev/null; fi
  if [ -n "$api_pid" ]; then kill "$api_pid" 2>/dev/null; wait "$api_pid" 2>/dev/null; fi
  for f in memory.current memory.peak memory.events memory.stat memory.swap.current; do cat "$cg/$f" > "$out/$f"; done
  "$pgbin/pg_ctl" -D "$pgdata" -m fast stop >/dev/null 2>&1
  printf '%s\n' "$rc" > "$out/exit-status.txt"
  exit "$rc"
}
trap cleanup EXIT
mkdir -m 700 "$socket"
"$pgbin/initdb" -D "$pgdata" -U runner -A trust --no-locale --encoding=UTF8 > "$out/postgres-init.log"
"$pgbin/pg_ctl" -D "$pgdata" -l "$out/postgres.log" -o "-h 127.0.0.1 -p 55432 -k $socket -c shared_buffers=32MB -c max_connections=12" start
printf 'postgres_ready=PASS\n' > "$out/infra.txt"
createdb -h 127.0.0.1 -p 55432 -U runner ai_video_test
export CANDIDATE_ADMIN='postgresql://runner:test-only@127.0.0.1:55432/ai_video_test?sslmode=disable'
export DATABASE_URL='postgresql://candidate_runtime:test-runtime@127.0.0.1:55432/ai_video_test?sslmode=disable'
export APP_ORIGINS=https://localhost
export OWNER_TOKEN="$(cat "$RUNNER_TEMP/ci-invite")"
export BYOK_MASTER_KEY="$(openssl rand -base64 32)"
py="$RUNNER_TEMP/avc-api-env/bin/python"
(cd "$AVC_BACKEND_CHECKOUT"; exec "$py" "$GITHUB_WORKSPACE/infra/ci/isolated-backend.py") > "$out/api.log" 2>&1 &
api_pid=$!
for i in $(seq 1 60); do
  if curl -fsS --cacert "$CI_TLS_CERT" https://127.0.0.1:8443/ready >/dev/null; then break; fi
  kill -0 "$api_pid";sleep 1
done
curl -fsS --cacert "$CI_TLS_CERT" https://127.0.0.1:8443/ready >/dev/null
printf 'api_ready=PASS\n' >> "$out/infra.txt"
printf 'seconds,current_bytes,peak_bytes\n' > "$out/memory.csv"
(
  SECONDS=0
  while true; do
    printf '%s,%s,%s\n' "$SECONDS" "$(cat "$cg/memory.current")" "$(cat "$cg/memory.peak")"
    sleep 1
  done
) >> "$out/memory.csv" &
monitor=$!
"$py" "$GITHUB_WORKSPACE/infra/ci/capacity-ledger-test.py" "$GITHUB_WORKSPACE/prior/native-evidence/render-benchmark-board.json" "$out"
