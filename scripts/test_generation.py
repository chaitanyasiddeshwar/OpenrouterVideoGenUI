import json
import time
import urllib.request

req_data = {
    "model": "alibaba/wan-3.0",
    "prompt": "A glowing blue butterfly gently flapping its wings on a flower",
    "duration": 2,
    "resolution": "480p",
    "aspect_ratio": "16:9",
}

print("Submitting job to http://127.0.0.1:8790/api/generate ...")
req = urllib.request.Request(
    "http://127.0.0.1:8790/api/generate",
    headers={"Content-Type": "application/json"},
    data=json.dumps(req_data).encode("utf-8"),
)

try:
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode())
        print("Submit response:", res)
        job_id = res["job"]["id"]
except Exception as e:
    print("Submit failed:", e)
    raise

print(f"\nTracking job {job_id} via local server /api/jobs/{job_id} ...")
t0 = time.time()
while True:
    time.sleep(3)
    elapsed = int(time.time() - t0)
    poll_req = urllib.request.Request(f"http://127.0.0.1:8790/api/jobs/{job_id}")
    with urllib.request.urlopen(poll_req) as resp:
        job = json.loads(resp.read().decode())["job"]
        status = job["status"]
        print(f"[{elapsed}s] Status: {status} | PollCount: {job.get('pollCount')} | Usage: {job.get('usage')}")
        if status == "completed":
            print("\nSUCCESS! Job completed!")
            print("Local videos:", job.get("localVideos"))
            print("Batch ID:", job.get("batchId"))
            print("Cost:", job.get("usage", {}).get("cost"))
            break
        elif status == "failed":
            print("\nJob FAILED with error:", job.get("error"))
            break
        elif status == "abandoned":
            print("\nJob was abandoned.")
            break
        if elapsed > 180:
            print("\nTimed out waiting for test job.")
            break
