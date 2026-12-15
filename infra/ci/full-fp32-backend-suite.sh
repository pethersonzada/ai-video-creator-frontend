#!/usr/bin/env bash
set -Eeuo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "$CANDIDATE_ADMIN" = 'postgresql://runner:test-only@127.0.0.1:5432/ai_video_test?sslmode=disable'
test "$DATABASE_URL" = 'postgresql://candidate_runtime:test-runtime@127.0.0.1:5432/ai_video_test?sslmode=disable'
out="$GITHUB_WORKSPACE/backend-evidence"
mkdir -p "$out"
cd "$AVC_BACKEND_CHECKOUT"
py="$RUNNER_TEMP/avc-api-env/bin/python"
export BYOK_MASTER_KEY="$(openssl rand -base64 32)"
export OWNER_TOKEN="$(cat "$RUNNER_TEMP/ci-invite")"
export AVC_TEST_RENDER_EVIDENCE="$out"
export PRODUCTION_TEST_ADMIN="$CANDIDATE_ADMIN"
export PRODUCTION_TEST_RUNTIME='postgresql://production_runtime:test-runtime@127.0.0.1:5432/ai_video_test?sslmode=disable'
bash -n deploy/candidate-preflight.sh
bash -n deploy/activate-candidate.sh
"$py" -m compileall -q .
# Root test modules that do not create their own PostgreSQL schema.
mapfile -t modules < <(find . -maxdepth 1 -name 'test_*.py' -printf '%f\n' | sed 's/\.py$//' | grep -Ev '^test_(candidate_integration|production_postgres|operation_reconciliation)$' | sort)
printf '%s\n' "${modules[@]}" test_candidate_integration test_production_postgres test_operation_reconciliation > "$out/root-modules.txt"
status=0
"$py" -m unittest -v "${modules[@]}" 2>&1 | tee "$out/unit-tests.txt" || status=1
# All migrations and roles are on the disposable local postgres service, never a deployment.
maintenance="${CANDIDATE_ADMIN/ai_video_test/postgres}"
reset_db(){
    psql "$maintenance" -X -v ON_ERROR_STOP=1 -c 'DROP DATABASE IF EXISTS ai_video_test WITH (FORCE)' -c 'DROP ROLE IF EXISTS candidate_runtime,production_runtime,byok_runtime' -c 'CREATE DATABASE ai_video_test'
}
reset_db
"$py" -m unittest -v test_candidate_integration 2>&1 | tee "$out/candidate-integration.txt" || status=1
if grep -Fx OK "$out/candidate-integration.txt"; then
    pg_dump --format=custom --no-owner --file="$RUNNER_TEMP/candidate.dump" "$CANDIDATE_ADMIN"
    createdb --maintenance-db="$maintenance" candidate_restore
    restore="${CANDIDATE_ADMIN/ai_video_test/candidate_restore}"
    pg_restore --exit-on-error --no-owner --dbname="$restore" "$RUNNER_TEMP/candidate.dump"
    for db in "$CANDIDATE_ADMIN" "$restore"; do
      psql "$db" -XAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM accounts; SELECT count(*) FROM projects; SELECT count(*) FROM production_series; SELECT count(*) FROM byok_provider_config; SELECT count(*) FROM job_events; SELECT md5(string_agg(manifest::text,',' ORDER BY id)) FROM production_series;"
    done > "$RUNNER_TEMP/candidate-counts"
    diff <(head -n 6 "$RUNNER_TEMP/candidate-counts") <(tail -n 6 "$RUNNER_TEMP/candidate-counts")
    echo 'PASS: isolated pg_dump/pg_restore' > "$out/restore.txt"
    dropdb --maintenance-db="$maintenance" candidate_restore
    rm -f "$RUNNER_TEMP/candidate.dump" "$RUNNER_TEMP/candidate-counts"
fi
reset_db
"$py" -m unittest -v test_production_postgres 2>&1 | tee "$out/production-postgres.txt" || status=1
reset_db
"$py" -m unittest -v test_operation_reconciliation 2>&1 | tee "$out/operation-reconciliation.txt" || status=1
reset_db
for migration in 001_projects.sql 002_video_jobs.sql 003_ai_providers.sql 004_byok.sql 005_production.sql 006_google_oidc.sql 007_account_identity.sql 008_task_recovery.sql; do
    psql "$CANDIDATE_ADMIN" -X -v ON_ERROR_STOP=1 -f "$migration" >/dev/null
done
psql "$CANDIDATE_ADMIN" -X -v ON_ERROR_STOP=1 <<'SQL'
CREATE ROLE candidate_runtime LOGIN PASSWORD 'test-runtime' NOSUPERUSER NOBYPASSRLS;
GRANT SELECT,INSERT,UPDATE,DELETE ON accounts,account_sessions,account_invites,auth_attempts,projects,video_jobs,byok_provider_config,byok_calls,byok_cache,byok_ratings,external_identities,oauth_transactions,oauth_enrollments,production_series,production_ideas TO candidate_runtime;
GRANT SELECT,INSERT ON job_events TO candidate_runtime;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO candidate_runtime;
SQL
"$py" -m unittest discover -s tests -v 2>&1 | tee "$out/queue-multi.txt" || status=1
test "$status" = 0
echo 'full_backend_suite=PASS' > "$out/suite-result.txt"
