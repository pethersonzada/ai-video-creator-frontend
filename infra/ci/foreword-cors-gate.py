#!/usr/bin/env python3
"""Read-only production CORS release gate for both Foreword browser origins."""
import json
import secrets
import sys
import urllib.parse
import urllib.error
import urllib.request

BASE = "https://137-131-243-114.sslip.io"
ORIGINS = ("https://foreword.vercel.app", "https://ai-video-creator-pearl.vercel.app")
# Verify browser preflights for authenticated API traffic without sending credentials.
CHECKS = (
    ("GET capabilities", "/api/auth/capabilities", "GET", ()),
    ("POST Google OAuth", "/api/auth/google/start", "POST", ("content-type",)),
    ("POST projects", "/api/projects", "POST", ("authorization", "content-type")),
)


def probe(origin, path, method, headers):
    request = urllib.request.Request(
        BASE + path,
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": method,
            **({"Access-Control-Request-Headers": ",".join(headers)} if headers else {}),
        },
        method="OPTIONS",
    )
    try:
        response = urllib.request.urlopen(request, timeout=12)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        allow_origin = response.headers.get("Access-Control-Allow-Origin")
        allow_methods = {item.strip().upper() for item in response.headers.get("Access-Control-Allow-Methods", "").split(",")}
        allow_headers = {item.strip().lower() for item in response.headers.get("Access-Control-Allow-Headers", "").split(",")}
        return {
            "status": response.status,
            "allowed": response.status in (200, 204) and allow_origin == origin
                       and method in allow_methods and set(headers).issubset(allow_headers),
        }


def oauth_redirect():
    """Inspect a disposable OAuth start; never print the authorization URL or state."""
    request = urllib.request.Request(
        BASE + "/api/auth/google/start",
        data=json.dumps({"browser": secrets.token_hex(32)}).encode(),
        headers={"Content-Type": "application/json", "Origin": "https://foreword.vercel.app"},
        method="POST",
    )
    try:
        response = urllib.request.urlopen(request, timeout=12)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        if response.status != 200:
            return {"status": response.status, "redirect_correct": False}
        payload = json.load(response)
        parsed = urllib.parse.urlsplit(payload.get("url", ""))
        query = urllib.parse.parse_qs(parsed.query)
        correct = query.get("redirect_uri") == ["https://foreword.vercel.app/oauth-google.html"]
        return {"status": response.status, "redirect_correct": correct}


def main():
    results = {}
    for origin in ORIGINS:
        results[origin] = {}
        for name, path, method, headers in CHECKS:
            try:
                results[origin][name] = probe(origin, path, method, headers)
            except (OSError, ValueError) as error:
                results[origin][name] = {"error": type(error).__name__, "allowed": False}
    try:
        results["google_oauth_redirect"] = oauth_redirect()
    except (OSError, ValueError, TypeError) as error:
        results["google_oauth_redirect"] = {"error": type(error).__name__, "redirect_correct": False}
    print(json.dumps(results, indent=2))
    cors_ok = all(result["allowed"] for origin in ORIGINS for result in results[origin].values())
    if not cors_ok or not results["google_oauth_redirect"].get("redirect_correct"):

        print("BLOCKED: production CORS or Google OAuth redirect not ready; preserve legacy domain", file=sys.stderr)
        return 1
    print("PASS: both origins permit API preflights and Google OAuth uses Foreword callback")
    return 0


if __name__ == "__main__":
    sys.exit(main())
