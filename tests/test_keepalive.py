"""The Worker's Supabase keep-alive (worker/keepalive.js), run with Node."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

WORKER = Path(__file__).resolve().parent.parent / "worker" / "keepalive.js"
NODE = shutil.which("node")


@pytest.mark.skipif(not NODE, reason="node not installed")
def test_keepalive(tmp_path):
    mod = tmp_path / "keepalive.mjs"
    mod.write_text(WORKER.read_text())
    script = f"""
import worker, {{ ping }} from {json.dumps(str(mod))};
const calls = [];
const fakeFetch = async (url, init) => {{ calls.push({{ url, headers: init.headers }}); return {{ ok: true, status: 200 }}; }};
const env = {{ SUPABASE_URL: "https://abc.supabase.co/", SUPABASE_KEY: "sb_publishable_x" }};
const ok = await ping(env, fakeFetch);
const missing = await ping({{}}, fakeFetch);
// requests for pages go straight to the static files
const served = await worker.fetch("req", {{ ASSETS: {{ fetch: async (r) => "asset:" + r }} }});
let threw = false;
globalThis.fetch = async () => ({{ ok: false, status: 503 }});
try {{ await worker.scheduled({{}}, env, {{}}); }} catch {{ threw = true; }}
console.log(JSON.stringify({{ ok, missing, calls, served, threw }}));
"""
    out = subprocess.run([NODE, "--input-type=module", "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    r = json.loads(out.stdout.strip().splitlines()[-1])
    assert r["ok"] == {"ok": True, "status": 200}
    assert r["calls"] == [{"url": "https://abc.supabase.co/rest/v1/ref_lists?select=key&limit=1",
                           "headers": {"apikey": "sb_publishable_x", "Accept": "application/json"}}]
    assert r["missing"]["ok"] is False and "not set" in r["missing"]["note"] and len(r["calls"]) == 1
    assert r["served"] == "asset:req"
    assert r["threw"] is True          # a failed ping shows as a failed cron run in Cloudflare
