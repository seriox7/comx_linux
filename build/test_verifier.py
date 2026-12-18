#!/usr/bin/env python3
"""Exercise rejection paths using independently corrupted package fixtures."""
import contextlib
import io
from pathlib import Path
import tarfile
import tempfile
from runtime import ROOT, digest, runtime
from verify_deb import verify

def rejected(deb, manifest, message):
    before = manifest.read_bytes()
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            verify(deb, manifest)
    except RuntimeError as e:
        assert message in str(e), str(e)
    else:
        raise AssertionError('Corruption was accepted')
    assert manifest.read_bytes() == before, 'Verifier modified expected checksums'

source = ROOT/'dist/comx-b7_1.0.0-2_amd64.deb'
with tempfile.TemporaryDirectory(prefix='comx-negative-') as tmp:
    root = Path(tmp)
    bad = root/source.name
    data = bytearray(source.read_bytes())
    data[-1] ^= 1
    bad.write_bytes(data)
    manifest = root/'SHA256SUMS.txt'
    manifest.write_bytes((source.parent/'SHA256SUMS.txt').read_bytes())
    rejected(bad, manifest, 'SHA-256 mismatch')
    print('PASS: corrupted deb rejected; expected manifest unchanged')
    # Replace one control MD5 digest while leaving the data archive untouched.
    original = source.read_bytes()
    result = bytearray(original[:8])
    pos = 8
    while pos < len(original):
        header = original[pos:pos+60]
        size = int(header[48:58])
        name = header[:16].decode().strip().rstrip('/')
        payload = original[pos+60:pos+60+size]
        if name.startswith('control.tar'):
            buffer = io.BytesIO()
            with tarfile.open(fileobj=io.BytesIO(payload)) as old, tarfile.open(fileobj=buffer,mode='w:xz') as new:
                for member in old:
                    content = old.extractfile(member).read() if member.isfile() else None
                    if Path(member.name).name=='md5sums':
                        content = b'0'*32 + content[32:]
                        member.size = len(content)
                    new.addfile(member, io.BytesIO(content) if content is not None else None)
            payload = buffer.getvalue()
            header = b'control.tar.xz  '+header[16:48]+f'{len(payload):<10}'.encode()+header[58:60]
        result.extend(header)
        result.extend(payload)
        if len(payload)%2: result.extend(b'\n')
        pos += 60+size+(size%2)
    bad.write_bytes(result)
    manifest.write_text(f'{digest(bad)}  {bad.name}\n')
    rejected(bad, manifest, 'Per-file MD5 mismatch')
    print('PASS: incorrect per-file MD5 rejected despite matching outer SHA-256')
    wrong = root/'runtime.zip'; wrong.write_bytes(b'wrong runtime')
    try:
        runtime(wrong)
    except RuntimeError:
        print('PASS: incorrect runtime dependency rejected')
    else:
        raise AssertionError('Invalid runtime accepted')
