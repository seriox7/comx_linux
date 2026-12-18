// One-click installer for the bundled Comx-Deepseekharness plugin.
// Windows: official DSH Desktop. Linux/Ubuntu: DSH CLI/Web (Node >= 18).
// It validates the bundled payload, removes the old Comx plugin-manager
// remnants (with a transactional snapshot), installs the plugin through the
// official DSH CLI, verifies the installed files, applies the host patches
// through the plugin's own Apply implementation, and starts DSH again.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { atomicWrite, appendEvent, readSnapshot, retry } from './Comx-files.mjs';
import targets from './Comx-targets.cjs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const YAML = require(path.join(here, 'cleanup-libs', 'yaml', 'dist', 'index.js'));

const PRODUCT = 'Comx-Deepseekharness';
const PACKAGE_NAME = 'dsh-comx-community';
const VERSION = '1.8.10';
const DISPLAY_VERSION = 'B7';
// COMX_TEST_FORCE_LINUX is only for build-time dry-run tests on Windows.
const FORCE_LINUX_TEST = process.platform === 'win32' && process.env.COMX_TEST_FORCE_LINUX === '1';
const IS_WIN = process.platform === 'win32' && !FORCE_LINUX_TEST;
const IS_LINUX = process.platform === 'linux' || FORCE_LINUX_TEST;

const args = {};
const booleanFlags = new Set(['dry-run', 'no-stop', 'no-launch', 'no-apply', 'no-backup']);
for (let i = 2; i < process.argv.length; i++) {
  const flag = process.argv[i];
  if (!flag.startsWith('--')) throw Error('未知参数：' + flag);
  const key = flag.slice(2);
  if (booleanFlags.has(key)) args[key] = true;
  else {
    if (!process.argv[i + 1] || process.argv[i + 1].startsWith('--')) throw Error('参数缺少值：' + flag);
    args[key] = process.argv[++i];
  }
}

const log = (message) => process.stdout.write('[Comx-Deepseekharness] ' + message + '\n');
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    if (arguments.length > 1 && (error.code === 'ENOENT' || error instanceof SyntaxError)) return fallback;
    throw Error('JSON 读取失败：' + file + '；' + error.message);
  }
}
function writeJSON(file, value) {
  atomicWrite(file, Buffer.from(JSON.stringify(value, null, 2) + '\n', 'utf8'));
}

const home = args.home ? targets.normalizeHome(args.home) : targets.resolveTarget({ env: process.env }).home;

function safe(relative, options = {}) {
  if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.split(/[\\/]/).includes('..')) throw Error('路径越界：' + relative);
  const full = path.resolve(home, relative);
  const rel = path.relative(home, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw Error('路径越界：' + relative);
  let cursor = home;
  if (fs.existsSync(home) && fs.lstatSync(home).isSymbolicLink()) throw Error('主目录不能是链接：' + home);
  const parts = rel.split(path.sep);
  for (let i = 0; i < parts.length; i++) {
    cursor = path.join(cursor, parts[i]);
    try {
      if (fs.lstatSync(cursor).isSymbolicLink()) {
        // Linux pnpm links direct profile dependencies into .pnpm. The leaf link
        // itself is a movable unit; intermediate components must never be links.
        if (IS_LINUX && options.allowLeafLink && i === parts.length - 1) continue;
        throw Error('拒绝跟随链接：' + cursor);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return full;
}
function noLinks(root) {
  // Windows junctions are reparse points that rmSync/cpSync may follow. On POSIX
  // symlinks inside node_modules are normal; rm/cp never follow the link itself.
  if (!IS_WIN) return;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const file = path.join(root, entry.name);
    if (entry.isSymbolicLink()) throw Error('目录包含链接：' + file);
    if (entry.isDirectory()) noLinks(file);
  }
}
function removePath(full) {
  let st;
  try { st = fs.lstatSync(full); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
  if (st.isDirectory()) noLinks(full);
  retry(() => fs.rmSync(full, { recursive: true, force: true, maxRetries: 3, retryDelay: 75 }));
}

// ---------- Linux / Ubuntu helpers ----------

function linuxExtraPathDirs() {
  const userHome = os.homedir();
  return [
    path.join(userHome, '.local', 'bin'),
    path.join(userHome, '.npm-global', 'bin'),
    path.join(userHome, '.local', 'share', 'pnpm'),
    path.join(userHome, 'bin')
  ];
}
function linuxEnv(base = process.env) {
  const current = String(base.PATH || '').split(':').filter(Boolean);
  return { ...base, PATH: [...new Set([...linuxExtraPathDirs(), ...current, '/usr/local/bin', '/usr/bin', '/bin'])].join(':') };
}
function findOnPath(name, env = linuxEnv()) {
  for (const dir of String(env.PATH || '').split(':').filter(Boolean)) {
    const file = path.join(dir, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return file;
    } catch { /* keep looking */ }
  }
  return '';
}
function realpathSafe(file) {
  try { return fs.realpathSync(file); } catch { return file; }
}
function looksLikeDshArgs(text) {
  if (!text) return false;
  if (text.includes('Comx-launch-web.mjs')) return false;
  // anywhere-labs/dsh-desktop: dsh-desktop (stable/beta) or dsh-desktop-next.
  if (/(?:^|[\s/])dsh-desktop(?:-next)?(?=\s|$)/.test(text)) return true;
  if (/\.appimage/i.test(text) && /(?:dsh|deepseek|harness)/i.test(path.basename(text.trim().split(/\s+/)[0] || ''))) return true;
  const tokens = text.trim().split(/\s+/);
  const exeBase = path.basename(tokens[0] || '').toLowerCase();
  if (/^(?:node|nodejs|electron|comx-bin|comx|dsh|env)$/.test(exeBase)) {
    for (const token of tokens.slice(1)) {
      if (/^(?:.*[\\/])?(?:dsh|dsh\.js)$/.test(token)) return true;
      if (/(?:@deepseek-ai|\/dsh-comx\/hosts\/[^/]+\/dsh)\/.*(?:bin\.js|dsh\.js)$/.test(token)) return true;
    }
  }
  return false;
}

// ---------- Linux / Ubuntu: anywhere-labs/dsh-desktop ----------

function inspectDshDesktopApp(exe) {
  if (!exe) return null;
  let full = path.resolve(String(exe).trim());
  const st = (() => { try { return fs.statSync(full); } catch { return null; } })();
  if (!st || !st.isFile()) return null;
  const base = path.basename(full);
  if (/\.appimage$/i.test(base)) {
    if (!/(?:dsh|deepseek|harness)/i.test(base)) return null;
    const edition = /next/i.test(base) ? 'next' : 'stable';
    const m = /(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/.exec(base);
    return { found: true, path: path.dirname(full), exe: full, cli: '', version: m ? m[1] : 'unknown', edition, appImage: true, managed: false };
  }
  const real = realpathSafe(full);
  if (real !== full) full = real;
  const dir = path.dirname(full);
  const resources = path.join(dir, 'resources');
  const hasAsar = fs.existsSync(path.join(resources, 'app.asar'));
  const hasApp = fs.existsSync(path.join(resources, 'app'));
  if (!hasAsar && !hasApp) return null;
  if (!/^dsh-desktop/.test(base.toLowerCase())) return null;
  let edition = /next/i.test(base) ? 'next' : 'stable';
  let version = '';
  const runtime = readJSON(path.join(resources, 'runtime', 'x64', 'primary-runtime', 'runtime.json'), null) ||
    readJSON(path.join(resources, 'runtime', 'primary-runtime', 'runtime.json'), null);
  if (runtime && typeof runtime.desktopVersion === 'string') version = runtime.desktopVersion;
  if (!version) {
    const pkg = readJSON(path.join(resources, 'app', 'package.json'), null);
    if (pkg) {
      if (pkg.name === 'dsh-desktop-next') edition = 'next';
      else if (pkg.name === 'dsh-plugin-desktop' || pkg.name === 'dsh-desktop' || pkg.name === 'dsh-plugin-desktop-beta') edition = 'stable';
      if (typeof pkg.version === 'string') version = pkg.version;
    }
  }
  let cli = '';
  if (fs.existsSync(path.join(resources, 'app', 'lib', 'desktop-cli.js'))) cli = path.join(resources, 'app', 'lib', 'desktop-cli.js');
  else if (hasAsar) cli = path.join(resources, 'app.asar', 'lib', 'desktop-cli.js');
  return {
    found: true, path: dir, exe: full, cli, resources, version: version || 'unknown', edition,
    appImage: false, managed: false, sealed: hasAsar && !hasApp
  };
}

function parseDesktopExecLinux(command) {
  const tokens = [];
  let current = '';
  let quote = '';
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i];
    if (quote) {
      if (ch === quote) quote = '';
      else if (ch === '\\' && quote === '"' && i + 1 < command.length) current += command[++i];
      else current += ch;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '\\' && i + 1 < command.length) current += command[++i];
    else if (/\s/.test(ch)) { if (current) { tokens.push(current); current = ''; } }
    else current += ch;
  }
  if (current) tokens.push(current);
  for (let token of tokens) {
    if (!token || token.startsWith('%') || token.startsWith('-')) continue;
    if (token === 'env' || /^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) continue;
    if (token.startsWith('~/')) token = path.join(os.homedir(), token.slice(2));
    if (!path.isAbsolute(token)) continue;
    try { if (fs.statSync(token).isFile()) return token; } catch { /* next */ }
  }
  return '';
}

function scanDesktopEntriesLinux() {
  const configData = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  const dirs = [path.join(configData, 'applications'), '/usr/local/share/applications', '/usr/share/applications'];
  const out = [];
  for (const dir of dirs) {
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => /dsh|deepseek|harness/i.test(n) && n.endsWith('.desktop')); } catch { continue; }
    for (const name of names) {
      let text = '';
      try { text = fs.readFileSync(path.join(dir, name), 'utf8'); } catch { continue; }
      if (!/(dsh-desktop|dsh-desktop-next|DSH NEXT|DSH Desktop)/i.test(text)) continue;
      const line = /^Exec\s*=\s*(.+)$/m.exec(text);
      if (!line) continue;
      const candidate = parseDesktopExecLinux(line[1]);
      if (candidate) out.push(candidate);
    }
  }
  return out;
}

function findDshAppLinux() {
  const explicit = [];
  for (const value of [args['dsh-app'], args['dsh-exe'], process.env.DSH_APP, process.env.COMX_DSH_APP]) {
    if (typeof value === 'string' && value.trim()) explicit.push(value.trim());
  }
  const managedRoot = path.join(os.homedir(), '.local', 'share', 'comx-b7', 'dsh-desktop');
  const managed = [path.join(managedRoot, 'next', 'dsh-desktop-next'), path.join(managedRoot, 'stable', 'dsh-desktop')];
  const pathHits = [];
  for (const name of ['dsh-desktop-next', 'dsh-desktop']) {
    const hit = findOnPath(name, linuxEnv());
    if (hit) pathHits.push(hit);
  }
  const known = [
    '/opt/DSH NEXT/dsh-desktop-next', '/opt/DSH Desktop/dsh-desktop',
    '/opt/dsh-desktop-next/dsh-desktop-next', '/opt/dsh-desktop/dsh-desktop',
    '/usr/lib/dsh-desktop-next/dsh-desktop-next', '/usr/lib/dsh-desktop/dsh-desktop',
    '/usr/local/bin/dsh-desktop-next', '/usr/local/bin/dsh-desktop'
  ];
  const candidates = [...explicit, ...managed, ...scanDesktopEntriesLinux(), ...pathHits, ...known];
  for (const candidate of [...new Set(candidates)]) {
    const info = inspectDshDesktopApp(candidate);
    if (info) {
      info.managed = managed.some((m) => path.dirname(m) === info.path);
      return info;
    }
  }
  throw Error('未找到 DSH Desktop。请先在 Ubuntu 上安装 anywhere-labs/dsh-desktop（deb 安装到 /opt/DSH Desktop 或 /opt/DSH NEXT，或从 GitHub Release 解压 tar.gz/AppImage），再在 Comx 界面点击「打开 DSH」选择 dsh-desktop / dsh-desktop-next 可执行文件。');
}

function isWritableDir(dir) {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    const probe = path.join(dir, '.comx-write-probe-' + process.pid + '-' + Date.now());
    fs.writeFileSync(probe, '');
    fs.unlinkSync(probe);
    return true;
  } catch { return false; }
}

function managedDesktopRoot() {
  return path.join(os.homedir(), '.local', 'share', 'comx-b7', 'dsh-desktop');
}

function managedAppFromDir(destRoot, source, version, edition, extra = {}) {
  const names = [edition === 'next' ? 'dsh-desktop-next' : 'dsh-desktop', 'dsh-desktop-next', 'dsh-desktop'];
  for (const name of names) {
    const info = inspectDshDesktopApp(path.join(destRoot, name));
    if (info) {
      const exe = path.join(destRoot, name);
      for (const file of [exe, path.join(destRoot, 'chrome-sandbox'), path.join(destRoot, 'chrome_crashpad_handler')]) {
        try { if (fs.existsSync(file)) fs.chmodSync(file, 0o755); } catch {}
      }
      return { ...info, managed: true, managedSource: source, managedVersion: version, ...extra };
    }
  }
  return null;
}

function makeManagedDesktopCopy(app) {
  const root = managedDesktopRoot();
  const edition = app.edition === 'next' ? 'next' : 'stable';
  const destRoot = path.join(root, edition);
  const markerFile = path.join(destRoot, '.comx-managed.json');
  const marker = readJSON(markerFile, null);
  if (marker && marker.managedBy === 'comx-b7-linux' && marker.source === app.path && marker.sourceVersion === app.version) {
    const reused = managedAppFromDir(destRoot, app.path, app.version, edition);
    if (reused) { log('复用已准备好的用户级 DSH Desktop 副本：' + reused.exe); return reused; }
  }
  fs.mkdirSync(root, { recursive: true });
  fs.rmSync(destRoot, { recursive: true, force: true });
  log('DSH Desktop 安装目录只读，复制到用户目录（约 1 GB，仅首次需要）：' + destRoot);
  const copy = spawnSync('cp', ['-a', app.path, destRoot], { encoding: 'utf8', timeout: 900000, maxBuffer: 16 * 1024 * 1024 });
  if (copy.error) throw Error('复制 DSH Desktop 失败：' + copy.error.message);
  if (copy.status !== 0) {
    try { fs.rmSync(destRoot, { recursive: true, force: true }); } catch {}
    throw Error('复制 DSH Desktop 失败（cp 退出码 ' + copy.status + '）：' + String(copy.stderr || '').trim());
  }
  const ready = managedAppFromDir(destRoot, app.path, app.version, edition);
  if (!ready) throw Error('用户级 DSH Desktop 副本不完整：' + destRoot);
  writeJSON(markerFile, { managedBy: 'comx-b7-linux', source: app.path, sourceVersion: app.version, edition, createdAt: new Date().toISOString() });
  log('已创建用户可写的 DSH Desktop 副本：' + ready.exe);
  return ready;
}

function extractManagedAppImage(app) {
  const root = managedDesktopRoot();
  const edition = app.edition === 'next' ? 'next' : 'stable';
  const destRoot = path.join(root, edition);
  const markerFile = path.join(destRoot, '.comx-managed.json');
  const marker = readJSON(markerFile, null);
  if (marker && marker.managedBy === 'comx-b7-linux' && marker.source === app.exe && marker.sourceVersion === app.version) {
    const reused = managedAppFromDir(destRoot, app.exe, app.version, edition);
    if (reused) { log('复用已解包的 DSH Desktop AppImage：' + reused.exe); return reused; }
  }
  fs.mkdirSync(root, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(root, '.extract-'));
  log('正在把 DSH Desktop AppImage 解包到用户目录（仅首次需要）…');
  const run = spawnSync(app.exe, ['--appimage-extract'], { cwd: tmp, encoding: 'utf8', timeout: 900000, maxBuffer: 16 * 1024 * 1024 });
  if (run.error || run.status !== 0) {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
    throw Error('AppImage 解包失败。请改用 GitHub Release 的 .deb 或 .tar.gz 安装 DSH Desktop。' + (run.error ? ' ' + run.error.message : ' 退出码 ' + run.status));
  }
  const squash = path.join(tmp, 'squashfs-root');
  if (!fs.existsSync(squash)) throw Error('AppImage 解包后未找到 squashfs-root，请改用 deb 或 tar.gz。');
  fs.rmSync(destRoot, { recursive: true, force: true });
  fs.renameSync(squash, destRoot);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  const ready = managedAppFromDir(destRoot, app.exe, app.version, edition);
  if (!ready) throw Error('AppImage 解包结果中未找到 dsh-desktop / dsh-desktop-next：' + destRoot);
  writeJSON(markerFile, { managedBy: 'comx-b7-linux', source: app.exe, sourceVersion: app.version, edition, appImage: true, createdAt: new Date().toISOString() });
  log('AppImage 已解包为用户可写副本：' + ready.exe);
  return ready;
}

function prepareLinuxDesktopApp(app) {
  if (app.managed) {
    const marker = readJSON(path.join(app.path, '.comx-managed.json'), null);
    if (marker && marker.source) {
      const original = inspectDshDesktopApp(marker.source) || inspectDshDesktopApp(path.join(marker.source, path.basename(app.exe)));
      if (original && original.version !== marker.sourceVersion) {
        log('检测到原 DSH Desktop 已更新（' + marker.sourceVersion + ' → ' + original.version + '），重建用户级副本…');
        return original.appImage ? extractManagedAppImage(original) : makeManagedDesktopCopy(original);
      }
    }
  }
  if (app.appImage) return extractManagedAppImage(app);
  const resources = path.join(app.path, 'resources');
  const appDir = path.join(resources, 'app');
  const checks = [resources];
  if (fs.existsSync(appDir)) checks.push(appDir);
  if (checks.every(isWritableDir)) {
    log('DSH Desktop 安装目录当前用户可写，将直接应用宿主补丁：' + app.path);
    return { ...app, resources, sealed: fs.existsSync(path.join(resources, 'app.asar')) && !fs.existsSync(appDir) };
  }
  return makeManagedDesktopCopy(app);
}

// ---------- payload verification ----------

const payloadRoot = path.join(here, 'Comx-Deepseekharness');

function loadPayload() {
  const manifestFile = path.join(payloadRoot, 'manifest.json');
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    throw Error('Comx-Deepseekharness 随包清单缺失或损坏：' + manifestFile + '；' + error.message);
  }
  if (manifest?.product !== PRODUCT || manifest?.package !== PACKAGE_NAME || manifest?.version !== VERSION) throw Error('Comx-Deepseekharness 随包标识不一致。');
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) throw Error('Comx-Deepseekharness 文件清单无效。');
  const seen = new Set();
  for (const entry of manifest.files) {
    if (typeof entry.file !== 'string' || !/^package\/[\w./-]+$/.test(entry.file) || entry.file.split('/').includes('..') || seen.has(entry.file)) throw Error('Comx-Deepseekharness 文件清单无效：' + entry?.file);
    seen.add(entry.file);
    const full = path.join(payloadRoot, ...entry.file.split('/'));
    let stat;
    try { stat = fs.lstatSync(full); } catch { throw Error('Comx-Deepseekharness 随包文件缺失：' + entry.file); }
    if (!stat.isFile() || stat.isSymbolicLink()) throw Error('Comx-Deepseekharness 随包文件类型无效：' + entry.file);
    const bytes = fs.readFileSync(full);
    if (bytes.length !== entry.size || sha256(bytes) !== entry.sha256) throw Error('Comx-Deepseekharness 随包文件校验失败：' + entry.file);
  }
  if (!manifest.tarball || !/^[\w.-]+\.tgz$/.test(manifest.tarball.file)) throw Error('Comx-Deepseekharness 安装包信息无效。');
  const tgz = path.join(payloadRoot, manifest.tarball.file);
  let tgzBytes;
  try { tgzBytes = fs.readFileSync(tgz); } catch { throw Error('Comx-Deepseekharness 安装包缺失：' + tgz); }
  if (tgzBytes.length !== manifest.tarball.size || sha256(tgzBytes) !== manifest.tarball.sha256) throw Error('Comx-Deepseekharness 安装包校验失败。');
  return { manifest, tgz };
}

// ---------- DSH host / CLI discovery (Windows desktop) ----------

function findDshExe() {
  if (args['dsh-exe']) {
    const specified = path.resolve(args['dsh-exe']);
    if (!fs.existsSync(specified)) throw Error('指定的 DSH 可执行文件不存在：' + specified);
    return specified;
  }
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const candidates = [
    path.join(local, 'Programs', 'DeepSeek Harness', 'DeepSeek Harness.exe'),
    path.join(programFiles, 'DeepSeek Harness', 'DeepSeek Harness.exe')
  ];
  for (const candidate of candidates) if (fs.existsSync(candidate)) return candidate;
  throw Error('未找到 DeepSeek Harness.exe。请确认 DSH 已安装，或在 Comx 中选择正确的 DSH 目录。');
}

function findDshCli(exe) {
  const resources = path.join(path.dirname(exe), 'resources');
  const relative = [
    'app/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js',
    'app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js',
    'app.asar.unpacked/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js'
  ];
  for (const rel of relative) {
    const candidate = path.join(resources, ...rel.split('/'));
    if (fs.existsSync(candidate)) return { kind: 'js', file: candidate };
  }
  const shim = path.join(resources, 'runtime', 'cli', 'bin', 'dsh.cmd');
  if (fs.existsSync(shim)) return { kind: 'cmd', file: shim };
  throw Error('未找到 DSH CLI。DeepSeek Harness 安装目录不完整或版本不受支持。');
}

function runDshCli(exe, cli, profile, tgz, app) {
  let file;
  let argv;
  let env;
  if (IS_WIN) {
    env = { ...process.env, DSH_HOME: home };
    if (cli.kind === 'cmd') {
      file = process.env.ComSpec || 'cmd.exe';
      argv = ['/d', '/s', '/c', '"' + cli.file + '" plugin --profile "' + profile + '" add "' + tgz + '"'];
    } else {
      file = exe;
      argv = ['--expose-internals', cli.file, 'plugin', '--profile', profile, 'add', tgz];
      env.ELECTRON_RUN_AS_NODE = '1';
    }
  } else {
    if (!app || !app.cli) throw Error('未定位到 DSH Desktop CLI 引导文件（resources/app/lib/desktop-cli.js 或 resources/app.asar/lib/desktop-cli.js）。');
    env = { ...process.env, DSH_HOME: home, PATH: linuxEnv().PATH };
    for (const name of ['DSH_SURFACE', 'DSH_BASE', 'DSH_PROFILE', 'DSH_PROFILE_DIR', 'DSH_DESKTOP_INSTALL', 'DSH_DESKTOP_DEFAULT_PROFILE', 'DSH_WEB_URL', 'DSH_SESSION_ID', 'DSH_SHELL', 'DSH_APP', 'DSH_EXE']) delete env[name];
    env.ELECTRON_RUN_AS_NODE = '1';
    file = app.exe;
    argv = ['--expose-internals', app.cli, 'plugin', '--profile', profile, 'add', tgz];
  }
  log('调用 DSH 官方插件安装：profile=' + profile);
  const run = spawnSync(file, argv, { encoding: 'utf8', env, windowsHide: true, timeout: 600000, maxBuffer: 64 * 1024 * 1024 });
  if (run.error) throw Error('DSH CLI 启动失败：' + run.error.message);
  if (run.stdout) process.stdout.write(run.stdout);
  if (run.stderr) process.stderr.write(run.stderr);
  if (run.status !== 0) throw Error('DSH 插件安装失败（profile=' + profile + '，退出码 ' + (run.status === null ? '?' : run.status) + '）。');
}

// ---------- DSH process, welcome acknowledgement, headless apply ----------

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const cleanupEnvNames = [
  'ELECTRON_RUN_AS_NODE', 'DSH_SURFACE', 'DSH_DESKTOP_INSTALL', 'DSH_INSTALL_DIR',
  'DSH_BASE', 'DSH_PROFILE', 'DSH_PROFILE_DIR', 'DSH_WEB_URL', 'DSH_SESSION_ID',
  'DSH_SHELL', 'COMX_DSH_CLI', 'DSH_EXE', 'DSH_APP', 'DSH_DESKTOP_DEFAULT_PROFILE'
];

function listDshProcessesLinux() {
  const run = spawnSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8', timeout: 15000, maxBuffer: 16 * 1024 * 1024 });
  if (run.error || run.status !== 0) return [];
  const out = [];
  for (const line of String(run.stdout || '').split(/\r?\n/)) {
    const match = /^\s*(\d+)\s+(.*)$/.exec(line);
    if (!match) continue;
    const pid = Number(match[1]);
    if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) continue;
    if (looksLikeDshArgs(match[2])) out.push({ pid, args: match[2] });
  }
  return out;
}

function dshProcessRunning() {
  if (IS_LINUX) return listDshProcessesLinux().length > 0;
  const run = spawnSync('tasklist', ['/FI', 'IMAGENAME eq DeepSeek Harness.exe', '/NH', '/FO', 'CSV'], {
    encoding: 'utf8', windowsHide: true, timeout: 15000
  });
  if (run.error) return false;
  return /DeepSeek Harness\.exe/i.test(String(run.stdout || ''));
}

function stopDshForInstall() {
  if (!dshProcessRunning()) return false;
  log('检测到 DSH 正在运行，先自动退出 DeepSeek Harness…');
  if (IS_LINUX) {
    for (const { pid } of listDshProcessesLinux()) {
      try { process.kill(pid, 'SIGTERM'); } catch { /* already gone or not ours */ }
    }
    for (let i = 0; i < 30; i++) {
      if (!dshProcessRunning()) return true;
      sleep(500);
    }
    for (const { pid } of listDshProcessesLinux()) {
      try { process.kill(pid, 'SIGKILL'); } catch { /* ignore */ }
    }
    for (let i = 0; i < 10; i++) {
      if (!dshProcessRunning()) return true;
      sleep(500);
    }
    throw Error('无法自动退出正在运行的 DeepSeek Harness（DSH Web/CLI）。请在终端按 Ctrl+C 关闭后重试。');
  }
  spawnSync('taskkill', ['/IM', 'DeepSeek Harness.exe', '/T', '/F'], {
    encoding: 'utf8', windowsHide: true, timeout: 30000
  });
  for (let i = 0; i < 30; i++) {
    if (!dshProcessRunning()) return true;
    sleep(500);
  }
  throw Error('无法自动退出正在运行的 DeepSeek Harness，请关闭后重试。');
}

function launchDsh(host, app) {
  if (IS_LINUX) {
    const exe = app.exe;
    const env = { ...process.env, DSH_HOME: home };
    for (const name of cleanupEnvNames) delete env[name];
    const launchArgs = [];
    if (app.managed || (exe.startsWith(os.homedir()) && !app.appImage)) launchArgs.push('--no-sandbox');
    const child = spawn(exe, launchArgs, { detached: true, stdio: 'ignore', env, cwd: os.homedir(), windowsHide: true });
    child.on('error', () => {});
    child.unref();
    for (let i = 0; i < 40; i++) {
      sleep(500);
      if (dshProcessRunning()) return true;
    }
    throw Error('DSH Desktop 自动启动后未检测到进程（' + exe + '）');
  }
  const exe = host;
  const env = { ...process.env, DSH_HOME: home };
  for (const name of cleanupEnvNames) delete env[name];
  const child = spawn(exe, [], { detached: true, stdio: 'ignore', env, windowsHide: false });
  child.on('error', () => {});
  child.unref();
  for (let i = 0; i < 24; i++) {
    sleep(500);
    if (dshProcessRunning()) return true;
  }
  throw Error('DSH 自动启动后未检测到进程');
}

function readWelcomeNoticeVersion(host, app) {
  if (IS_WIN) {
    const exe = host;
    const resources = path.join(path.dirname(exe), 'resources');
    const candidates = [
      path.join(resources, 'app', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-client-ui-settings-models', 'lib', 'client.js'),
      path.join(resources, 'app', 'node_modules', '@deepseek-ai', 'dsh-client-ui-settings-models', 'lib', 'client.js'),
      path.join(resources, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-client-ui-settings-models', 'lib', 'client.js'),
      path.join(resources, 'app.asar.unpacked', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-client-ui-settings-models', 'lib', 'client.js')
    ];
    for (const file of candidates) {
      try {
        const match = /WELCOME_NOTICE_VERSION\s*=\s*['"`]([^'"`]+)['"`]/.exec(fs.readFileSync(file, 'utf8'));
        if (match?.[1]) return { version: match[1], source: file };
      } catch {}
    }
    return { version: '2026-09-28.1', source: 'fallback' };
  }
  // Linux/Ubuntu: DSH Desktop (anywhere-labs/dsh-desktop). Unpacked resources/app
  // is searched directly; a still-sealed app.asar falls back to the default.
  if (app && app.resources) {
    const unpacked = path.join(app.resources, 'app');
    const bases = [
      path.join(unpacked, 'node_modules', '@deepseek-ai'),
      path.join(unpacked, 'dsh', 'node_modules', '@deepseek-ai'),
      path.join(unpacked, 'node_modules'),
      path.join(app.resources, 'app.asar.unpacked', 'node_modules', '@deepseek-ai'),
      path.join(app.resources, 'app.asar.unpacked', 'dsh', 'node_modules', '@deepseek-ai')
    ];
    const packages = ['dsh-client-ui-settings-models', 'dsh-client-ui-settings-general'];
    const seen = new Set();
    for (const base of bases) {
      for (const pkg of packages) {
        for (const file of [path.join(base, pkg, 'lib', 'client.js'), path.join(base, pkg, 'lib', 'index.js')]) {
          if (seen.has(file)) continue;
          seen.add(file);
          try {
            const match = /WELCOME_NOTICE_VERSION\s*=\s*['"`]([^'"`]+)['"`]/.exec(fs.readFileSync(file, 'utf8'));
            if (match?.[1]) return { version: match[1], source: file };
          } catch {}
        }
      }
    }
  }
  return { version: '2026-09-28.1', source: 'fallback' };
}

function stripNamedBlock(text, beginLine, endLine, label) {
  const begin = (text.match(new RegExp('^' + beginLine + '\\s*$', 'gm')) || []).length;
  const end = (text.match(new RegExp('^' + endLine + '\\s*$', 'gm')) || []).length;
  if (begin !== end || begin > 1) throw Error('托管配置块不完整或重复：' + label);
  if (!begin) return text;
  const block = new RegExp('^' + beginLine + '[^\\r\\n]*\\r?\\n[\\s\\S]*?^' + endLine + '[^\\r\\n]*(?:\\r?\\n)?', 'm');
  if (!block.test(text)) throw Error('托管配置块无法解析：' + label);
  return text.replace(block, '');
}

function updateProfileConfig(text, profile, welcomeVersion) {
  let output = stripLegacyBlocks(text, profile);
  output = output.replace(/^# (?:>>>|<<<) COMX-PRESET\b.*(?:\r?\n)?/gm, '');
  output = stripNamedBlock(output, '# COMX-DEEPSEEKHARNESS:AUTOAPPLY:BEGIN', '# COMX-DEEPSEEKHARNESS:AUTOAPPLY:END', profile + ' auto-apply');
  output = stripNamedBlock(output, '# COMX-DEEPSEEKHARNESS:MODES:BEGIN', '# COMX-DEEPSEEKHARNESS:MODES:END', profile + ' modes');
  const welcomeLine = /^(\s*welcomeNoticeVersion:\s*).*$/m;
  if (welcomeLine.test(output)) {
    output = output.replace(welcomeLine, '$1"' + welcomeVersion + '"');
  } else {
    const welcomeBlock = [
      '# COMX-DEEPSEEKHARNESS:WELCOME:BEGIN',
      '- id: ui-settings-general',
      '  name: "@deepseek-ai/dsh-client-ui-settings-general"',
      '  config:',
      '    welcomeNoticeVersion: "' + welcomeVersion + '"',
      '# COMX-DEEPSEEKHARNESS:WELCOME:END'
    ].join('\n');
    output = output.replace(/\s*$/, '\n\n') + welcomeBlock + '\n';
  }
  const autoApplyBlock = [
    '# COMX-DEEPSEEKHARNESS:AUTOAPPLY:BEGIN',
    '- id: dsh-comx',
    '  name: dsh-comx-community',
    '  config:',
    '    autoApplyOnStart: true',
    '# COMX-DEEPSEEKHARNESS:AUTOAPPLY:END'
  ].join('\n');
  output = output.replace(/\s*$/, '\n\n') + autoApplyBlock + '\n';
  const modesBlock = [
    '# COMX-DEEPSEEKHARNESS:MODES:BEGIN',
    '- id: agent-preset-registry',
    '  name: "@deepseek-ai/dsh-agent-preset-registry"',
    '  config:',
    '    default: unrestricted',
    '# COMX-DEEPSEEKHARNESS:MODES:END'
  ].join('\n');
  output = output.replace(/\s*$/, '\n\n') + modesBlock + '\n';
  const doc = YAML.parseDocument(output, { logLevel: 'silent' });
  if (doc.errors.length) throw Error('更新 Comx-Deepseekharness 配置后 YAML 无效：' + profile + '；' + doc.errors[0].message);
  return output;
}

function runHeadlessApply(host, cli, profiles, app) {
  const applyProfile = profiles.includes('desktop') ? 'desktop' : profiles[0];
  const pluginRoot = (() => {
    // The installed plugin may be a pnpm symlink on Linux; resolve the leaf
    // after validating the profile root inside DSH_HOME.
    const profileRoot = safe('profiles/' + applyProfile);
    const linked = path.join(profileRoot, 'node_modules', PACKAGE_NAME);
    if (IS_LINUX) return realpathSafe(linked);
    return safe('profiles/' + applyProfile + '/node_modules/' + PACKAGE_NAME);
  })();
  const helper = path.join(here, 'Comx-Deepseekharness-host-apply.mjs');
  if (!fs.existsSync(helper)) throw Error('自动应用组件缺失：Comx-Deepseekharness-host-apply.mjs');
  let file;
  let argv;
  let env;
  if (IS_WIN) {
    const exe = host;
    env = {
      ...process.env,
      DSH_HOME: home,
      DSH_SURFACE: 'desktop',
      DSH_PROFILE: applyProfile,
      DSH_DESKTOP_INSTALL: path.dirname(exe),
      ELECTRON_RUN_AS_NODE: '1'
    };
    for (const name of ['DSH_INSTALL_DIR', 'DSH_BASE', 'DSH_PROFILE_DIR', 'DSH_EXE', 'DSH_APP', 'COMX_DSH_CLI']) delete env[name];
    file = exe;
    argv = ['--expose-internals', helper, pluginRoot];
  } else {
    if (!app) throw Error('未定位到 DSH Desktop，无法应用宿主补丁。');
    env = {
      ...process.env,
      DSH_HOME: home,
      DSH_SURFACE: 'desktop',
      DSH_PROFILE: applyProfile,
      DSH_DESKTOP_INSTALL: app.path,
      DSH_APP: app.exe,
      PATH: linuxEnv().PATH,
      ELECTRON_RUN_AS_NODE: '1'
    };
    for (const name of ['DSH_INSTALL_DIR', 'DSH_BASE', 'DSH_PROFILE_DIR', 'DSH_EXE', 'COMX_DSH_CLI', 'DSH_DESKTOP_DEFAULT_PROFILE']) delete env[name];
    // Run the plugin's own Apply path inside the DSH Desktop executable's Node
    // mode so process.resourcesPath points at DSH Desktop's resources (needed
    // for NEXT's sealed app.asar extraction and community-shell detection).
    file = app.exe;
    argv = ['--expose-internals', helper, pluginRoot];
  }
  log('自动应用宿主补丁（等价于在 Comx 面板点击「应用」）…');
  const run = spawnSync(file, argv, {
    encoding: 'utf8', env, cwd: home, windowsHide: true, timeout: 600000, maxBuffer: 64 * 1024 * 1024
  });
  if (run.error) throw Error('自动应用宿主补丁启动失败：' + run.error.message);
  if (run.stdout) process.stdout.write(run.stdout);
  if (run.stderr) process.stderr.write(run.stderr);
  if (run.status !== 0) throw Error('自动应用宿主补丁失败（退出码 ' + (run.status === null ? '?' : run.status) + '）。');
}

// ---------- legacy Comx plugin-manager cleanup ----------

const managedRefs = {
  'comx-harness': 'file:../../Comx/package',
  'comx-engine': 'file:../../Comx/engine'
};

function cleanLegacyPackage(pkg) {
  let changed = false;
  if (pkg.dependencies && typeof pkg.dependencies === 'object' && !Array.isArray(pkg.dependencies)) {
    for (const [name, ref] of Object.entries(managedRefs)) {
      if (!Object.hasOwn(pkg.dependencies, name)) continue;
      if (pkg.dependencies[name] === ref) {
        delete pkg.dependencies[name];
        changed = true;
      } else {
        log('保留非旧版 Comx 托管的依赖：' + name + ' = ' + pkg.dependencies[name]);
      }
    }
  }
  const bundles = pkg?.dsh?.profile?.bundles;
  if (Array.isArray(bundles)) {
    const filtered = bundles.filter((name) => !Object.hasOwn(managedRefs, name));
    if (filtered.length !== bundles.length) {
      pkg.dsh.profile.bundles = filtered;
      changed = true;
    }
  }
  return changed;
}

function stripLegacyBlocks(text, profile) {
  let output = text;
  for (const kind of ['HARNESS', 'ENGINE']) {
    const begin = (output.match(new RegExp('^# COMX-' + kind + ':BEGIN\\s*$', 'gm')) || []).length;
    const end = (output.match(new RegExp('^# COMX-' + kind + ':END\\s*$', 'gm')) || []).length;
    if (begin !== end || begin > 1) throw Error('旧 Comx 注册块不完整或重复：' + profile + ' / ' + kind + '（BEGIN=' + begin + '，END=' + end + '）');
    if (begin === 1) {
      const block = new RegExp('^# COMX-' + kind + ':BEGIN[^\\r\\n]*\\r?\\n[\\s\\S]*?^# COMX-' + kind + ':END[^\\r\\n]*(?:\\r?\\n)?', 'm');
      if (!block.test(output)) throw Error('旧 Comx 注册块无法解析：' + profile + ' / ' + kind);
      output = output.replace(block, '');
    }
  }
  if (output !== text) {
    const doc = YAML.parseDocument(output, { logLevel: 'silent' });
    if (doc.errors.length) throw Error('清理旧 Comx 注册块后 YAML 无效：' + profile + '；' + doc.errors[0].message);
  }
  return output;
}

function verifyInstalled(profile, manifest) {
  const root = safe('profiles/' + profile);
  const profilePkg = readJSON(path.join(root, 'package.json'));
  const dep = profilePkg?.dependencies?.[PACKAGE_NAME];
  const bundles = profilePkg?.dsh?.profile?.bundles;
  if (!dep) throw Error('DSH 安装后未写入依赖：' + profile);
  if (!Array.isArray(bundles) || !bundles.includes(PACKAGE_NAME)) throw Error('DSH 安装后未把插件注册为 profile bundle：' + profile);
  const installedRoot = path.join(root, 'node_modules', PACKAGE_NAME);
  const installedPkg = readJSON(path.join(installedRoot, 'package.json'), null);
  if (!installedPkg || installedPkg.name !== PACKAGE_NAME || installedPkg.version !== VERSION) throw Error('磁盘版本校验失败：' + profile);
  for (const rel of ['lib/index.js', 'client.js', 'cordis.patch.yml']) {
    const entry = manifest.files.find((item) => item.file === 'package/' + rel);
    if (!entry) throw Error('随包清单缺少关键文件：' + rel);
    const got = sha256(fs.readFileSync(path.join(installedRoot, ...rel.split('/'))));
    if (got !== entry.sha256) throw Error('安装文件校验失败：' + profile + '/' + rel);
  }
  log('已安装并注册：' + profile + ' → ' + PACKAGE_NAME + ' ' + DISPLAY_VERSION);
}

// ---------- transactional snapshot ----------

let snapshot;
let journal;
let savedEntries = 0;
let savedStatus;

function saveJournal() {
  const file = path.join(snapshot, 'journal.jsonl');
  if (savedStatus === undefined) {
    const { entries, ...value } = journal;
    appendEvent(file, { op: 'begin', value });
    savedStatus = journal.status;
  }
  while (savedEntries < journal.entries.length) {
    appendEvent(file, { op: 'capture', entry: journal.entries[savedEntries] });
    savedEntries += 1;
  }
  if (savedStatus !== journal.status) {
    appendEvent(file, { op: 'state', value: { status: journal.status, finishedAt: journal.finishedAt } });
    savedStatus = journal.status;
  }
}

function finishSnapshot() {
  try { writeJSON(path.join(snapshot, 'manifest.json'), journal); }
  catch (error) { log('快照摘要暂不可写（事务日志已保存，可正常回滚）：' + error.code); }
}

function beginTransaction() {
  const id = new Date().toISOString().replaceAll(/[:.]/g, '-') + '-' + crypto.randomBytes(3).toString('hex');
  snapshot = safe('managed-prompts/Comx-Deepseekharness/backups/' + id);
  fs.mkdirSync(path.join(snapshot, 'data'), { recursive: true });
  journal = { product: PRODUCT, id, home, action: 'install', status: 'pending', entries: [], profileMeta: {}, startedAt: new Date().toISOString() };
  saveJournal();
  log('回滚快照：' + snapshot);
}

function capture(relative, mode = 'copy', options = {}) {
  if (journal.entries.some((entry) => entry.path === relative)) return;
  const target = safe(relative, options);
  let existed = false;
  let type = 'file';
  try {
    const st = fs.lstatSync(target);
    existed = true;
    type = st.isDirectory() ? 'directory' : 'file';
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (existed) {
    if (type === 'directory') noLinks(target);
    const destination = path.join(snapshot, 'data', relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    if (mode === 'move') retry(() => fs.renameSync(target, destination));
    else fs.cpSync(target, destination, { recursive: type === 'directory', dereference: false, verbatimSymlinks: true });
  }
  journal.entries.push({ path: relative, existed, type, mode });
  saveJournal();
}

function restoreSnapshot(directory) {
  const manifest = readSnapshot(directory);
  if (!manifest || manifest.product !== PRODUCT || path.resolve(manifest.home) !== path.resolve(home)) throw Error('快照不属于当前目录。');
  for (const entry of [...manifest.entries].reverse()) {
    const target = safe(entry.path, { allowLeafLink: true });
    removePath(target);
    if (entry.existed) {
      const source = path.resolve(directory, 'data', entry.path);
      const rel = path.relative(path.join(directory, 'data'), source);
      if (rel.startsWith('..') || path.isAbsolute(rel)) throw Error('快照路径越界。');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      if (entry.mode === 'move') retry(() => fs.renameSync(source, target));
      else fs.cpSync(source, target, { recursive: entry.type === 'directory', dereference: false, verbatimSymlinks: true });
    }
  }
  manifest.status = 'rolled-back';
  manifest.rolledBackAt = new Date().toISOString();
  appendEvent(path.join(directory, 'rollback-status.jsonl'), { status: manifest.status, rolledBackAt: manifest.rolledBackAt });
  log('已恢复快照：' + manifest.id);
}

// ---------- operation lock ----------

let lock;
function acquireOperationLock() {
  const file = safe('managed-prompts/Comx-Deepseekharness/operation.lock');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const token = crypto.randomUUID();
  try {
    const fd = fs.openSync(file, 'wx');
    try {
      fs.writeFileSync(fd, JSON.stringify({ product: PRODUCT, pid: process.pid, token }));
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const other = readJSON(file, null);
    if (other?.product !== PRODUCT || !Number.isInteger(other.pid)) throw Error('安装锁内容无效，未覆盖现有文件。');
    let active = true;
    try { process.kill(other.pid, 0); } catch (probe) { if (probe.code === 'ESRCH') active = false; }
    if (active) throw Error('另一个 Comx-Deepseekharness 安装任务正在运行。');
    retry(() => fs.unlinkSync(file));
    return acquireOperationLock();
  }
  lock = { file, token };
}
function releaseOperationLock() {
  if (!lock) return;
  try { if (readJSON(lock.file, null)?.token === lock.token) retry(() => fs.unlinkSync(lock.file)); }
  catch (error) { log('安装锁清理未完成：' + error.message); }
}

// ---------- main ----------

async function main() {
  if (args.rollback) {
    if (!/^[\w.-]+$/.test(args.rollback)) throw Error('无效快照编号。');
    const selected = safe('managed-prompts/Comx-Deepseekharness/backups/' + args.rollback);
    if (args['dry-run']) { log('仅检查快照：' + selected); return; }
    acquireOperationLock();
    restoreSnapshot(selected);
    return;
  }

  const payload = loadPayload();
  let exe = '';
  let cli;
  let linuxApp = null;
  if (IS_WIN) {
    exe = findDshExe();
    cli = findDshCli(exe);
  } else if (IS_LINUX) {
    linuxApp = findDshAppLinux();
  } else {
    throw Error('当前平台不受支持；本移植版面向 Ubuntu/Linux x64 与 Windows。');
  }
  let profiles;
  if (args.profile) profiles = [targets.normalizeProfile(args.profile, home)];
  else profiles = targets.listProfiles(home);
  if (!profiles.length) throw Error('未找到已初始化的 DSH profile。请先打开一次 DSH Desktop 完成初始化，或在 Comx 中选择实际的 DSH 数据目录（.dsh 或 profiles）。');
  for (const profile of profiles) if (!targets.isProfileName(profile)) throw Error('无效 profile 名称：' + JSON.stringify(profile));

  const welcome = readWelcomeNoticeVersion(IS_WIN ? exe : null, linuxApp);
  log('目标 DSH 主目录：' + home);
  log('将安装的 profile：' + profiles.join(', '));
  if (IS_LINUX) log('DSH Desktop：' + linuxApp.exe + '（' + linuxApp.version + ' / ' + linuxApp.edition + '）');
  log('随包校验通过：' + payload.manifest.files.length + ' 个文件；安装包 SHA256 ' + payload.manifest.tarball.sha256);
  log('欢迎确认：welcomeNoticeVersion=' + welcome.version + (welcome.source === 'fallback' ? '（默认值）' : ''));
  log('自动化：安装后自动应用宿主补丁，并自动重新启动 DeepSeek Harness。');
  if (args['dry-run']) { log('DryRun：未写入文件、未安装、未重启。'); return; }

  if (IS_LINUX) {
    linuxApp = prepareLinuxDesktopApp(linuxApp);
    log('将修改的 DSH Desktop：' + linuxApp.exe + (linuxApp.managed ? '（用户级副本）' : '（原安装）'));
  }

  acquireOperationLock();
  let dshWasRunning = false;
  if (!args['no-stop']) dshWasRunning = stopDshForInstall();
  beginTransaction();
  let committed = false;
  try {
    for (const profile of profiles) {
      const root = safe('profiles/' + profile);
      const pkgFile = path.join(root, 'package.json');
      if (!fs.existsSync(pkgFile)) throw Error('profile 未初始化：' + profile);
      const patchFile = path.join(root, 'cordis.patch.yml');
      for (const name of ['package.json', 'cordis.patch.yml', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']) {
        if (fs.existsSync(path.join(root, name)) || name === 'pnpm-lock.yaml') capture('profiles/' + profile + '/' + name);
      }
      const nodeModules = path.join(root, 'node_modules');
      journal.profileMeta[profile] = {
        nodeModulesExisted: fs.existsSync(nodeModules),
        pluginManagerExisted: fs.existsSync(path.join(root, '.plugin-manager'))
      };
      saveJournal();

      for (const legacyName of ['comx-harness', 'comx-engine', PACKAGE_NAME]) {
        const relative = 'profiles/' + profile + '/node_modules/' + legacyName;
        const full = safe(relative, { allowLeafLink: true });
        if (!fs.existsSync(full)) {
          if (legacyName === PACKAGE_NAME) capture(relative, 'copy', { allowLeafLink: true });
          continue;
        }
        const meta = readJSON(path.join(full, 'package.json'), null);
        const expected = legacyName === PACKAGE_NAME ? PACKAGE_NAME : legacyName;
        if (meta?.name === expected) {
          capture(relative, 'move', { allowLeafLink: true });
          log('移除旧插件目录：' + relative);
        } else {
          log('保留包名不匹配的目录：' + relative);
        }
      }
      const pluginManagerRelative = 'profiles/' + profile + '/.plugin-manager';
      if (!fs.existsSync(safe(pluginManagerRelative))) capture(pluginManagerRelative);

      const profilePkg = readJSON(pkgFile, null);
      if (!profilePkg || typeof profilePkg !== 'object' || Array.isArray(profilePkg)) throw Error('profile package.json 格式无效：' + profile);
      let packageChanged = cleanLegacyPackage(profilePkg);
      if (profilePkg.dependencies && Object.hasOwn(profilePkg.dependencies, PACKAGE_NAME)) {
        const nextSpec = 'file:' + payload.tgz.replace(/\\/g, '/');
        if (profilePkg.dependencies[PACKAGE_NAME] !== nextSpec) {
          profilePkg.dependencies[PACKAGE_NAME] = nextSpec;
          packageChanged = true;
          log('更新插件依赖源：' + PACKAGE_NAME + ' → ' + nextSpec);
        }
      }
      const patchText = fs.existsSync(patchFile) ? fs.readFileSync(patchFile, 'utf8') : '';
      const cleanedPatch = updateProfileConfig(patchText, profile, welcome.version);
      if (packageChanged) {
        writeJSON(pkgFile, profilePkg);
        log('已更新 profile 插件依赖与注册：' + profile);
      }
      if (cleanedPatch !== patchText) {
        atomicWrite(patchFile, Buffer.from(cleanedPatch, 'utf8'));
        log('已更新 Comx-Deepseekharness 注册、自动应用与欢迎确认配置：' + profile);
      }
    }

    const legacyHome = ['Comx', 'Comx-core', 'comx-harness', 'comx-engine', 'managed-prompts/Comx'];
    const removedHome = [];
    for (const relative of legacyHome) {
      const full = safe(relative);
      if (!fs.existsSync(full)) continue;
      capture(relative, 'move');
      removedHome.push(relative);
      log('已移除旧版 Comx 插件残留：' + relative);
    }

    for (const profile of profiles) {
      runDshCli(exe, cli, profile, payload.tgz, linuxApp);
      verifyInstalled(profile, payload.manifest);
    }

    if (!args['no-apply']) runHeadlessApply(exe, cli, profiles, linuxApp);

    const stateFile = safe('managed-prompts/Comx-Deepseekharness/install-state.json');
    writeJSON(stateFile, {
      product: PRODUCT,
      package: PACKAGE_NAME,
      version: VERSION,
      displayVersion: DISPLAY_VERSION,
      platform: process.platform,
      profiles,
      installedAt: new Date().toISOString(),
      snapshot,
      tarballSha256: payload.manifest.tarball.sha256,
      removedLegacyHome: removedHome,
      hostPatchesAutoApplied: !args['no-apply'],
      autoApplyOnStart: true,
      welcomeNoticeVersion: welcome.version,
      dshWasRunning,
      dshAutoLaunched: false,
      hostCli: IS_WIN ? cli.file : linuxApp.cli,
      hostApp: IS_WIN ? exe : linuxApp.exe,
      hostAppVersion: IS_WIN ? '' : linuxApp.version,
      hostEdition: IS_WIN ? '' : linuxApp.edition,
      hostAppManaged: IS_WIN ? false : linuxApp.managed
    });
    journal.status = 'committed';
    journal.finishedAt = new Date().toISOString();
    saveJournal();
    finishSnapshot();
    committed = true;
    if (args['no-backup']) {
      try {
        removePath(snapshot);
        const state = readJSON(stateFile, null);
        if (state) { state.snapshot = ''; state.backupRetained = false; writeJSON(stateFile, state); }
        log('自动备份已关闭，本次安装不保留备份。');
      } catch (error) {
        log('删除本次安装备份失败：' + error.message);
      }
    }
    if (IS_LINUX && linuxApp.managed) log('已安装到用户级 DSH Desktop 副本：' + linuxApp.exe + '（Comx 会优先启动它）');
    log('安装完成：' + PACKAGE_NAME + ' ' + DISPLAY_VERSION + ' 已安装到 profile：' + profiles.join(', '));
    if (!args['no-apply']) log('宿主补丁已自动应用，无需手动进入 DSH 点击 Comx 或「应用」。');
    if (!args['no-launch']) {
      try {
        launchDsh(IS_WIN ? exe : null, linuxApp);
        log('已自动启动 DeepSeek Harness（DSH Desktop）。');
        try {
          const state = readJSON(stateFile, null);
          if (state) { state.dshAutoLaunched = true; writeJSON(stateFile, state); }
        } catch {}
      } catch (error) {
        log('警告：DeepSeek Harness 自动启动失败：' + error.message);
        try {
          const state = readJSON(stateFile, null);
          if (state) { state.autoStartError = error.message; writeJSON(stateFile, state); }
        } catch {}
      }
    } else {
      log('已跳过自动启动（--no-launch）。');
    }
    if (!args['no-backup']) {
      if (IS_LINUX) {
        log('回滚命令：ELECTRON_RUN_AS_NODE=1 ' + JSON.stringify(linuxApp.exe) + ' ' + JSON.stringify(path.join(here, 'Comx-Deepseekharness-install.mjs')) + ' --home ' + JSON.stringify(home) + ' --rollback ' + journal.id);
      } else {
        log('回滚命令：node ' + JSON.stringify(path.join(here, 'Comx-Deepseekharness-install.mjs')) + ' --home ' + JSON.stringify(home) + ' --rollback ' + journal.id);
      }
    }
  } catch (error) {
    if (!committed) {
      log('操作失败，正在恢复本次快照：' + error.message);
      try {
        restoreSnapshot(snapshot);
        for (const [profile, meta] of Object.entries(journal.profileMeta || {})) {
          if (!meta.nodeModulesExisted) {
            const nodeModules = safe('profiles/' + profile + '/node_modules');
            if (fs.existsSync(nodeModules)) removePath(nodeModules);
          }
          if (!meta.pluginManagerExisted) {
            const pluginManager = safe('profiles/' + profile + '/.plugin-manager');
            if (fs.existsSync(pluginManager)) removePath(pluginManager);
          }
        }
      } catch (rollbackError) {
        log('自动恢复失败：' + rollbackError.message + '；快照保留在 ' + snapshot);
      }
      if (dshWasRunning && !args['no-launch']) {
        try {
          launchDsh(IS_WIN ? exe : null, linuxApp);
          log('已恢复并重新启动 DeepSeek Harness。');
        } catch (restartError) {
          log('警告：恢复后重新启动 DSH 失败：' + restartError.message);
        }
      }
    } else {
      log('安装已提交；后续步骤出错：' + error.message);
    }
    throw error;
  }
}

main().catch((error) => {
  process.stderr.write('[Comx-Deepseekharness] ' + error.message + '\n');
  process.exitCode = 1;
}).finally(releaseOperationLock);
