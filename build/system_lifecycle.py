#!/usr/bin/env python3
"""Explicit opt-in real apt lifecycle test; restores installed app afterward."""
import argparse
import hashlib
import json
import os
import signal
from pathlib import Path
import pwd
import shutil
import subprocess
import time

ROOT = Path(__file__).resolve().parent.parent
DEB = ROOT/'dist/comx-b7_1.0.0-2_amd64.deb'
RESULT = ROOT/'test-results/system-lifecycle'

def fingerprint(home):
    candidates = [home/'.codex/config.toml', home/'.codex/hooks.json', home/'.codex/AGENTS.md']
    candidates += list((home/'.dsh/profiles').glob('*/package.json'))
    candidates += list((home/'.dsh/profiles').glob('*/cordis*.yml'))
    return {str(p): hashlib.sha256(p.read_bytes()).hexdigest() for p in candidates if p.is_file()}

def run(command, logfile, **kwargs):
    print('Running:', logfile, flush=True)
    with (RESULT/logfile).open('w') as out:
        result = subprocess.run(command, stdout=out, stderr=subprocess.STDOUT, **kwargs)
    if result.returncode:
        raise RuntimeError(logfile+' failed; inspect local log')

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--execute', action='store_true', help='Install, test, remove, then reinstall the app on this system')
    args = parser.parse_args()
    if not args.execute or os.geteuid()!=0:
        parser.error('Requires administrator authentication and explicit --execute')
    account = pwd.getpwnam('seriox')
    home = Path(account.pw_dir)
    # Close an idle app, but never interrupt actual install/reset/apply tasks.
    tasknames = {'Comx-Deepseekharness-install.mjs', 'Comx-reset.mjs', 'Comx-Deepseekharness-host-apply.mjs'}
    mains = []
    for p in Path('/proc').iterdir():
        if not p.name.isdigit(): continue
        try:
            cmd = (p/'cmdline').read_bytes().split(b'\0')
        except OSError:
            continue
        if any('\n' not in x.decode(errors='replace') and Path(x.decode(errors='replace')).name in tasknames for x in cmd[1:]):
            raise RuntimeError('Active Comx installation/cleanup task; refusing to interrupt')
        if cmd and cmd[0] == b'/opt/comx-b7/comx-bin' and not any(x.startswith(b'--type=') for x in cmd):
            mains.append(int(p.name))
    for pid in mains:
        os.kill(pid, signal.SIGTERM)
    if mains:
        time.sleep(2)
        print('Closed idle Comx windows:', mains, flush=True)
    before = fingerprint(home)
    RESULT.mkdir(parents=True, exist_ok=True)
    os.chown(RESULT, account.pw_uid, account.pw_gid)
    testhome = RESULT/'isolated-home'
    captures = RESULT/'screenshots'
    for path in [testhome, captures, testhome/'.config', testhome/'.cache', testhome/'.local/share']:
        path.mkdir(parents=True, exist_ok=True)
        os.chown(path, account.pw_uid, account.pw_gid)
    env = {**os.environ, 'DEBIAN_FRONTEND':'noninteractive'}
    install = ['apt-get', 'install', '-y', '--no-remove', str(DEB)]
    removed = False
    results = {'started':time.strftime('%Y-%m-%dT%H:%M:%S%z'), 'os_release':Path('/etc/os-release').read_text(), 'package':DEB.name}
    try:
        run(install, '01-install.log', env=env, timeout=120)
        version = subprocess.check_output(['dpkg-query','-W','-f=${Version}','comx-b7'],text=True)
        if version!='1.0.0-2': raise RuntimeError('Installed version mismatch')
        results['install']='PASS'
        run(['dpkg','--verify','comx-b7'], '02-dpkg-verify.log', timeout=30)
        if (RESULT/'02-dpkg-verify.log').read_text().strip(): raise RuntimeError('Installed files differ from md5sums')
        cleanenv = {
            'HOME':str(testhome), 'USER':account.pw_name, 'LOGNAME':account.pw_name,
            'PATH':'/usr/local/bin:/usr/bin:/bin', 'LANG':'C.UTF-8',
            'XDG_CONFIG_HOME':str(testhome/'.config'), 'XDG_CACHE_HOME':str(testhome/'.cache'),
            'XDG_DATA_HOME':str(testhome/'.local/share'), 'DSH_HOME':str(testhome/'.dsh'),
            'COMX_DSH_HOME':str(testhome/'.dsh'), 'COMX_CAPTURE':str(captures),
            'COMX_DEBUG':'1', 'COMX_BOOTLOG':str(testhome/'boot.log')
        }
        command = ['runuser','-u',account.pw_name,'--','env','-i']+[k+'='+v for k,v in cleanenv.items()]
        command += ['dbus-run-session','--','xvfb-run','-a','-s','-screen 0 1280x900x24','/usr/bin/comx','--disable-gpu','--disable-dev-shm-usage']
        run(command,'03-window.log',timeout=60)
        expected=['01-home.png','02-codex.png','03-tutorial.png','04-about.png']
        if not all((captures/n).is_file() and (captures/n).stat().st_size>10000 for n in expected):
            raise RuntimeError('Missing window captures')
        log=(RESULT/'03-window.log').read_text()
        if '[load failed]' in log or '[renderer gone]' in log or 'Uncaught' in log:
            raise RuntimeError('Renderer error in window log')
        results['window']='PASS'
        run(['apt-get','remove','-y','comx-b7'],'04-remove.log',env=env,timeout=120)
        removed=True
        if Path('/usr/bin/comx').exists() or Path('/opt/comx-b7/comx-bin').exists():
            raise RuntimeError('Application files remain after uninstall')
        results['remove']='PASS'
    finally:
        # Leave the user with Comx installed even if an assertion after removal fails.
        if removed:
            run(install, '05-restore.log', env=env, timeout=120)
            results['restore']='PASS'
        results['user_configs_unchanged'] = before == fingerprint(home)
        (RESULT/'result.json').write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n')
    if not results['user_configs_unchanged']:
        raise RuntimeError('Existing user configuration changed')
    print(json.dumps(results,ensure_ascii=False,indent=2),flush=True)

if __name__=='__main__': main()
