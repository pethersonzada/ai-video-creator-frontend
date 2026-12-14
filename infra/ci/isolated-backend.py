"""CI only. Actual API + PostgreSQL + real media worker; ONLY external provider transport is simulated."""
import os, sys, json, time, threading, pathlib, secrets, base64, hashlib
import psycopg, httpx, uvicorn
from starlette.responses import Response
from unittest.mock import patch
from pathlib import Path
from copy import deepcopy
# cwd is the pinned backend checkout
sys.path.insert(0,os.getcwd())
from test_production import outline
from test_cinema_direction import sample
from cinema_direction import DirectionBoard
from ai_multi import Orchestrator
from synthetic_capture_renderer import SyntheticCaptureRenderer
from render_worker import Ledger
import app
assert os.environ["DATABASE_URL"].startswith("postgresql://candidate_runtime:test-runtime@127.0.0.1:")
assert os.environ["CANDIDATE_ADMIN"].startswith("postgresql://runner:test-only@127.0.0.1:")
assert os.environ["OWNER_TOKEN"].startswith("ci-only-")
with psycopg.connect(os.environ["CANDIDATE_ADMIN"],autocommit=True) as db:
    for path in ("001_projects.sql","002_video_jobs.sql","003_ai_providers.sql","004_byok.sql","005_production.sql","006_google_oidc.sql","007_account_identity.sql","008_task_recovery.sql"):
        db.execute(Path(path).read_text())
    db.execute("CREATE ROLE candidate_runtime LOGIN PASSWORD 'test-runtime' NOSUPERUSER NOBYPASSRLS")
    db.execute("GRANT SELECT,INSERT,UPDATE,DELETE ON accounts,account_sessions,account_invites,auth_attempts,projects,video_jobs,byok_provider_config,byok_calls,byok_cache,byok_ratings,external_identities,oauth_transactions,oauth_enrollments,production_series,production_ideas TO candidate_runtime")
    db.execute("GRANT SELECT,INSERT ON job_events TO candidate_runtime")
    db.execute("GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO candidate_runtime")
LINES=[
"Joana chegou ao farol quando a chuva apagou as luzes da cidade.",
"No rádio, uma voz repetia um pedido de ajuda entre longos intervalos.",
"Ela abriu a porta do painel e encontrou um fusível solto.",
"O vento empurrava a janela enquanto o sinal ficava cada vez mais fraco.",
"Joana encaixou o fusível e escutou o motor começar a girar.",
"No horizonte, o barco respondeu com três lampejos. A estação estava segura."
]
def transport(req):
    assert req.url.host=="api.groq.com"
    assert req.headers["Authorization"]=="Bearer fixture-key-not-real"
    body=json.loads(req.content);raw=json.loads(body["messages"][1]["content"])
    op=raw["operation"]
    if op=="outline":
        data=outline();data["episodes"][0]["script"]=" ".join(LINES)
        data["genre"]=raw["genre"];data["narratorVoice"]=raw["narrator"]
    elif op=="episode":
        source=raw["outline"]["episodes"][raw["episode"]]["script"]
        # Split deterministic authored test script on sentence boundaries, never fabricate a client response.
        import re
        sentences=re.split(r"(?<=[.!?]) +",source)
        data=sample();data.update(duration=raw["duration"],world=raw["outline"]["world"],genre=raw["outline"]["genre"],cast=raw["outline"]["cast"],narratorVoice=raw["outline"]["narratorVoice"])
        first=data["scenes"][0]["shots"][0];second=deepcopy(first);second["camera"]={"format":"medium","subject":"joana","side":.4};second["light"]="signal"
        split=(len(sentences)+1)//2
        data["scenes"]=[{"label":"Chegada ao farol","stage":"relay-yard","shots":[dict(deepcopy(first),line=line) for line in sentences[:split]]},{"label":"Restabelecer o sinal","stage":"relay-control","shots":[dict(deepcopy(second),line=line) for line in sentences[split:]]}]
        DirectionBoard.model_validate(data)
    else:raise AssertionError("Unexpected provider operation")
    return httpx.Response(200,json={"model":body["model"],"choices":[{"finish_reason":"stop","message":{"content":json.dumps(data)}}],"usage":{"cost":0,"prompt_tokens":100,"completion_tokens":100}})
root=Path(os.environ["AVC_RENDER_ROOT"]);root.mkdir(mode=0o700,exist_ok=True)
ledger=Ledger(root)
renderer=SyntheticCaptureRenderer(os.environ["AVC_TEST_RENDER_CHECKOUT"],os.environ["AVC_TEST_RENDER_ASSETS"],os.environ["AVC_TEST_RENDER_PYTHON"],os.environ["AVC_TEST_RENDER_NODE"])
def worker():
    while True:
        (root/"worker.ready").touch()
        result=ledger.run_one(renderer)
        if result:print("render_terminal="+result,flush=True)
        time.sleep(.25)
threading.Thread(target=worker,daemon=True).start()
def heartbeat():
    while True:
        (root/"worker.ready").touch();time.sleep(2)
threading.Thread(target=heartbeat,daemon=True).start()
@app.app.middleware("http")
async def safe_trace(request,call_next):
    start=time.monotonic()
    response=await call_next(request)
    # no query, header, request body or response payload logging
    path=request.url.path
    if path.startswith("/api/jobs/by-idempotency/"):path="/api/jobs/by-idempotency/[redacted]"
    print(f"{request.method} {path} {response.status_code} {round((time.monotonic()-start)*1000)}ms",flush=True)
    # CI-only fault injection after the real committed POST. No production adapter is changed.
    if request.method=="POST" and path=="/api/production/jobs" and response.status_code==202:
        fault=request.headers.get("Idempotency-Key")
        if fault=="00000000-0000-4000-8000-000000000042":
            print("recovery_fixture=malformed_confirmation_after_commit",flush=True)
            return Response(content="{",status_code=202,media_type="application/json")
        if fault=="00000000-0000-4000-8000-000000000043":
            print("recovery_fixture=lost_confirmation_after_commit",flush=True)
            return Response(content="{}",status_code=503,media_type="application/json")
    return response
with patch.object(app,"Orchestrator",side_effect=lambda store:Orchestrator(store,httpx.MockTransport(transport))):
    uvicorn.run(app.app,host="127.0.0.1",port=8443,ssl_keyfile=os.environ["CI_TLS_KEY"],ssl_certfile=os.environ["CI_TLS_CERT"],access_log=False)
