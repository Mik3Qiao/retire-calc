"""Run `wrangler deploy` in a pseudo-terminal and answer its one-time prompts.

The first deploy on a new Cloudflare account asks whether to register a
workers.dev subdomain and what to call it. Usage:
    python3 scripts/deploy-worker.py <subdomain>
"""
import os
import pty
import re
import select
import sys
import time

subdomain = sys.argv[1] if len(sys.argv) > 1 else "mik3qiao"
os.chdir(os.path.join(os.path.dirname(__file__), "..", "worker"))

pid, fd = pty.fork()
if pid == 0:
    os.execvp("npx", ["npx", "--yes", "wrangler@latest", "deploy"])

buf = ""
answered = set()
deadline = time.time() + 240
ansi = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
while time.time() < deadline:
    r, _, _ = select.select([fd], [], [], 1)
    if not r:
        continue
    try:
        chunk = os.read(fd, 4096).decode(errors="replace")
    except OSError:
        break
    if not chunk:
        break
    sys.stdout.write(ansi.sub("", chunk))
    sys.stdout.flush()
    buf = (buf + ansi.sub("", chunk))[-2000:]
    low = buf.lower()
    if "register a workers.dev subdomain now" in low and "yes" not in answered:
        os.write(fd, b"y\r")
        answered.add("yes")
        buf = ""
    elif "what would you like your workers.dev subdomain to be" in low and "name" not in answered:
        os.write(fd, subdomain.encode() + b"\r")
        answered.add("name")
        buf = ""
    elif re.search(r"(is that correct|continue)\?", low) and "confirm" not in answered and "name" in answered:
        os.write(fd, b"y\r")
        answered.add("confirm")
        buf = ""

_, status = os.waitpid(pid, 0)
sys.exit(os.waitstatus_to_exitcode(status))
