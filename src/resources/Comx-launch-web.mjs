// Linux/Ubuntu launcher helper: starts `dsh web` detached from Comx, reads the
// startup URL from stdout (which can carry a login token) into memory only,
// opens it with xdg-open, then keeps draining the pipes until DSH exits.
// Usage: <node|electron-as-node> Comx-launch-web.mjs /path/to/dsh [/path/to/.dsh]
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const [cli, homeArg] = process.argv.slice(2);
if (!cli) {
  process.stderr.write('[Comx] missing DSH CLI path\n');
  process.exit(2);
}
const home = homeArg || process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
const env = { ...process.env, DSH_HOME: home };
for (const name of [
  'DSH_SURFACE', 'DSH_DESKTOP_INSTALL', 'DSH_INSTALL_DIR', 'DSH_BASE', 'DSH_PROFILE',
  'DSH_PROFILE_DIR', 'DSH_WEB_URL', 'DSH_SESSION_ID', 'DSH_SHELL', 'COMX_DSH_CLI', 'DSH_EXE', 'DSH_APP'
]) delete env[name];

let child;
try {
  child = spawn(process.execPath, [cli, 'web'], {
    detached: false,
    stdio: ['ignore', 'pipe', 'pipe'],
    cwd: os.homedir(),
    env,
    windowsHide: true
  });
} catch (error) {
  process.stderr.write('[Comx] failed to start dsh web: ' + error.message + '\n');
  process.exit(1);
}
child.on('error', (error) => {
  process.stderr.write('[Comx] failed to start dsh web: ' + error.message + '\n');
  process.exitCode = 1;
});
child.once('exit', (code, signal) => {
  process.exitCode = code == null ? (signal ? 1 : 0) : code;
});

let looking = true;
const deadline = setTimeout(() => { looking = false; }, 20000);
deadline.unref();
function scan(stream) {
  let tail = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    if (!looking) return;
    const lines = (tail + chunk).split(/\r?\n/);
    tail = lines.pop().slice(-8192);
    for (const line of lines) {
      const match = /dsh web:\s+(https?:\/\/[^\s]+)/.exec(line);
      if (!match) continue;
      looking = false;
      clearTimeout(deadline);
      let url;
      try { url = new URL(match[1].replace(/[),.;]+$/, '')); } catch { continue; }
      const opener = spawn('xdg-open', [url.href], { detached: true, stdio: 'ignore' });
      opener.on('error', () => {});
      opener.unref();
      break;
    }
  });
}
scan(child.stdout);
scan(child.stderr);

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    try { child.kill(signal); } catch { /* ignore */ }
  });
}
