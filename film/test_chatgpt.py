from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import tempfile
import time
import unittest
from urllib.parse import parse_qs, urlencode, urlparse
from unittest.mock import patch

from cryptography.hazmat.primitives.asymmetric import rsa
import httpx
import jwt

from film.chatgpt import catalog, plan, read_stream
from film.chatgpt_auth import (
    DYNAMIC, ISSUER, PLAN_SCOPES, RESOURCE, TOKEN,
    PlanError, Store, access, attempt, browser_authorization, logout, note_usage, validate_callback, verify_id,
)


class SignInTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = Store(folder.name)
        with self.store.change() as state:
            state["active"] = "test-account"
            state["accounts"]["test-account"] = {
                "client_id": "oaiapp_test", "subject": "user1",
                "access_token": "previous", "refresh_token": "rotate",
                "expires_at": time.time() - 1, "scopes": list(PLAN_SCOPES),
            }

    def client(self, handler):
        client = httpx.Client(transport=httpx.MockTransport(handler))
        self.addCleanup(client.close)
        return client

    def test_callback_checks_state_and_id_and_rejects_duplicates(self):
        redirect = "http://127.0.0.1:34031/auth/callback"
        url, state, nonce, verifier = attempt("urn:uuid:test", redirect)
        args = parse_qs(urlparse(url).query)
        self.assertEqual(args["client_id"], [DYNAMIC])
        self.assertEqual(args["redirect_uri"], [redirect])
        self.assertEqual(args["code_challenge_method"], ["S256"])
        self.assertNotEqual(args["code_challenge"], [verifier])
        self.assertEqual(args["nonce"], [nonce])
        self.assertEqual(validate_callback(f"state={state}&code=ok&client_id=oaiapp_123", state, None),
                         ("ok", "oaiapp_123"))
        bad = ["state=oops&code=ok", f"state={state}&state=dup&code=ok",
               f"state={state}&code=ok&client_id=dynamic_agent_client",
               f"state={state}&code=ok&client_id=wrong", f"state={state}&error=access_denied"]
        for query in bad:
            with self.assertRaises(PlanError):
                validate_callback(query, state, {"client_id": "oaiapp_123"})

    def test_real_loopback_callback_keeps_the_code_out_of_the_redirect(self):
        with ThreadPoolExecutor(1) as pool:
            completed = []

            def open_browser(url):
                args = parse_qs(urlparse(url).query)
                callback = args["redirect_uri"][0]

                def deliver():
                    query = urlencode({"state": args["state"][0], "code": "test-code",
                                       "client_id": "oaiapp_local"})
                    return httpx.get(f"{callback}?{query}", follow_redirects=True, trust_env=False)

                completed.append(pool.submit(deliver))
                return True

            with patch("film.chatgpt_auth.webbrowser.open", side_effect=open_browser):
                code, client, *_ = browser_authorization("urn:uuid:test")
            response = completed[0].result(timeout=6)
        self.assertEqual((code, client), ("test-code", "oaiapp_local"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.url.path, "/done")
        self.assertEqual(response.url.query, b"")

    def test_logout_revokes_and_keeps_the_registration_selected(self):
        endpoint = ISSUER + "/api/accounts/oauth/revoke"

        def transport(request):
            if request.method == "GET":
                return httpx.Response(200, json={"issuer": ISSUER, "revocation_endpoint": endpoint})
            self.assertEqual(str(request.url), endpoint)
            self.assertEqual(parse_qs(request.content.decode())["token"], ["rotate"])
            return httpx.Response(200)

        self.assertTrue(logout(self.store, self.client(transport)))
        with self.store.change() as state:
            self.assertEqual(state["active"], "test-account")
            self.assertEqual(state["accounts"]["test-account"]["client_id"], "oaiapp_test")
            self.assertNotIn("refresh_token", state["accounts"]["test-account"])

    def test_id_token_is_verified_using_provider_keys_and_nonce(self):
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(key.public_key()))
        jwk["kid"] = "test-key"
        uri = ISSUER + "/.well-known/jwks.json"

        def transport(request):
            if str(request.url) == uri:
                return httpx.Response(200, json={"keys": [jwk]})
            return httpx.Response(200, json={"issuer": ISSUER, "jwks_uri": uri})

        client = self.client(transport)
        token = jwt.encode({"iss": ISSUER, "aud": "oaiapp_test", "sub": "user1", "nonce": "fresh",
                            "exp": time.time() + 45}, key, algorithm="RS256", headers={"kid": "test-key"})
        self.assertEqual(verify_id(client, token, "oaiapp_test", "fresh")["sub"], "user1")
        with self.assertRaises(PlanError):
            verify_id(client, token, "oaiapp_other", "fresh")
        with self.assertRaises(PlanError):
            verify_id(client, token, "oaiapp_test", "wrong")

    def test_concurrent_refresh_rotates_once_and_retains_scopes(self):
        requests = []

        def transport(request):
            requests.append(request)
            self.assertEqual(str(request.url), TOKEN)
            fields = parse_qs(request.content.decode())
            self.assertEqual(fields["refresh_token"], ["rotate"])
            self.assertEqual(fields["resource"], [RESOURCE])
            self.assertNotIn("scope", fields)
            return httpx.Response(200, json={"access_token": "next", "refresh_token": "rotated",
                                             "expires_in": 3600})

        client = self.client(transport)
        with ThreadPoolExecutor(2) as executor:
            self.assertEqual(list(executor.map(lambda _: access(self.store, client)[1], range(2))),
                             ["next", "next"])
        self.assertEqual(len(requests), 1)
        with self.store.change() as state:
            self.assertEqual(state["accounts"]["test-account"]["refresh_token"], "rotated")

    def test_terminal_refresh_clears_only_tokens_and_preserves_registration(self):
        client = self.client(lambda _request: httpx.Response(400, json={"error": "invalid_grant"}))
        with self.assertRaisesRegex(PlanError, "Continue with ChatGPT"):
            access(self.store, client)
        with self.store.change() as state:
            self.assertEqual(state["accounts"]["test-account"]["client_id"], "oaiapp_test")
            self.assertNotIn("refresh_token", state["accounts"]["test-account"])

    def test_missing_scope_and_quota_block_requests(self):
        client = self.client(lambda _request: self.fail("Unexpected network call"))
        with self.store.change() as state:
            account = state["accounts"]["test-account"]
            account["scopes"] = ["openid"]
            account["expires_at"] = time.time() + 3600
        with self.assertRaisesRegex(PlanError, "sem permissão"):
            access(self.store, client)
        with self.store.change() as state:
            state["accounts"]["test-account"]["scopes"] = list(PLAN_SCOPES)
        note_usage(self.store, "test-account", "previous",
                   PlanError("subscription_sharing_usage_limit_exceeded"))
        with self.assertRaisesRegex(PlanError, "Limite"):
            access(self.store, client)
        self.assertEqual(access(self.store, client, retry_limit=True)[1], "previous")
        note_usage(self.store, "test-account", "previous", PlanError("subscription_sharing_user_not_eligible"))
        with self.assertRaisesRegex(PlanError, "inelegível"):
            access(self.store, client, retry_limit=True)

    def test_official_requests_only_and_checked_storyboard(self):
        board = json.loads(Path("web/studio/deep-signal.json").read_text(encoding="utf-8"))
        for scene in board["scenes"]:
            scene.pop("blocking", None)

        def transport(request):
            self.assertEqual(request.headers["authorization"], "Bearer oauth-test")
            if request.method == "GET":
                self.assertEqual(str(request.url), f"{RESOURCE}/models")
                return httpx.Response(200, json={"models": [
                    {"visibility": "list", "slug": "fixture", "display_name": "Fixture"},
                    {"visibility": "hidden", "slug": "hidden"}]})
            self.assertEqual(str(request.url), f"{RESOURCE}/responses")
            body = json.loads(request.content)
            self.assertEqual(set(body), {"model", "stream", "store", "instructions", "input"})
            self.assertEqual((body["stream"], body["store"]), (True, False))
            events = [{"type": "response.output_text.delta", "delta": json.dumps(board)},
                      {"type": "response.completed", "response": {"status": "completed"}}]
            return httpx.Response(200, text="".join(f"data: {json.dumps(e)}\n\n" for e in events))

        client = self.client(transport)
        self.assertEqual(catalog(client, "oauth-test"), {"fixture": "Fixture"})
        self.assertEqual(plan(client, "oauth-test", "fixture", "cidade no abismo"), board)

    def test_in_stream_quota_and_incomplete_output(self):
        response = httpx.Response(200, text='data: {"type":"response.failed","response":{"error":'
                                  '{"code":"subscription_sharing_usage_limit_exceeded"}}}\n\n')
        with self.assertRaisesRegex(PlanError, "Limite"):
            read_stream(response)
        with self.assertRaisesRegex(PlanError, "não terminou"):
            read_stream(httpx.Response(200, text='data: {"type":"response.output_text.delta","delta":"{}"}\n\n'))


if __name__ == "__main__":
    unittest.main()
