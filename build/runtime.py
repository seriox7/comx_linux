"""Pinned Electron dependency; no private base deb is required."""
import hashlib
import json
from pathlib import Path
import shutil
import time
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
LOCK = json.loads((ROOT / 'build/runtime.lock.json').read_text())

def digest(path, algorithm='sha256'):
    h = hashlib.new(algorithm)
    with Path(path).open('rb') as f:
        for block in iter(lambda: f.read(1048576), b''):
            h.update(block)
    return h.hexdigest()

def runtime(source=None):
    cached = ROOT / '.cache' / LOCK['filename']
    cached.parent.mkdir(exist_ok=True)
    def valid(p):
        return p.is_file() and p.stat().st_size == LOCK['size'] and digest(p) == LOCK['sha256']
    if source:
        source = Path(source).resolve()
        if not valid(source):
            raise RuntimeError('Runtime input failed pinned SHA-256/size validation')
        if source != cached.resolve():
            shutil.copyfile(source, cached)
    if not valid(cached):
        partial = cached.with_suffix('.zip.partial')
        for attempt in range(3):
            try:
                print('Fetching pinned Electron release...', flush=True)
                with urllib.request.urlopen(LOCK['url'], timeout=30) as response, partial.open('wb') as out:
                    shutil.copyfileobj(response, out)
                if not valid(partial):
                    raise RuntimeError('Downloaded runtime failed pinned SHA-256/size validation')
                partial.replace(cached)
                break
            except Exception:
                partial.unlink(missing_ok=True)
                if attempt == 2:
                    raise RuntimeError('Runtime unavailable; check network/proxy or use --runtime FILE') from None
                time.sleep(2)
    return cached

if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('--from-file')
    args = parser.parse_args()
    print(runtime(args.from_file))
