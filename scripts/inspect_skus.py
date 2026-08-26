import json
import os
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
env_path = os.path.join(ROOT, ".env")
if os.path.exists(env_path):
    with open(env_path) as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, _, v = line.partition("=")
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))

key = os.environ.get("OPENROUTER_API_KEY", "")

req = urllib.request.Request(
    "https://openrouter.ai/api/v1/videos/models",
    headers={"Authorization": f"Bearer {key}"},
)

models = json.loads(urllib.request.urlopen(req).read().decode())["data"]
for m in models:
    if "seedance" in m["id"] or "wan" in m["id"] or "veo" in m["id"] or "kling" in m["id"] or "sora" in m["id"]:
        print(f"ID: {m['id']}")
        print(f"  pricing_skus: {m.get('pricing_skus')}")
        print(f"  supported_resolutions: {m.get('supported_resolutions')}")
        print(f"  supported_durations: {m.get('supported_durations')}")
