import json
import urllib.request

r = json.loads(urllib.request.urlopen("http://127.0.0.1:8790/api/status").read().decode())
print("Status:", r)

jobs = json.loads(urllib.request.urlopen("http://127.0.0.1:8790/api/jobs").read().decode())["jobs"]
print(f"Total jobs in server: {len(jobs)}")
for j in jobs:
    print(f"Job {j['id']}: status={j['status']}, model={j['model']}, localVideos={len(j.get('localVideos') or [])}")
