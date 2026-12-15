"""Start the Worker with `wrangler dev`, hit it a few times, then stop it.

Checks: chart and search work, CORS only echoes our own origins, junk is refused.
Run from the repo root: python3 scripts/worker-local-check.py
"""
import json
import subprocess
import time
import urllib.error
import urllib.request

PORT = 8799
BASE = f"http://127.0.0.1:{PORT}"

proc = subprocess.Popen(
    ["npx", "--yes", "wrangler@latest", "dev", "--port", str(PORT), "--ip", "127.0.0.1"],
    cwd="worker",
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
)


def get(path, origin="https://mik3qiao.github.io"):
    req = urllib.request.Request(BASE + path, headers={"Origin": origin})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.headers.get("Access-Control-Allow-Origin"), r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("Access-Control-Allow-Origin"), e.read()


try:
    for _ in range(60):
        try:
            urllib.request.urlopen(BASE + "/nope", timeout=2)
        except urllib.error.HTTPError:
            break
        except Exception:
            time.sleep(1)
    else:
        raise SystemExit("worker did not start")

    s, o, b = get("/chart?symbol=VFV.TO&from=1600000000")
    r = json.loads(b)["chart"]["result"][0]
    print("chart", s, o, r["meta"]["symbol"], len(r["timestamp"]), "days")

    s, o, b = get("/search?q=shopify")
    print("search", s, o, [q["symbol"] for q in json.loads(b)["quotes"]][:4])

    s, o, _ = get("/chart?symbol=VFV.TO&from=1600000000", origin="https://evil.example")
    print("other origin gets CORS for", o)

    print("bad symbol", get("/chart?symbol=../../x")[0], "| unknown path", get("/v8/finance/chart/AAPL")[0])
finally:
    proc.terminate()
    proc.wait(timeout=20)
