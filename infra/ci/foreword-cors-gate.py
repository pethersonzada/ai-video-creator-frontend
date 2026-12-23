#!/usr/bin/env python3
"""Read-only production CORS release gate for both Foreword browser origins."""
import json
import sys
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


def main():
    results = {}
    for origin in ORIGINS:
        results[origin] = {}
        for name, path, method, headers in CHECKS:
            try:
                results[origin][name] = probe(origin, path, method, headers)
            except (OSError, ValueError) as error:
                results[origin][name] = {"error": type(error).__name__, "allowed": False}
    print(json.dumps(results, indent=2))
    if not all(result["allowed"] for checks in results.values() for result in checks.values()):
        print("BLOCKED: do not switch production traffic or remove the legacy domain", file=sys.stderr)
        return 1
    print("PASS: both Foreword origins permit required production API preflights")
    return 0


if __name__ == "__main__":
    sys.exit(main())
