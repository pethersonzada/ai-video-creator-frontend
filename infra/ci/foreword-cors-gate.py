#!/usr/bin/env python3
"""Read-only release gate for the new and legacy Foreword browser origins."""
import json
import sys
import urllib.error
import urllib.request

API = "https://137-131-243-114.sslip.io/api/auth/capabilities"
ORIGINS = ("https://foreword.vercel.app", "https://ai-video-creator-pearl.vercel.app")


def probe(origin, method):
    headers = {"Origin": origin}
    if method == "OPTIONS":
        headers["Access-Control-Request-Method"] = "GET"
    request = urllib.request.Request(API, headers=headers, method=method)
    try:
        response = urllib.request.urlopen(request, timeout=12)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        allowed = response.headers.get("Access-Control-Allow-Origin")
        return {"status": response.status, "allowed": allowed == origin}


def main():
    results = {}
    for origin in ORIGINS:
        results[origin] = {}
        for method in ("OPTIONS", "GET"):
            try:
                results[origin][method] = probe(origin, method)
            except (OSError, ValueError) as error:
                results[origin][method] = {"error": type(error).__name__, "allowed": False}
    print(json.dumps(results, indent=2))
    if not all(result.get("allowed") and result.get("status") in (200, 204)
               for methods in results.values() for result in methods.values()):
        print("BLOCKED: do not switch production traffic or remove the legacy domain", file=sys.stderr)
        return 1
    print("PASS: both Foreword origins are allowed by production CORS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
