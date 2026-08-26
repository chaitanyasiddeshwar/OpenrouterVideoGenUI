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

def get_tokens_per_sec(res):
    r = (res or "720p").lower()
    if "480p" in r: return 10000
    if "720p" in r: return 22000
    if "1080p" in r or "1k" in r: return 49000
    if "2k" in r: return 90000
    if "4k" in r: return 195000
    return 22000

def estimate_py(skus, duration, res, audio=True, i2v=False, ref_count=0):
    if not skus: return None
    res = (res or "720p").lower()
    rate = None
    label = ""
    
    # 1. Image-to-video / Text-to-video specific
    if i2v:
        if "1080p" in res and "image_to_video_duration_seconds_1080p" in skus:
            rate = float(skus["image_to_video_duration_seconds_1080p"])
            label = f"${rate}/s (1080p i2v)"
        elif "720p" in res and "image_to_video_duration_seconds_720p" in skus:
            rate = float(skus["image_to_video_duration_seconds_720p"])
            label = f"${rate}/s (720p i2v)"
    else:
        if "1080p" in res and "text_to_video_duration_seconds_1080p" in skus:
            rate = float(skus["text_to_video_duration_seconds_1080p"])
            label = f"${rate}/s (1080p t2v)"
        elif "720p" in res and "text_to_video_duration_seconds_720p" in skus:
            rate = float(skus["text_to_video_duration_seconds_720p"])
            label = f"${rate}/s (720p t2v)"
        elif "480p" in res and "text_to_video_duration_seconds_480p" in skus:
            rate = float(skus["text_to_video_duration_seconds_480p"])
            label = f"${rate}/s (480p t2v)"

    # 2. Audio + resolution specific (Veo etc.)
    if rate is None:
        if audio:
            if "4k" in res and "duration_seconds_with_audio_4k" in skus:
                rate = float(skus["duration_seconds_with_audio_4k"])
                label = f"${rate}/s (4K w/ audio)"
            elif "720p" in res and "duration_seconds_with_audio_720p" in skus:
                rate = float(skus["duration_seconds_with_audio_720p"])
                label = f"${rate}/s (720p w/ audio)"
            elif "duration_seconds_with_audio" in skus:
                rate = float(skus["duration_seconds_with_audio"])
                label = f"${rate}/s (w/ audio)"
        else:
            if "4k" in res and "duration_seconds_without_audio_4k" in skus:
                rate = float(skus["duration_seconds_without_audio_4k"])
                label = f"${rate}/s (4K no audio)"
            elif "720p" in res and "duration_seconds_without_audio_720p" in skus:
                rate = float(skus["duration_seconds_without_audio_720p"])
                label = f"${rate}/s (720p no audio)"
            elif "duration_seconds_without_audio" in skus:
                rate = float(skus["duration_seconds_without_audio"])
                label = f"${rate}/s (no audio)"

    # 3. Tiered USD duration SKUs
    if rate is None:
        if "1080p" in res and "duration_seconds_1080p" in skus:
            rate = float(skus["duration_seconds_1080p"])
            label = f"${rate}/s (1080p)"
        elif "720p" in res and "duration_seconds_720p" in skus:
            rate = float(skus["duration_seconds_720p"])
            label = f"${rate}/s (720p)"
        elif "480p" in res and "duration_seconds_480p" in skus:
            rate = float(skus["duration_seconds_480p"])
            label = f"${rate}/s (480p)"

    # 4. Cents per second output
    if rate is None:
        if "1080p" in res and "cents_per_video_output_second_1080p" in skus:
            c = float(skus["cents_per_video_output_second_1080p"])
            rate = c / 100
            label = f"{c}¢/s (1080p)"
        elif "720p" in res and "cents_per_video_output_second_720p" in skus:
            c = float(skus["cents_per_video_output_second_720p"])
            rate = c / 100
            label = f"{c}¢/s (720p)"
        elif "480p" in res and "cents_per_video_output_second_480p" in skus:
            c = float(skus["cents_per_video_output_second_480p"])
            rate = c / 100
            label = f"{c}¢/s (480p)"
        elif "1080p" in res and "cents_per_second_output_1080p" in skus:
            c = float(skus["cents_per_second_output_1080p"])
            rate = c / 100
            label = f"{c}¢/s (1080p)"
        elif "720p" in res and "cents_per_second_output_720p" in skus:
            c = float(skus["cents_per_second_output_720p"])
            rate = c / 100
            label = f"{c}¢/s (720p)"
        elif "cents_per_second_output" in skus:
            c = float(skus["cents_per_second_output"])
            rate = c / 100
            label = f"{c}¢/s (flat)"

    # 5. Flat duration_seconds
    if rate is None and "duration_seconds" in skus:
        rate = float(skus["duration_seconds"])
        label = f"${rate}/s (flat)"

    # 6. Tokens
    if rate is None:
        t_sec = get_tokens_per_sec(res)
        tok_key = "video_tokens"
        if i2v:
            if "4k" in res and "video_tokens_4k_with_video_input" in skus: tok_key = "video_tokens_4k_with_video_input"
            elif "1080p" in res and "video_tokens_1080p_with_video_input" in skus: tok_key = "video_tokens_1080p_with_video_input"
            elif "video_tokens_with_video_input" in skus: tok_key = "video_tokens_with_video_input"
        elif not audio and "video_tokens_without_audio" in skus:
            tok_key = "video_tokens_without_audio"
        elif "4k" in res and "video_tokens_4k" in skus:
            tok_key = "video_tokens_4k"
        elif "1080p" in res and "video_tokens_1080p" in skus:
            tok_key = "video_tokens_1080p"

        if tok_key in skus:
            tok_price = float(skus[tok_key])
            rate = tok_price * t_sec
            label = f"~${rate:.4f}/s (~{t_sec} tok/s @ ${tok_price}/tok)"

    if rate is None:
        return None

    cost = rate * duration
    if ref_count > 0:
        if "reference_images" in skus:
            cost += ref_count * float(skus["reference_images"])
        elif "cents_per_image_input" in skus:
            cost += (ref_count * float(skus["cents_per_image_input"])) / 100

    if "minimum_cents_per_generation" in skus:
        min_cost = float(skus["minimum_cents_per_generation"]) / 100
        cost = max(cost, min_cost)

    return round(cost, 4), label

# Test seedance-1-5-pro 10s 1080p audio i2v
m_seedance = next(m for m in models if m["id"] == "bytedance/seedance-1-5-pro")
est_seedance = estimate_py(m_seedance["pricing_skus"], 10, "1080p", audio=True, i2v=True)
print(f"Seedance 1.5 Pro (10s, 1080p, audio, i2v): est={est_seedance}")

# Test wan-3.0 2s 480p
m_wan = next(m for m in models if m["id"] == "alibaba/wan-3.0")
est_wan = estimate_py(m_wan["pricing_skus"], 2, "480p")
print(f"Wan 3.0 (2s, 480p): est={est_wan}")

# Test flux-3-video 5s 1080p
m_flux = next(m for m in models if m["id"] == "black-forest-labs/flux-3-video")
est_flux = estimate_py(m_flux["pricing_skus"], 5, "1080p")
print(f"Flux 3 Video (5s, 1080p): est={est_flux}")

# Test veo-3.1-fast 8s 1080p audio
m_veo = next(m for m in models if m["id"] == "google/veo-3.1-fast")
est_veo = estimate_py(m_veo["pricing_skus"], 8, "1080p", audio=True)
print(f"Veo 3.1 Fast (8s, 1080p, audio): est={est_veo}")
