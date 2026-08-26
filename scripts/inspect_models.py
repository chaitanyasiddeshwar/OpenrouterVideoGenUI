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

def fetch_json(url):
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())

video_models = fetch_json("https://openrouter.ai/api/v1/videos/models").get("data", [])
for m in video_models:
    print("=" * 60)
    print(f"ID: {m.get('id')}")
    print(f"Name: {m.get('name')}")
    print(f"Description: {m.get('description')}")
    print(f"supported_resolutions: {m.get('supported_resolutions')}")
    print(f"supported_aspect_ratios: {m.get('supported_aspect_ratios')}")
    print(f"supported_durations: {m.get('supported_durations')}")
    print(f"supported_sizes: {m.get('supported_sizes')}")
    print(f"supported_frame_images: {m.get('supported_frame_images')}")
    print(f"generate_audio: {m.get('generate_audio')}")
    print(f"seed: {m.get('seed')}")
    print(f"pricing_skus: {m.get('pricing_skus')}")
    print(f"allowed_passthrough_parameters: {m.get('allowed_passthrough_parameters')}")
