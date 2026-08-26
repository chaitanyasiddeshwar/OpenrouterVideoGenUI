"""Validate OPENROUTER_API_KEY from .env WITHOUT exposing it.

Loads .env into os.environ, calls GET /api/v1/key, prints only
non-sensitive metadata. The key value is never printed or written anywhere.
"""
import json
import os
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
env_path = os.path.join(ROOT, ".env")

# --- load .env into environment (indirect access only) ---
loaded = False
if os.path.exists(env_path):
    with open(env_path) as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, _, v = line.partition("=")
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            os.environ.setdefault(k, v)
            loaded = True

CANDIDATE_VARS = ["OPENROUTER_API_KEY", "OPENAI_API_KEY"]


def try_key(key: str):
    """Return metadata dict if key authenticates with OpenRouter, else None."""
    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/key",
        headers={"Authorization": f"Bearer {key}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode()).get("data", {}), None
    except urllib.error.HTTPError as e:
        return None, f"HTTP {e.code} {e.reason}"
    except Exception as e:
        return None, str(e)


def mask(k: str):
    return f"length={len(k)}, starts '{k[:7]}...', ends '...{k[-4:]}'" if k else "(empty)"


found = None
for var in CANDIDATE_VARS:
    cand = os.environ.get(var, "")
    print(f"Testing ${var}: {mask(cand)}")
    if not cand:
        continue
    data, err = try_key(cand)
    if data is not None:
        found = (var, data)
        break
    print(f"  -> rejected by OpenRouter ({err})")

if not found:
    print("FAIL: no working OpenRouter key among:", CANDIDATE_VARS)
    sys.exit(1)

var, data = found
print(f"API call OK (200) using ${var}.")

print("  label:        ", data.get("label"))
print("  usage ($):    ", data.get("usage"))
print("  limit ($):    ", data.get("limit"), "(null = unlimited)")
print("  is_free_tier: ", data.get("is_free_tier"))
