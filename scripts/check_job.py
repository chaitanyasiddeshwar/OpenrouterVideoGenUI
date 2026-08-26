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
job_id = "qx5XIMzlzHowxzdDhwY3"

req = urllib.request.Request(
    f"https://openrouter.ai/api/v1/videos/{job_id}",
    headers={"Authorization": f"Bearer {key}"},
)

try:
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read().decode())
        print("Upstream poll response:")
        print(json.dumps(data, indent=2))
except Exception as e:
    print("Upstream poll error:", e)
