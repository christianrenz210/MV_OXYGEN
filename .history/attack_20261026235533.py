"""The attacker's script, scaled down (20 requests): what does a script see now?"""
import time, urllib.request, urllib.error
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

URL = 'https://eduaid.pages.dev/http://triple-a-wifi.vercel.app/'
TOTAL, CONCURRENCY = 2000, 10


def hit(_):
    req = urllib.request.Request(URL, headers={'User-Agent': 'python-requests/2.34.2', 'Accept': '*/*'})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, r.headers.get('X-Vercel-Error'), r.read(60)
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get('X-Vercel-Error'), e.read(60)
    except Exception as e:
        return type(e).__name__, None, b''


print(f'Testing: {URL}\nRequests: {TOTAL}\nConcurrency: {CONCURRENCY}\nStarting...')
start = time.time()
with ThreadPoolExecutor(CONCURRENCY) as pool:
    results = list(pool.map(hit, range(TOTAL)))
elapsed = time.time() - start
print(f'\nResults:\nTotal requests: {TOTAL}\nElapsed: {elapsed:.2f}s\nRequests/sec: {TOTAL / elapsed:.2f}')
print('Responses:', Counter(r[0] for r in results))
print('X-Vercel-Error:', Counter(r[1] for r in results))
print('Body starts:', results[0][2].decode(errors='replace').splitlines()[0])
