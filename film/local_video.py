"""Serve the built web studio and same-origin local Codex task API."""
import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import secrets
import threading
import time
from urllib.parse import urlsplit

import httpx
from .chatgpt_auth import Store, access, login, PlanError
from .chatgpt import catalog
from .codex_video import ROOT, AgentError, Cancelled, produce

LOCK = threading.RLock()
JOBS = {}
AUTH = {"state": "idle", "message": ""}
SECRET = secrets.token_urlsafe(32)
TERMINAL = {"completed", "failed", "cancelled"}


def safe_error(exc):
    if isinstance(exc, (PlanError, AgentError)):
        return str(exc)
    return "Falha local ou de rede. Confira dependências, conexão e autorização."


def job_worker(job, theme, model):
    def event(message):
        with LOCK:
            job["message"] = message
    try:
        board = produce(theme, model, job["cancel"], event)
        with LOCK:
            if job["cancel"].is_set():
                raise Cancelled()
            job.update(state="completed", board=board, message="Storyboard validado pelo motor")
    except Cancelled:
        with LOCK:
            job.update(state="cancelled", message="Tarefa cancelada")
    except Exception as exc:
        with LOCK:
            job.update(state="cancelled" if job["cancel"].is_set() else "failed", message=safe_error(exc))


def auth_worker():
    try:
        with httpx.Client(timeout=httpx.Timeout(30, connect=12), follow_redirects=False) as http:
            _, permitted = login(Store(), http, consent=True)
        with LOCK:
            AUTH.update(state="completed" if permitted else "failed",
                        message="Conta autorizada." if permitted else "Permissão de franquia ausente.")
    except Exception as exc:
        with LOCK:
            AUTH.update(state="failed", message=safe_error(exc))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "web/dist"), **kwargs)

    def log_message(self, *args):
        pass

    def local(self):
        expected = f"127.0.0.1:{self.server.server_port}"
        return (self.headers.get("Host") == expected and
                self.headers.get("Sec-Fetch-Site") in (None, "same-origin", "none") and
                self.headers.get("Origin") in (None, "http://" + expected))

    def reply(self, status, body):
        encoded = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        if not self.local():
            return self.reply(403, {"error": "Origem inválida."})
        path = urlsplit(self.path).path
        if path == "/local-codex/session":
            return self.reply(200, {"csrf": SECRET})
        if not path.startswith("/local-codex/"):
            return super().do_GET()
        if self.headers.get("X-Local-Session") != SECRET:
            return self.reply(403, {"error": "Sessão local inválida."})
        if path == "/local-codex/auth":
            with LOCK:
                return self.reply(200, AUTH.copy())
        if path == "/local-codex/models":
            try:
                with httpx.Client(timeout=20, follow_redirects=False) as http:
                    _, token = access(Store(), http)
                    models = catalog(http, token)
                return self.reply(200, {"models": models})
            except Exception as exc:
                return self.reply(409, {"error": safe_error(exc)})
        if path.startswith("/local-codex/jobs/"):
            with LOCK:
                job = JOBS.get(path.rsplit("/", 1)[-1])
                return self.reply(200, {k: v for k, v in job.items() if k != "cancel"}) if job else self.reply(404, {"error": "Tarefa não encontrada."})
        return self.reply(404, {"error": "Rota desconhecida."})

    def do_POST(self):
        if not self.local() or self.headers.get("X-Local-Session") != SECRET:
            return self.reply(403, {"error": "Origem ou sessão inválida."})
        if self.headers.get("Content-Type") != "application/json":
            return self.reply(415, {"error": "Use JSON."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096:
                raise ValueError()
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError()
        except (ValueError, OSError):
            return self.reply(400, {"error": "Pedido inválido."})
        path = urlsplit(self.path).path
        with LOCK:
            if path == "/local-codex/auth":
                if AUTH["state"] == "running" or any(j["state"] not in TERMINAL for j in JOBS.values()):
                    return self.reply(409, {"error": "Há uma tarefa ou autorização em andamento."})
                AUTH.update(state="running", message="Autorize na janela oficial do ChatGPT.")
                threading.Thread(target=auth_worker, daemon=True).start()
                return self.reply(202, AUTH.copy())
            if path == "/local-codex/jobs":
                if data.get("planOnlyConfirmed") is not True:
                    return self.reply(400, {"error": "Confirme que créditos adicionais estão desativados no ChatGPT."})
                theme, model = data.get("theme"), data.get("model")
                if not isinstance(theme, str) or not 3 <= len(theme.strip()) <= 90 or not isinstance(model, str) or not 1 <= len(model) <= 120:
                    return self.reply(400, {"error": "Tema ou modelo inválido."})
                if AUTH["state"] == "running" or any(j["state"] not in TERMINAL for j in JOBS.values()):
                    return self.reply(409, {"error": "Aguarde a tarefa atual."})
                while len(JOBS) >= 12:
                    JOBS.pop(next(iter(JOBS)))
                ident = secrets.token_hex(16)
                job = {"id": ident, "state": "running", "message": "Iniciando Codex", "cancel": threading.Event()}
                JOBS[ident] = job
                threading.Thread(target=job_worker, args=(job, theme.strip(), model), daemon=True).start()
                return self.reply(202, {"id": ident})
            if path.startswith("/local-codex/jobs/") and path.endswith("/cancel"):
                job = JOBS.get(path.split("/")[-2])
                if not job:
                    return self.reply(404, {"error": "Tarefa não encontrada."})
                job["cancel"].set()
                return self.reply(202, {"state": job["state"]})
        return self.reply(404, {"error": "Rota desconhecida."})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if not (ROOT / "web/dist/studio.html").is_file():
        parser.error("Execute npm ci e npm run build dentro de web primeiro.")
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        print(f"http://127.0.0.1:{args.port}/studio.html", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            with LOCK:
                for job in JOBS.values():
                    job["cancel"].set()
            deadline = time.monotonic() + 35
            while time.monotonic() < deadline and any(j["state"] not in TERMINAL for j in JOBS.values()):
                time.sleep(.1)


if __name__ == "__main__":
    main()
