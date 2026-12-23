"""Official local Sign in with ChatGPT OAuth client."""
import base64
from contextlib import contextmanager
import hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import stat
import tempfile
import time
from urllib.parse import parse_qs, urlencode, urlsplit
import uuid
import webbrowser

from filelock import FileLock
import jwt
from platformdirs import user_config_dir

ISSUER = "https://auth.openai.com"
AUTHORIZE = f"{ISSUER}/api/accounts/authorize"
TOKEN = f"{ISSUER}/api/accounts/oauth/token"
RESOURCE = "https://api.openai.com/v1"
USAGE = "https://chatgpt.com/settings/usage"
APP = "Foreword"
DYNAMIC = "dynamic_agent_client"
SCOPES = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"
PLAN_SCOPES = {"resource.invoke", "chatgpt.tokens.use.direct"}
TERMINAL_REFRESH = {
    "invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired",
    "refresh_token_invalidated", "refresh_token_reused",
}
CREDENTIAL_FIELDS = {"access_token", "id_token", "refresh_token", "expires_at", "scopes", "pause"}
CALLBACK = "/auth/callback"


class PlanError(Exception):
    def __init__(self, code, status=None, request_id=None, retry_after=None):
        self.code = code if isinstance(code, str) and re.fullmatch(r"[a-zA-Z0-9_]{1,90}", code) else "unknown"
        self.status = status
        self.request_id = (request_id if isinstance(request_id, str) and
                           re.fullmatch(r"[a-zA-Z0-9_-]{1,90}", request_id) else None)
        self.retry_after = retry_after
        message = {
            "local_signin_required": "Abra Continue with ChatGPT no computador que executa o app.",
            "local_timeout": "A autorização local expirou. Inicie outra tentativa.",
            "local_identity": "A identidade retornada não corresponde à conta selecionada.",
            "access_denied": "O consentimento foi recusado. O estúdio gratuito continua disponível.",
            "local_scope_required": "A conta está conectada sem permissão para usar a franquia. Autorize com login --consent.",
            "subscription_sharing_user_not_eligible": "Conta ou workspace inelegível para este uso.",
            "subscription_sharing_usage_limit_exceeded": f"Limite de uso atingido. Consulte {USAGE}.",
            "subscription_sharing_usage_unavailable": "A consulta de franquia está indisponível. Tente mais tarde.",
            "subscription_sharing_user_unavailable": "O status da conta está indisponível. Tente mais tarde.",
            "subscription_sharing_invalid_user": "O contexto da conta perdeu a validade. Verifique a conexão no ChatGPT.",
            "local_stream_interrupted": "A resposta não terminou. Nenhum storyboard foi salvo.",
            "local_network": "Falha ao conectar com a OpenAI. Confira a rede e tente mais tarde.",
        }.get(self.code, f"Falha na integração com o ChatGPT ({self.code}).")
        suffix = f" HTTP {status}." if status else ""
        suffix += f" ID da solicitação {self.request_id}." if self.request_id else ""
        super().__init__(message + suffix)


def remote_error(response):
    try:
        body = response.json()
        error = body.get("error") if isinstance(body, dict) else None
        code = error.get("code") if isinstance(error, dict) else error
    except ValueError:
        code = None
    if not code and response.status_code == 429:
        code = "subscription_sharing_usage_limit_exceeded"
    wait = response.headers.get("retry-after", "")
    retry = int(wait) if re.fullmatch(r"\d{1,6}", wait) else None
    return PlanError(code or "http_error", response.status_code, response.headers.get("x-request-id"), retry)


def checked(response):
    if not response.is_success:
        raise remote_error(response)
    return response


def atomic_json(path, payload):
    fd, name = tempfile.mkstemp(prefix=".pending-", dir=path.parent, text=True)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            json.dump(payload, file, ensure_ascii=False)
            file.flush()
            os.fsync(file.fileno())
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)


class Store:
    def __init__(self, directory=None):
        self.directory = Path(directory or user_config_dir("Foreword", appauthor=False))
        if directory is None and not self.directory.exists():
            legacy = Path(user_config_dir("AI Video Creator", appauthor=False))
            if legacy.is_dir() and not legacy.is_symlink():
                legacy_info = legacy.stat()
                if os.name != "posix" or (legacy_info.st_uid == os.getuid() and not stat.S_IMODE(legacy_info.st_mode) & 0o077):
                    self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
                    new_info = self.directory.lstat()
                    if not stat.S_ISDIR(new_info.st_mode) or (os.name == "posix" and (new_info.st_uid != os.getuid() or stat.S_IMODE(new_info.st_mode) & 0o077)):
                        raise ValueError("O diretório de credenciais deve ser privado e pertencer ao usuário.")
                    for filename in ("chatgpt.json",):
                        old = legacy / filename
                        if old.is_file() and not old.is_symlink():
                            old_info = old.stat()
                            if os.name != "posix" or (old_info.st_uid == os.getuid() and not stat.S_IMODE(old_info.st_mode) & 0o077):
                                dest = self.directory / filename
                                if not dest.exists() and not dest.is_symlink():
                                    fd, temporary = tempfile.mkstemp(prefix=".migration-", dir=self.directory)
                                    try:
                                        os.chmod(temporary, 0o600)
                                        with old.open("rb") as source, os.fdopen(fd, "wb") as target:
                                            shutil.copyfileobj(source, target)
                                            target.flush()
                                            os.fsync(target.fileno())
                                        if not dest.exists() and not dest.is_symlink():
                                            os.link(temporary, dest)
                                    finally:
                                        Path(temporary).unlink(missing_ok=True)
        self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        info = self.directory.lstat()
        if not stat.S_ISDIR(info.st_mode) or (
            os.name == "posix" and (info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) & 0o077)
        ):
            raise ValueError("O diretório de credenciais deve ser privado e pertencer ao usuário.")
        self.file = self.directory / "chatgpt.json"
        lock = self.directory / "chatgpt.lock"
        if lock.is_symlink():
            raise ValueError("Arquivo de bloqueio inválido.")
        self.lock = FileLock(lock, timeout=20, mode=0o600)

    @contextmanager
    def change(self):
        # One lock also serializes refresh across CLI processes sharing the credential file.
        with self.lock:
            if self.file.exists() or self.file.is_symlink():
                info = self.file.lstat()
                if not stat.S_ISREG(info.st_mode) or (
                    os.name == "posix" and (info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) & 0o077)
                ):
                    raise ValueError("Arquivo de credenciais inválido.")
                state = json.loads(self.file.read_text(encoding="utf-8"))
            else:
                state = {"host": f"urn:uuid:{uuid.uuid4()}", "accounts": {}, "active": None}
                atomic_json(self.file, state)
            before = json.dumps(state, ensure_ascii=False)
            try:
                yield state
            finally:
                if json.dumps(state, ensure_ascii=False) != before:
                    atomic_json(self.file, state)


def _random():
    return secrets.token_urlsafe(32)


def attempt(host, redirect, account=None, consent=False):
    state, nonce, verifier = _random(), _random(), _random()
    registered = account["client_id"] if account else DYNAMIC
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    params = {"client_id": registered, "ext_agent_host_id": host, "response_type": "code",
              "redirect_uri": redirect, "scope": SCOPES, "resource": RESOURCE,
              "state": state, "nonce": nonce, "code_challenge_method": "S256",
              "code_challenge": challenge}
    if account:
        if account.get("id_token"):
            params["id_token_hint"] = account["id_token"]
        elif account.get("email"):
            params["login_hint"] = account["email"]
        if consent:
            params["prompt"] = "consent"
    else:
        params["agent_name_hint"] = APP
    return f"{AUTHORIZE}?{urlencode(params)}", state, nonce, verifier


def validate_callback(query, state, account):
    args = parse_qs(query, max_num_fields=16)
    if any(len(values) != 1 for values in args.values()):
        raise PlanError("local_callback")
    current = {key: values[0] for key, values in args.items()}
    if not secrets.compare_digest(current.get("state", "").encode(), state.encode()):
        raise PlanError("local_state")
    if current.get("error"):
        raise PlanError(current["error"])
    issued = current.get("client_id") or (account or {}).get("client_id")
    if not current.get("code") or not issued or issued == DYNAMIC or (
        account and account["client_id"] != issued
    ):
        raise PlanError("local_callback")
    return current["code"], issued


def browser_authorization(host, account=None, consent=False):
    received = []

    class CallbackHandler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(4)

        def log_message(self, *_args):
            pass

        def do_GET(self):
            route = urlsplit(self.path)
            if route.path != CALLBACK or self.headers.get("Host") != f"127.0.0.1:{server.server_port}":
                self.send_error(404)
                return
            try:
                received.append(validate_callback(route.query, state, account))
            except (PlanError, ValueError) as error:
                if isinstance(error, PlanError) and error.code not in {"local_state", "local_callback"}:
                    received.append(error)
                self.send_error(400, "Authorization was not completed")
                return
            # Remove the authorization code from the visible browser URL.
            self.send_response(303)
            self.send_header("Location", "/done")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.end_headers()

    class Handler(CallbackHandler):
        def do_GET(self):
            if self.path != "/done":
                return super().do_GET()
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write("Retorne ao Foreword para concluir a conexão.".encode())

    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        server.timeout = .5
        redirect = f"http://127.0.0.1:{server.server_port}{CALLBACK}"
        url, state, nonce, verifier = attempt(host, redirect, account, consent)
        if not webbrowser.open(url):
            raise PlanError("local_signin_required")
        end = time.monotonic() + 180
        while not received and time.monotonic() < end:
            server.handle_request()
        if not received:
            raise PlanError("local_timeout")
        if isinstance(received[0], PlanError):
            raise received[0]
        server.handle_request()
        code, client = received[0]
        return code, client, nonce, verifier, redirect


def discovery(http):
    info = checked(http.get(f"{ISSUER}/.well-known/openid-configuration")).json()
    if info.get("issuer") != ISSUER:
        raise PlanError("local_identity")
    return info


def provider_url(value):
    parsed = urlsplit(value)
    if parsed.scheme != "https" or parsed.netloc != "auth.openai.com" or parsed.fragment or not parsed.path:
        raise PlanError("local_identity")
    return value


def verify_id(http, id_token, client, nonce):
    try:
        head = jwt.get_unverified_header(id_token)
        uri = provider_url(discovery(http)["jwks_uri"])
        keys = checked(http.get(uri)).json()["keys"]
        if head.get("alg") != "RS256" or not head.get("kid"):
            raise ValueError()
        key = next(key for key in keys if key.get("kid") == head["kid"] and key.get("kty") == "RSA")
        claims = jwt.decode(id_token, jwt.PyJWK.from_dict(key).key, algorithms=["RS256"],
                            audience=client, issuer=ISSUER, options={"require": ["sub", "exp", "nonce"]})
        if claims.get("nonce") != nonce or not claims["sub"] or (
            (isinstance(claims["aud"], list) and len(claims["aud"]) > 1 or "azp" in claims) and
            claims.get("azp") != client
        ):
            raise ValueError()
        return claims
    except (KeyError, TypeError, ValueError, StopIteration, jwt.PyJWTError) as error:
        raise PlanError("local_identity") from error


def token_fields(body, *, previous=None):
    access = body.get("access_token")
    ttl = body.get("expires_in")
    if not isinstance(access, str) or not access or not isinstance(ttl, (int, float)) or not 0 < ttl < 86400:
        raise PlanError("local_token_response")
    if str(body.get("token_type", "Bearer")).lower() != "bearer":
        raise PlanError("local_token_response")
    scopes = body.get("scope")
    if scopes is not None and not isinstance(scopes, str):
        raise PlanError("local_token_response")
    refresh = body.get("refresh_token", (previous or {}).get("refresh_token"))
    if refresh is not None and (not isinstance(refresh, str) or not refresh):
        raise PlanError("local_token_response")
    return {"access_token": access, "expires_at": time.time() + ttl, "refresh_token": refresh,
            "scopes": scopes.split() if scopes is not None else (previous or {}).get("scopes", [])}


def login(store, http, label=None, add=False, consent=False):
    with store.change() as saved:
        account = saved["accounts"].get(label or saved["active"]) if not add else None
        if label and not account:
            raise ValueError("Conta armazenada não encontrada.")
        host = saved["host"]
    code, client, nonce, verifier, redirect = browser_authorization(host, account, consent)
    body = checked(http.post(TOKEN, data={"grant_type": "authorization_code", "client_id": client,
        "code": code, "code_verifier": verifier, "redirect_uri": redirect, "resource": RESOURCE})).json()
    claims = verify_id(http, body.get("id_token"), client, nonce)
    if account and claims["sub"] != account["subject"]:
        raise PlanError("local_identity")
    label = hashlib.sha256(client.encode()).hexdigest()[:12]
    record = {"client_id": client, "subject": claims["sub"], "email": claims.get("email"),
              "id_token": body["id_token"], **token_fields(body)}
    with store.change() as saved:
        previous = saved["accounts"].get(label)
        if previous and previous["subject"] != record["subject"]:
            raise PlanError("local_identity")
        saved["accounts"][label] = record
        saved["active"] = label
    return record["email"] or label, PLAN_SCOPES.issubset(record["scopes"])


def access(store, http, retry_limit=False, stale_token=None):
    with store.change() as saved:
        label = saved["active"]
        account = saved["accounts"].get(label, {})
        if not account.get("access_token"):
            raise PlanError("local_signin_required")
        if not PLAN_SCOPES.issubset(account.get("scopes", [])):
            raise PlanError("local_scope_required")
        pause = account.get("pause")
        if pause and (pause["code"] == "subscription_sharing_user_not_eligible" or
                      not retry_limit and (pause["until"] is None or pause["until"] > time.time())):
            raise PlanError(pause["code"])
        if account["expires_at"] <= time.time() + 60 or (stale_token is not None and account["access_token"] == stale_token):
            if not account.get("refresh_token"):
                raise PlanError("local_signin_required")
            try:
                response = checked(http.post(TOKEN, data={"grant_type": "refresh_token",
                    "client_id": account["client_id"], "refresh_token": account["refresh_token"],
                    "resource": RESOURCE}))
            except PlanError as error:
                if error.code in TERMINAL_REFRESH:
                    for field in CREDENTIAL_FIELDS:
                        account.pop(field, None)
                    raise PlanError("local_signin_required", error.status, error.request_id) from error
                raise
            account.update(token_fields(response.json(), previous=account))
        if not PLAN_SCOPES.issubset(account["scopes"]):
            raise PlanError("local_scope_required")
        return label, account["access_token"]


def note_usage(store, label, token, error=None):
    with store.change() as saved:
        record = saved["accounts"].get(label, {})
        if record.get("access_token") != token:
            return
        if error and error.code in {"subscription_sharing_usage_limit_exceeded", "subscription_sharing_user_not_eligible"}:
            record["pause"] = {"code": error.code,
                               "until": time.time() + error.retry_after if error.retry_after else None}
        elif error is None:
            record.pop("pause", None)


def logout(store, http):
    confirmed = False
    with store.change() as state:
        label = state["active"]
        account = state["accounts"].get(label, {})
        if account.get("refresh_token"):
            try:
                endpoint = provider_url(discovery(http)["revocation_endpoint"])
                confirmed = checked(http.post(endpoint, data={"token": account["refresh_token"],
                    "client_id": account["client_id"], "token_type_hint": "refresh_token"})).status_code == 200
            except Exception:
                confirmed = False
        for field in CREDENTIAL_FIELDS:
            account.pop(field, None)
    return confirmed
