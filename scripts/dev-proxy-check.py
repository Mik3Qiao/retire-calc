"""Start `vite` dev server, hit the /yq relay, then stop it.

Run from the repo root: python3 scripts/dev-proxy-check.py
"""
import json
import subprocess
import time
import urllib.error
import urllib.request

PORT = 5199
BASE = f"http://127.0.0.1:{PORT}"

proc = subprocess.Popen(
    ["npx", "vite", "--port", str(PORT), "--host", "127.0.0.1", "--strictPort"],
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
)


def get(path):
    with urllib.request.urlopen(BASE + path, timeout=30) as r:
        return json.loads(r.read())


try:
    for _ in range(40):
        try:
            urllib.request.urlopen(BASE + "/backtest.html", timeout=2)
            break
        except Exception:
            time.sleep(0.5)
    else:
        raise SystemExit("vite did not start")

    for q in ["apple", "shop", "vfv"]:
        quotes = get(f"/yq/search?q={q}")["quotes"]
        print("search", q, "->", [(x["symbol"], x.get("quoteType")) for x in quotes][:5])

    r = get("/yq/chart?symbol=VFV.TO&from=1700000000")["chart"]["result"][0]
    print("chart VFV.TO", r["meta"]["currency"], len(r["timestamp"]), "days")
finally:
    proc.terminate()
    proc.wait(timeout=20)
