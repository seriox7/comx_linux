#!/usr/bin/env python3
"""Build a Debian package from source resources and a pinned public runtime."""
import argparse
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile
import zipfile
from runtime import ROOT, LOCK, digest, runtime

VERSION = '1.0.0-2'
NAME = f'comx-b7_{VERSION}_amd64.deb'

def build(output, runtime_input=None):
    archive = runtime(runtime_input)
    epoch = int(os.environ.get('SOURCE_DATE_EPOCH', LOCK['source_date_epoch']))
    with tempfile.TemporaryDirectory(prefix='comx-build-') as temp:
        stage = Path(temp) / 'root'
        app = stage / 'opt/comx-b7'
        app.mkdir(parents=True)
        with zipfile.ZipFile(archive) as z:
            for entry in z.infolist():
                rel = Path(entry.filename)
                if rel.is_absolute() or '..' in rel.parts:
                    raise RuntimeError('Unsafe runtime archive path')
                z.extract(entry, app)
                p = app / rel
                if p.is_file():
                    p.chmod(0o755 if (entry.external_attr >> 16) & 0o111 else 0o644)
        (app / 'resources/default_app.asar').unlink(missing_ok=True)
        (app / 'electron').rename(app / 'comx-bin')
        shutil.copytree(ROOT / 'src/resources', app / 'resources', dirs_exist_ok=True)
        for n in ['comx', 'install.sh']:
            shutil.copyfile(ROOT / 'linux' / n, app / n)
            (app / n).chmod(0o755)
        (app / 'chrome-sandbox').chmod(0o4755)
        for rel in ['usr/bin', 'usr/share/applications', 'usr/share/icons/hicolor/256x256/apps', 'usr/share/doc/comx-b7', 'DEBIAN']:
            (stage / rel).mkdir(parents=True, exist_ok=True)
        (stage / 'usr/bin/comx').symlink_to('/opt/comx-b7/comx')
        shutil.copyfile(ROOT / 'linux/comx-b7.desktop', stage / 'usr/share/applications/comx-b7.desktop')
        shutil.copyfile(app / 'resources/icon.png', stage / 'usr/share/icons/hicolor/256x256/apps/comx-b7.png')
        docs = stage / 'usr/share/doc/comx-b7'
        for name in ['README.md', 'README.en.md', 'LICENSE', 'NOTICE.md', 'LICENSE-REVIEW.md']:
            shutil.copyfile(ROOT / name, docs / name)
        (docs / 'copyright').write_text('Unofficial Ubuntu/Linux adaptation: the maintainer reports publication permission from original author Rain for the console and Codex ARMOR.\nSee LICENSE, NOTICE.md and LICENSE-REVIEW.md in /usr/share/doc/comx-b7; no project-wide MIT license is granted.\nElectron and third-party notices remain in /opt/comx-b7/LICENSE, LICENSES.chromium.html and resources.\n')
        files = sorted(p for p in stage.rglob('*') if p.is_file() and not p.is_symlink() and 'DEBIAN' not in p.relative_to(stage).parts)
        # Debian installed-size accounting uses per-file 1 KiB rounding.
        kb = sum((p.stat().st_size + 1023) // 1024 for p in files)
        control = f'''Package: comx-b7
Version: {VERSION}
Section: utils
Priority: optional
Architecture: amd64
Maintainer: Comx Port <comx@localhost>
Depends: libgtk-3-0, libnss3, libxss1, libxtst6, libnotify4, libsecret-1-0, libatspi2.0-0, libasound2 | libasound2t64, xdg-utils
Installed-Size: {kb}
Description: Comx B7 control panel for DSH Desktop (Ubuntu Linux port)
 Unofficial Ubuntu adaptation of the local Comx control panel.
'''
        (stage / 'DEBIAN/control').write_text(control)
        (stage / 'DEBIAN/postinst').write_text('#!/bin/sh\nset -e\nif command -v update-desktop-database >/dev/null 2>&1; then\n  update-desktop-database -q /usr/share/applications || true\nfi\n')
        (stage / 'DEBIAN/postinst').chmod(0o755)
        (stage / 'DEBIAN/md5sums').write_text(''.join(f'{digest(p, "md5")}  {p.relative_to(stage).as_posix()}\n' for p in files))
        for p in [stage, *stage.rglob('*')]:
            if p.is_dir():
                p.chmod(0o755)
            elif not p.is_symlink() and p not in [app/'comx', app/'comx-bin', app/'chrome-sandbox', app/'chrome_crashpad_handler', app/'install.sh', stage/'DEBIAN/postinst']:
                p.chmod(0o644)
            os.utime(p, (epoch, epoch), follow_symlinks=False)
        output = Path(output).resolve()
        output.parent.mkdir(parents=True, exist_ok=True)
        env = {**os.environ, 'SOURCE_DATE_EPOCH': str(epoch), 'LC_ALL': 'C', 'TZ': 'UTC'}
        subprocess.run(['dpkg-deb', '--root-owner-group', '-Zxz', '-z6', '--threads-max=1', '--build', str(stage), str(output)], env=env, check=True)
    print('Built:', output)
    return output

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('output', nargs='?', default=str(ROOT / 'dist' / NAME))
    parser.add_argument('--runtime', help='Verified upstream Electron zip; copied to ignored .cache')
    args = parser.parse_args()
    build(args.output, args.runtime)
