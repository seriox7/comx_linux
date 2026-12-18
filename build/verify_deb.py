#!/usr/bin/env python3
"""Read-only verification: never generate or overwrite expected checksums."""
import argparse
import hashlib
import io
from pathlib import Path, PurePosixPath
import re
import subprocess
import tarfile
import zipfile
from runtime import ROOT, LOCK, digest

def require(condition, message):
    if not condition:
        raise RuntimeError(message)

def read_archive(deb, kind):
    data = subprocess.check_output(['dpkg-deb', '--'+kind+'-tarfile', str(deb)])
    entries, content = {}, {}
    with tarfile.open(fileobj=io.BytesIO(data)) as tar:
        for member in tar:
            path = PurePosixPath(member.name)
            require(not path.is_absolute() and '..' not in path.parts, 'Unsafe package path')
            name = str(path)
            require(name not in entries, 'Duplicate package path: '+name)
            entries[name] = member
            if member.isfile():
                content[name] = tar.extractfile(member).read()
            else:
                require(member.isdir() or member.issym(), 'Unsupported entry: '+name)
    return entries, content

def verify(deb, manifest):
    require(deb.is_file(), 'Missing deb')
    expected = {}
    for line in manifest.read_text().splitlines():
        match = re.fullmatch(r'([0-9a-f]{64}) [ *](.+)', line)
        require(match is not None, 'Invalid checksum manifest line')
        require(match[2] not in expected, 'Duplicate checksum entry')
        expected[match[2]] = match[1]
    require(deb.name in expected, 'No expected SHA-256 for this filename')
    require(digest(deb) == expected[deb.name], 'SHA-256 mismatch')
    print('PASS: expected SHA-256 matches (manifest unchanged)')
    entries, contents = read_archive(deb, 'fsys')
    for name, member in entries.items():
        require(member.uid == 0 and member.gid == 0, 'Non-root package ownership: '+name)
        for parent in PurePosixPath(name).parents:
            if str(parent) != '.':
                require(str(parent) in entries and entries[str(parent)].isdir(), 'Missing directory: '+str(parent))
    require(entries['opt/comx-b7/chrome-sandbox'].mode == 0o4755, 'Incorrect chrome-sandbox mode')
    for name in ['comx', 'comx-bin', 'install.sh', 'chrome_crashpad_handler']:
        require(entries['opt/comx-b7/'+name].mode == 0o755, 'Not executable: '+name)
    launcher = entries['usr/bin/comx']
    require(launcher.issym() and launcher.linkname == '/opt/comx-b7/comx', 'Invalid launcher symlink')
    print('PASS: parent directories, root ownership, executable and sandbox modes')
    control_entries, control = read_archive(deb, 'ctrl')
    require(control_entries['postinst'].mode == 0o755, 'Postinst not executable')
    require(b'Package: comx-b7\n' in control['control'] and b'Architecture: amd64\n' in control['control'], 'Invalid metadata')
    md5 = {}
    for line in control['md5sums'].decode().splitlines():
        match = re.fullmatch(r'([0-9a-f]{32})  (.+)', line)
        require(match is not None and match[2] not in md5, 'Invalid/duplicate md5sums entry')
        md5[match[2]] = match[1]
    require(set(md5) == set(contents), 'md5sums file coverage mismatch')
    for name, data in contents.items():
        require(hashlib.md5(data).hexdigest() == md5[name], 'Per-file MD5 mismatch: '+name)
    print('PASS: all %d regular files verified against md5sums' % len(md5))
    for name in ['README.md', 'README.en.md', 'LICENSE', 'NOTICE.md', 'LICENSE-REVIEW.md']:
        require(contents.get('usr/share/doc/comx-b7/'+name) == (ROOT/name).read_bytes(), 'Missing/outdated distribution notice: '+name)
    print('PASS: bilingual documentation and project permission/attribution notices included')
    sources = {p.relative_to(ROOT/'src/resources').as_posix(): p for p in (ROOT/'src/resources').rglob('*') if p.is_file()}
    packaged = {name.removeprefix('opt/comx-b7/resources/'): data for name, data in contents.items() if name.startswith('opt/comx-b7/resources/')}
    require(set(packaged) == set(sources), 'Resources file coverage differs from source')
    for name, path in sources.items():
        require(packaged[name] == path.read_bytes(), 'Source mismatch: '+name)
    for name in ['index.html', 'app.js']:
        text = packaged['app/renderer/'+name].decode()
        require('navRelay' not in text and '超性价比中转' not in text, 'Advertisement entry remains')
    print('PASS: resources match source; relay advertisement entry absent')
    archive = ROOT/'.cache'/LOCK['filename']
    require(archive.is_file() and digest(archive) == LOCK['sha256'], 'Fetch pinned runtime before verifying')
    with zipfile.ZipFile(archive) as z:
        for info in z.infolist():
            if info.is_dir() or info.filename == 'resources/default_app.asar':
                continue
            filename = 'comx-bin' if info.filename == 'electron' else info.filename
            require(contents.get('opt/comx-b7/'+filename) == z.read(info), 'Runtime differs from upstream: '+filename)
    require('opt/comx-b7/LICENSE' in contents and 'opt/comx-b7/LICENSES.chromium.html' in contents, 'Runtime licenses missing')
    print('PASS: runtime and notices match pinned official Electron archive')

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('deb', nargs='?', default=str(ROOT/'dist/comx-b7_1.0.0-2_amd64.deb'))
    parser.add_argument('--checksums', type=Path)
    args = parser.parse_args()
    deb = Path(args.deb).resolve()
    try:
        verify(deb, args.checksums or deb.parent/'SHA256SUMS.txt')
    except (RuntimeError, OSError, KeyError) as error:
        raise SystemExit('FAIL: '+str(error))
