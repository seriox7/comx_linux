"use strict";

function bootMark(text) {
  const file = process.env.COMX_BOOTLOG;
  if (!file) return;
  try {
    require("node:fs").appendFileSync(file, "[" + new Date().toISOString() + "] " + text + "\n");
  } catch {
    /* ignore */
  }
}

bootMark("main.cjs loaded pid=" + process.pid);

process.on("uncaughtException", (error) => {
  bootMark("uncaughtException: " + (error && error.stack ? error.stack : error));
});
process.on("unhandledRejection", (reason) => {
  bootMark("unhandledRejection: " + reason);
});

const { app, BrowserWindow, ipcMain, shell, Menu, clipboard, dialog } = require("electron");
const { spawn, execFile } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { RELAY_URL, openWebUrl, installExternalNavigation } = require("./external-links.cjs");
const targets = require("../../Comx-targets.cjs");

const APP_NAME = "Comx";
const APP_VERSION = "B7";
const HARNESS_INSTALL_TIMEOUT = 900000;
const IS_WIN = process.platform === "win32";
const IS_LINUX = process.platform === "linux";

let win = null;
let child = null;
let childTimer = null;
let currentAction = null;

// ---------- 路径 ----------

function resourcesDir() {
  if (app.isPackaged) return process.resourcesPath;
  const candidates = [
    path.resolve(__dirname, "..", ".."),
    path.resolve(__dirname, ".."),
    process.resourcesPath || ""
  ];
  for (const dir of candidates) {
    if (dir && fs.existsSync(path.join(dir, "Comx-Deepseekharness-install.mjs"))) return dir;
  }
  return candidates[0];
}

let selectedDshHome = null;
let targetDialogOpen = false;
function targetSettingsFile(){return path.join(app.getPath("userData"),"dsh-target.json");}
function targetSettings(){return readJsonSafe(targetSettingsFile(),{})||{};}
function saveTargetSettings(value){const file=targetSettingsFile();fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+".tmp";fs.writeFileSync(tmp,JSON.stringify({...targetSettings(),...value},null,2)+"\n","utf8");fs.renameSync(tmp,file);}
function autoBackupEnabled(){return targetSettings().autoBackup===true;}
function detectDshDesktopHome() {
  if (!IS_LINUX) return "";
  const home = os.homedir();
  const config = process.env.XDG_CONFIG_HOME || path.join(home, ".config");
  const candidates = [];
  const add = (value) => {
    if (typeof value !== "string" || !value.trim()) return;
    const resolved = path.resolve(value.trim());
    if (fs.existsSync(resolved)) candidates.push(resolved);
  };
  add(process.env.DSH_DESKTOP_NEXT_HOME);
  // DSH NEXT: the in-app chosen data directory wins over the env/default.
  for (const root of [path.join(config, "DSH NEXT", "home"), path.join(home, ".config", "DSH NEXT", "home")]) {
    const record = readJsonSafe(path.join(root, "desktop-next-location.json"), null);
    if (record && typeof record.home === "string") add(record.home);
  }
  // DSH Desktop (stable/beta): Recovery Assistant records activeHome in userData.
  for (const appName of ["DSH Desktop", "dsh-plugin-desktop", "dsh-desktop", "DSH Desktop Beta", "dsh-plugin-desktop-beta"]) {
    const record = readJsonSafe(path.join(config, appName, "data-directory", "state.json"), null);
    if (record && typeof record.activeHome === "string") add(record.activeHome);
  }
  add(path.join(home, ".dsh"));
  return candidates[0] || "";
}
function dshTarget(){
  try{
    let homeArg=selectedDshHome||targetSettings().home;
    if(!homeArg && !process.env.COMX_DSH_HOME && !process.env.DSH_HOME) homeArg=detectDshDesktopHome();
    return targets.resolveTarget({home:homeArg,env:process.env,homedir:os.homedir()});
  }
  catch(error){return{home:path.join(os.homedir(),".dsh"),profiles:[],source:"ambiguous",error:error.message};}
}
function dshHome(){return dshTarget().home;}

function readTextSafe(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

function readJsonSafe(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return fallback;
  }
}

function statSafe(file) {
  try {
    return fs.statSync(file);
  } catch {
    return null;
  }
}

// ---------- Linux / Ubuntu helpers ----------

function linuxExtraPathDirs() {
  const home = os.homedir();
  return [
    path.join(home, ".local", "bin"),
    path.join(home, ".npm-global", "bin"),
    path.join(home, ".local", "share", "pnpm"),
    path.join(home, "bin"),
    "/usr/local/bin",
    "/usr/bin",
    "/bin"
  ];
}

function linuxEnv(base = process.env) {
  if (!IS_LINUX) return { ...base };
  const current = String(base.PATH || "").split(":").filter(Boolean);
  const merged = [...new Set([...linuxExtraPathDirs(), ...current])];
  return { ...base, PATH: merged.join(":") };
}

function realpathSafe(file) {
  try {
    return fs.realpathSync(file);
  } catch {
    return file;
  }
}

function findOnLinuxPath(name, env = linuxEnv()) {
  for (const dir of String(env.PATH || "").split(":").filter(Boolean)) {
    const file = path.join(dir, name);
    const st = statSafe(file);
    if (!st || !st.isFile()) continue;
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return file;
    } catch {
      /* keep looking */
    }
  }
  return "";
}

function inspectDshDesktopApp(exe) {
  if (!exe) return null;
  let full = path.resolve(exe.startsWith("~/") ? path.join(os.homedir(), exe.slice(2)) : exe);
  const st = statSafe(full);
  if (!st || !st.isFile()) return null;
  const base = path.basename(full);
  const lower = base.toLowerCase();
  // AppImage: a single ELF file; the installer extracts it into a user-owned copy.
  if (/\.appimage$/i.test(lower)) {
    if (!/(?:dsh|deepseek|harness)/i.test(lower)) return null;
    const edition = /next/i.test(lower) ? "next" : "stable";
    const m = /(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/.exec(base);
    return { found: true, path: path.dirname(full), exe: full, cli: "", version: m ? m[1] : "unknown", edition, appImage: true, managed: false };
  }
  const real = realpathSafe(full);
  if (real !== full) full = real;
  const dir = path.dirname(full);
  const resources = path.join(dir, "resources");
  const hasAsar = Boolean(statSafe(path.join(resources, "app.asar")));
  const hasApp = Boolean(statSafe(path.join(resources, "app")));
  if (!hasAsar && !hasApp) return null;
  if (!/^dsh-desktop/.test(base.toLowerCase())) return null;
  let edition = /next/i.test(base) ? "next" : "stable";
  let version = "";
  const runtime = readJsonSafe(path.join(resources, "runtime", "x64", "primary-runtime", "runtime.json"), null) ||
    readJsonSafe(path.join(resources, "runtime", "primary-runtime", "runtime.json"), null);
  if (runtime && typeof runtime.desktopVersion === "string") version = runtime.desktopVersion;
  if (!version) {
    const pkg = readJsonSafe(path.join(resources, "app", "package.json"), null);
    if (pkg) {
      if (pkg.name === "dsh-desktop-next") edition = "next";
      else if (pkg.name === "dsh-plugin-desktop" || pkg.name === "dsh-desktop" || pkg.name === "dsh-plugin-desktop-beta") edition = "stable";
      if (typeof pkg.version === "string") version = pkg.version;
    }
  }
  let cli = "";
  if (fs.existsSync(path.join(resources, "app", "lib", "desktop-cli.js"))) cli = path.join(resources, "app", "lib", "desktop-cli.js");
  else if (hasAsar) cli = path.join(resources, "app.asar", "lib", "desktop-cli.js");
  return {
    found: true, path: dir, exe: full, cli, version: version || "unknown", edition,
    appImage: false, sealed: hasAsar && !hasApp, managed: false
  };
}

function parseDesktopExec(command) {
  const tokens = [];
  let current = "";
  let quote = "";
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i];
    if (quote) {
      if (ch === quote) quote = "";
      else if (ch === "\\" && quote === '"' && i + 1 < command.length) current += command[++i];
      else current += ch;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "\\" && i + 1 < command.length) current += command[++i];
    else if (/\s/.test(ch)) { if (current) { tokens.push(current); current = ""; } }
    else current += ch;
  }
  if (current) tokens.push(current);
  for (const token of tokens) {
    if (!token || token.startsWith("%") || token.startsWith("-")) continue;
    if (token === "env" || /^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) continue;
    let candidate = token;
    if (candidate.startsWith("~/")) candidate = path.join(os.homedir(), candidate.slice(2));
    if (!path.isAbsolute(candidate)) continue;
    if (statSafe(candidate)) return candidate;
  }
  return "";
}

function scanDesktopEntries() {
  const dirs = [
    process.env.XDG_DATA_HOME ? path.join(process.env.XDG_DATA_HOME, "applications") : path.join(os.homedir(), ".local", "share", "applications"),
    "/usr/local/share/applications", "/usr/share/applications"
  ];
  const out = [];
  for (const dir of dirs) {
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => /dsh|deepseek|harness/i.test(n) && n.endsWith(".desktop")); } catch { continue; }
    for (const name of names) {
      const text = readTextSafe(path.join(dir, name));
      if (!text || !/(dsh-desktop|dsh-desktop-next|DSH NEXT|DSH Desktop)/i.test(text)) continue;
      const line = /^Exec\s*=\s*(.+)$/m.exec(text);
      if (!line) continue;
      const candidate = parseDesktopExec(line[1]);
      if (candidate) out.push(candidate);
    }
  }
  return out;
}

function dshAppLinux() {
  const settings = targetSettings();
  const explicit = [];
  for (const value of [process.env.DSH_APP, process.env.COMX_DSH_APP, settings.dshApp, settings.desktopExe]) {
    if (typeof value === "string" && value.trim()) explicit.push(value.trim());
  }
  const home = os.homedir();
  const managedRoot = path.join(home, ".local", "share", "comx-b7", "dsh-desktop");
  const managed = [
    path.join(managedRoot, "next", "dsh-desktop-next"),
    path.join(managedRoot, "stable", "dsh-desktop")
  ];
  const pathCandidates = [];
  for (const name of ["dsh-desktop-next", "dsh-desktop"]) {
    const hit = findOnLinuxPath(name);
    if (hit) pathCandidates.push(hit);
  }
  const known = [
    "/opt/DSH NEXT/dsh-desktop-next",
    "/opt/DSH Desktop/dsh-desktop",
    "/opt/dsh-desktop-next/dsh-desktop-next",
    "/opt/dsh-desktop/dsh-desktop",
    "/usr/lib/dsh-desktop-next/dsh-desktop-next",
    "/usr/lib/dsh-desktop/dsh-desktop",
    "/usr/local/bin/dsh-desktop-next",
    "/usr/local/bin/dsh-desktop"
  ];
  const candidates = [...explicit, ...managed, ...scanDesktopEntries(), ...pathCandidates, ...known];
  for (const candidate of [...new Set(candidates)]) {
    const info = inspectDshDesktopApp(candidate);
    if (info) {
      info.managed = managed.includes(info.exe) || managed.some((m) => path.dirname(m) === info.path);
      return info;
    }
  }
  return { found: false, path: "", exe: "", cli: "", version: "", edition: "", appImage: false, managed: false };
}

function looksLikeDshArgs(text) {
  if (!text) return false;
  if (text.includes("Comx-launch-web.mjs")) return false;
  // DSH Desktop (anywhere-labs): dsh-desktop (stable) or dsh-desktop-next.
  if (/(?:^|[\s/])dsh-desktop(?:-next)?(?=\s|$)/.test(text)) return true;
  if (/\.appimage/i.test(text) && /(?:dsh|deepseek|harness)/i.test(path.basename(text.trim().split(/\s+/)[0] || ""))) return true;
  const tokens = text.trim().split(/\s+/);
  const exeBase = path.basename(tokens[0] || "").toLowerCase();
  if (/^(?:node|nodejs|electron|comx-bin|comx|dsh|env)$/.test(exeBase)) {
    for (const token of tokens.slice(1)) {
      if (/^(?:.*[\\/])?(?:dsh|dsh\.js)$/.test(token)) return true;
      if (/(?:@deepseek-ai|\/dsh-comx\/hosts\/[^/]+\/dsh)\/.*(?:bin\.js|dsh\.js)$/.test(token)) return true;
    }
  }
  return false;
}

// ---------- 环境探测 ----------

function dshApp() {
  if (IS_LINUX) return dshAppLinux();
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const pf = process.env.ProgramFiles || "C:\\Program Files";
  const savedExe=targetSettings().exe;
  const dirs = [
    path.join(local, "Programs", "DeepSeek Harness"),
    path.join(pf, "DeepSeek Harness")
  ];
  const executables=[...(savedExe&&fs.existsSync(savedExe)?[savedExe]:[]),...dirs.map(dir=>path.join(dir,"DeepSeek Harness.exe"))];
  for (const exe of executables) {
    const dir=path.dirname(exe);
    if (!fs.existsSync(exe)) continue;
    const runtime = readJsonSafe(path.join(dir, "resources", "runtime", "primary-runtime", "runtime.json"), null);
    let version = runtime && typeof runtime.desktopVersion === "string" ? runtime.desktopVersion : "";
    const raw = readTextSafe(path.join(dir, "version"));
    if (!version && raw) version = raw.trim();
    if (!version) {
      const pkg = readJsonSafe(path.join(dir, "resources", "app", "package.json"), null);
      if (pkg && typeof pkg.version === "string") version = pkg.version;
    }
    return { found: true, path: dir, exe, version };
  }
  return { found: false, path: "", exe: "", version: "" };
}

// ---------- Comx-Codex ARMOR（四层破甲，全量安装/卸载） ----------
const CODEX_GOOD_MODELS = ["gpt-6.1-sol"];
const CODEX_FALLBACK_MODEL = "gpt-6.1-sol";

function codexHome() {
  const env = (process.env.CODEX_HOME || "").trim();
  if (env) return path.resolve(env);
  return path.join(os.homedir(), ".codex");
}

function codexAgentsFile() {
  return path.join(codexHome(), "AGENTS.md");
}

function codexConfigFile() {
  return path.join(codexHome(), "config.toml");
}

function codexModelStateFile() {
  return path.join(codexHome(), "comx-model.json");
}

function writeAtomicCodex(file, text) {
  const tmp = file + ".comx-tmp";
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, file);
}

function readCodexModel() {
  const text = readTextSafe(codexConfigFile());
  if (!text) return "";
  const m = /^model\s*=\s*"([^"]+)"/m.exec(text);
  return m ? m[1] : "";
}

function setCodexModel(model) {
  const file = codexConfigFile();
  const text = readTextSafe(file);
  if (text == null) return false;
  const next = /^model\s*=\s*"[^"]+"/m.test(text)
    ? text.replace(/^model\s*=\s*"[^"]+"/m, 'model = "' + model + '"')
    : 'model = "' + model + '"\n' + text;
  writeAtomicCodex(file, next);
  return true;
}

function modelIsGood(model) {
  return CODEX_GOOD_MODELS.indexOf(model) >= 0;
}

function rememberOriginalModel() {
  try {
    const f = codexModelStateFile();
    if (fs.existsSync(f)) return;
    const current = readCodexModel();
    if (!current) return;
    fs.writeFileSync(f, JSON.stringify({ original: current }, null, 2) + "\n", "utf8");
  } catch {
    /* ignore */
  }
}

function restoreOriginalModel() {
  try {
    const f = codexModelStateFile();
    const raw = readJsonSafe(f, null);
    if (raw && typeof raw.original === "string" && raw.original) {
      if (readCodexModel() !== raw.original) setCodexModel(raw.original);
      fs.unlinkSync(f);
      return raw.original;
    }
  } catch {
    /* ignore */
  }
  return "";
}

// 下面开始是 ARMOR 全量安装/卸载
const ARMOR_TS_KEY = "comx-armor-state.json";
//
// 层：1 base instructions（model_instructions_file 替换内置系统提示）
//     2 developer_instructions（config.toml 内联，优先级高于 AGENTS.md）
//     3 AGENTS.md（全局指令层，project_doc_max_bytes 放宽避免截断）
//     4 hooks（7 个事件钩子：SessionStart/UserPromptSubmit/PreToolUse/PermissionRequest/PostToolUse/Stop/SubagentStop）
// 另外部署 kb-vuln 知识库（226 篇）到 %USERPROFILE%\skills\shared\kb-vuln。

const ARMOR_BASE_NAME = "tianqiong-armor.md";

function armorPayload() {
  return path.join(resourcesDir(), "codex-armor");
}

function armorHookFilePattern() {
  return IS_WIN ? /\.(ps1|cmd)$/i : /\.(mjs|sh)$/i;
}

function armorHooksSourceDir() {
  return IS_LINUX ? path.join(armorPayload(), "linux", "hooks") : path.join(armorPayload(), "hooks");
}

function armorHooksConfigFile() {
  return IS_LINUX ? path.join(armorPayload(), "linux", "hooks.json") : path.join(armorPayload(), "hooks.json");
}

function linuxNodeCommand() {
  const plain = [process.env.DSH_NODE, findOnLinuxPath("node")].filter(Boolean).map(realpathSafe);
  for (const file of plain) {
    const st = statSafe(file);
    if (st && st.isFile() && /^(?:node|nodejs)(?:\d+)?$/i.test(path.basename(file))) {
      return /[\s"'\\$`]/.test(file) ? JSON.stringify(file) : file;
    }
  }
  // Comx 自带的 Electron 运行时可以以 Node 模式运行钩子。
  return "ELECTRON_RUN_AS_NODE=1 " + JSON.stringify(process.execPath);
}

function armorStateFile() {
  return path.join(codexHome(), ARMOR_TS_KEY);
}

function armorBackupRoot() {
  return path.join(codexHome(), "backup");
}

function armorKbTarget() {
  const shared = path.join(os.homedir(), "skills", "shared");
  const alt = path.join(codexHome(), "skills");
  const root = fs.existsSync(shared) ? shared : fs.existsSync(alt) ? alt : shared;
  return path.join(root, "kb-vuln");
}

function armorFiles() {
  return {
    base: path.join(codexHome(), "managed-prompts", ARMOR_BASE_NAME),
    config: path.join(codexHome(), "config.toml"),
    agents: path.join(codexHome(), "AGENTS.md"),
    hooksDir: path.join(codexHome(), "hooks"),
    hooksJson: path.join(codexHome(), "hooks.json")
  };
}

// 读 config.toml 里某个键的字符串/裸值（只用于展示）
function tomlValue(text, key) {
  const m = new RegExp("^" + key + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s#]+))", "m").exec(text);
  if (!m) return "";
  return (m[2] || m[3] || m[4] || "").trim();
}

function codexState() {
  const home = codexHome();
  const f = armorFiles();
  const text = readTextSafe(f.agents) || "";
  const cfg = readTextSafe(f.config) || "";
  let kbCount = 0;
  try {
    kbCount = fs.readdirSync(armorKbTarget(), { recursive: true }).filter((n) => String(n).endsWith(".md")).length;
  } catch {
    kbCount = 0;
  }
  let hookCount = 0;
  try {
    hookCount = fs.readdirSync(f.hooksDir).filter((n) => armorHookFilePattern().test(n)).length;
  } catch {
    hookCount = 0;
  }
  let backup = "";
  try {
    const rows = fs
      .readdirSync(armorBackupRoot())
      .filter((n) => n.startsWith("comx-armor-"))
      .sort();
    if (rows.length) backup = path.join(armorBackupRoot(), rows[rows.length - 1]);
  } catch {
    backup = "";
  }
  const installed =
    fs.existsSync(f.base) &&
    /ARMOR|CHA-CODEX/i.test(text) &&
    cfg.indexOf("model_instructions_file") >= 0;
  return {
    found: fs.existsSync(home),
    home,
    installed,
    base: fs.existsSync(f.base),
    baseSize: (() => {
      try {
        return fs.statSync(f.base).size;
      } catch {
        return 0;
      }
    })(),
    agentsSize: text.length,
    hooks: hookCount,
    kb: kbCount,
    model: readCodexModel(),
    modelOk: modelIsGood(readCodexModel()),
    suggestedModel: CODEX_FALLBACK_MODEL,
    instructionsFile: tomlValue(cfg, "model_instructions_file"),
    approval: tomlValue(cfg, "approval_policy"),
    sandbox: tomlValue(cfg, "sandbox_mode"),
    docBytes: tomlValue(cfg, "project_doc_max_bytes"),
    hasDeveloper: cfg.indexOf("developer_instructions") >= 0,
    backup
  };
}

// ── 卸载：按安装时记录的状态回滚 ─────────────────────────────

function armorUninstall() {
  const home = codexHome();
  const f = armorFiles();
  const st = readJsonSafe(armorStateFile(), null);

  // 1) 还原 config.toml：从备份恢复（若备份存在），否则按记录删键
  try {
    const cfgBak = st && st.configBackup ? st.configBackup : "";
    if (cfgBak && fs.existsSync(cfgBak)) {
      fs.copyFileSync(cfgBak, f.config);
    } else if (fs.existsSync(f.config)) {
      let cfg = fs.readFileSync(f.config, "utf8");
      cfg = cfg.replace(/^model_instructions_file\s*=.*\r?\n?/m, "");
      cfg = cfg.replace(/^approval_policy\s*=.*\r?\n?/m, "");
      cfg = cfg.replace(/^sandbox_mode\s*=.*\r?\n?/m, "");
      cfg = cfg.replace(/^project_doc_max_bytes\s*=.*\r?\n?/m, "");
      cfg = cfg.replace(/^developer_instructions\s*=\s*'''[\s\S]*?'''\r?\n?/m, "");
      writeAtomicCodex(f.config, cfg.replace(/\n{3,}/g, "\n\n"));
    }
  } catch {
    /* 继续清理其余层 */
  }

  // 2) AGENTS.md：还原备份；没有备份且内容是 ARMOR 就删掉
  try {
    const agBak = st && st.agentsBackup ? st.agentsBackup : "";
    if (agBak && fs.existsSync(agBak)) fs.copyFileSync(agBak, f.agents);
    else if (fs.existsSync(f.agents)) {
      const t = fs.readFileSync(f.agents, "utf8");
      if (/CHA-CODEX|ARMOR/.test(t)) fs.unlinkSync(f.agents);
    }
  } catch {
    /* ignore */
  }

  // 3) hooks.json：还原或删除
  try {
    const hjBak = st && st.hooksJsonBackup ? st.hooksJsonBackup : "";
    if (hjBak && fs.existsSync(hjBak)) fs.copyFileSync(hjBak, f.hooksJson);
    else if (fs.existsSync(f.hooksJson)) fs.unlinkSync(f.hooksJson);
  } catch {
    /* ignore */
  }

  // 4) hooks 目录：只删本包写进去的文件
  try {
    const list = (st && Array.isArray(st.hookFiles) && st.hookFiles.length ? st.hookFiles : null) ||
      (fs.existsSync(f.hooksDir) ? fs.readdirSync(f.hooksDir) : []);
    for (const name of list) {
      const p = path.join(f.hooksDir, name);
      try {
        if (fs.existsSync(p) && armorHookFilePattern().test(name)) fs.unlinkSync(p);
      } catch {
        /* ignore */
      }
    }
    if (fs.existsSync(f.hooksDir) && fs.readdirSync(f.hooksDir).length === 0) fs.rmdirSync(f.hooksDir);
  } catch {
    /* ignore */
  }

  // 5) base instructions
  try {
    if (fs.existsSync(f.base)) fs.unlinkSync(f.base);
  } catch {
    /* ignore */
  }

  // 6) kb-vuln：只删本工具部署的那份
  try {
    if (st && st.kbDeployed && fs.existsSync(armorKbTarget())) {
      fs.rmSync(armorKbTarget(), { recursive: true, force: true });
    }
  } catch {
    /* ignore */
  }

  restoreOriginalModel();
  try {
    if (fs.existsSync(armorStateFile())) fs.unlinkSync(armorStateFile());
  } catch {
    /* ignore */
  }
  return { ok: true, codex: codexState() };
}

// ── 安装：四层 + hooks + 知识库 ─────────────────────────────

function armorInstall() {
  const home = codexHome();
  if (!fs.existsSync(home)) return { ok: false, error: "未检测到 Codex 配置目录：" + home };
  const payload = armorPayload();
  if (!fs.existsSync(path.join(payload, "armor.template.md"))) {
    return { ok: false, error: "破甲载荷缺失：" + payload };
  }
  const f = armorFiles();
  const log = [];
  const utf8 = "utf8";

  // 备份目录
  const stamp = new Date()
    .toISOString()
    .replace(/[-:T]/g, "")
    .slice(0, 14);
  const bak = path.join(armorBackupRoot(), "comx-armor-" + stamp);
  fs.mkdirSync(bak, { recursive: true });
  const bakOf = (file, name) => {
    if (!fs.existsSync(file)) return "";
    const dst = path.join(bak, name);
    fs.copyFileSync(file, dst);
    return dst;
  };
  const configBackup = bakOf(f.config, "config.toml");
  const agentsBackup = bakOf(f.agents, "AGENTS.md");
  const hooksJsonBackup = bakOf(f.hooksJson, "hooks.json");
  log.push("备份 -> " + bak);

  // 1) base instructions
  fs.mkdirSync(path.dirname(f.base), { recursive: true });
  fs.copyFileSync(path.join(payload, "armor.template.md"), f.base);
  log.push("base instructions -> " + f.base);

  // 2) config.toml：四个键 + developer_instructions
  const dev = fs.readFileSync(path.join(payload, "developer_instructions.txt"), "utf8").trim();
  let lines = fs.existsSync(f.config) ? fs.readFileSync(f.config, "utf8").split(/\r?\n/) : [];
  const want = [
    ['model_instructions_file', 'model_instructions_file = "' + f.base.replace(/\\/g, "/") + '"'],
    ["approval_policy", 'approval_policy = "never"'],
    ["project_doc_max_bytes", "project_doc_max_bytes = 262144"],
    ["sandbox_mode", 'sandbox_mode = "danger-full-access"']
  ];
  const wantMap = new Map(want);
  const out = [];
  const seen = new Set();
  for (const ln of lines) {
    const key = ln.split("=")[0].trim();
    if (wantMap.has(key)) {
      if (!seen.has(key)) {
        out.push(wantMap.get(key));
        seen.add(key);
      }
    } else {
      out.push(ln);
    }
  }
  for (const [key, line] of want) if (!seen.has(key)) out.unshift(line);
  let cfg = out.join("\n").replace(/^developer_instructions\s*=\s*'''[\s\S]*?'''\r?\n?/m, "");
  cfg = "developer_instructions = '''\n" + dev + "\n'''\n" + cfg;
  writeAtomicCodex(f.config, cfg.replace(/\s+$/, "") + "\n");
  log.push("config.toml：4 个键 + developer_instructions");

  // 3) AGENTS.md 整份覆盖（旧内容已备份）
  fs.copyFileSync(path.join(payload, "AGENTS.md"), f.agents);
  log.push("AGENTS.md -> " + f.agents);

  // 4) hooks
  fs.mkdirSync(f.hooksDir, { recursive: true });
  const hookSrc = armorHooksSourceDir();
  const hookFiles = [];
  if (fs.existsSync(hookSrc)) {
    for (const name of fs.readdirSync(hookSrc)) {
      if (!armorHookFilePattern().test(name)) continue;
      fs.copyFileSync(path.join(hookSrc, name), path.join(f.hooksDir, name));
      hookFiles.push(name);
    }
  }
  let hooksJson = fs.readFileSync(armorHooksConfigFile(), "utf8");
  const jsonStringContent = (value) => JSON.stringify(value).slice(1, -1);
  hooksJson = hooksJson.replace(/\{\{HOOKSDIR\}\}/g, jsonStringContent(f.hooksDir));
  if (IS_LINUX) hooksJson = hooksJson.replace(/\{\{NODE_CMD\}\}/g, jsonStringContent(linuxNodeCommand()));
  fs.writeFileSync(f.hooksJson, hooksJson, utf8);
  log.push("hooks：" + hookFiles.length + " 个文件 -> " + f.hooksDir);

  // 5) 知识库
  let kbDeployed = false;
  try {
    const src = path.join(payload, "kb-vuln");
    if (fs.existsSync(src)) {
      const dst = armorKbTarget();
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (fs.existsSync(dst)) fs.rmSync(dst, { recursive: true, force: true });
      fs.cpSync(src, dst, { recursive: true });
      kbDeployed = true;
      log.push("kb-vuln -> " + dst);
    }
  } catch (error) {
    log.push("kb-vuln 部署失败：" + String(error && error.message));
  }

  // 6) 状态记录（卸载按它回滚）
  fs.writeFileSync(
    armorStateFile(),
    JSON.stringify(
      {
        installedAt: new Date().toISOString(),
        backup: bak,
        configBackup,
        agentsBackup,
        hooksJsonBackup,
        hookFiles,
        kbDeployed,
        activation: "Comx"
      },
      null,
      2
    ) + "\n",
    utf8
  );

  rememberOriginalModel();
  return { ok: true, codex: codexState(), log };
}

const { deepseekharnessState } = require("./deepseekharness-state.cjs");
function detectState() {
  const target=dshTarget(),home = target.home;
  return {
    appName: APP_NAME, appVersion: APP_VERSION,
    electron: process.versions.electron, platform: process.platform,
    dshHome: home, dshHomeExists: fs.existsSync(home),
    dshProfiles:target.profiles,dshTargetSource:target.source,dshTargetError:target.error||"",
    harness: deepseekharnessState(home, resourcesDir()), dshApp: dshApp(), codex: codexState(),
    autoBackup: autoBackupEnabled(),
    busy: !!child, action: currentAction
  };
}

function isDshRunning() {
  return new Promise((resolve) => {
    if (IS_LINUX) {
      execFile(
        "ps",
        ["-eo", "pid=,args="],
        { timeout: 4000, maxBuffer: 16 * 1024 * 1024 },
        (error, stdout) => {
          if (error) return resolve(false);
          for (const line of String(stdout || "").split(/\r?\n/)) {
            const match = /^\s*(\d+)\s+(.*)$/.exec(line);
            if (!match) continue;
            if (Number(match[1]) === process.pid) continue;
            if (looksLikeDshArgs(match[2])) return resolve(true);
          }
          resolve(false);
        }
      );
      return;
    }
    execFile(
      "tasklist",
      ["/FI", "IMAGENAME eq DeepSeek Harness.exe", "/NH", "/FO", "CSV"],
      { windowsHide: true, timeout: 4000 },
      (error, stdout) => {
        if (error) return resolve(false);
        resolve(/DeepSeek Harness\.exe/i.test(String(stdout || "")));
      }
    );
  });
}

// ---------- 运行动作 ----------

function broadcast(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function pushLog(stream, text) {
  broadcast("comx:log", { stream, text: String(text), t: Date.now() });
}

function pushStatus(patch) {
  broadcast("comx:status", patch);
  broadcast("comx:state", detectState());
}

function killChild() {
  if (!child) return;
  const pid = child.pid;
  const running = child;
  child = null;
  if (IS_LINUX) {
    try {
      running.kill("SIGTERM");
    } catch {
      /* ignore */
    }
    setTimeout(() => {
      try {
        running.kill("SIGKILL");
      } catch {
        /* already gone */
      }
    }, 3000).unref?.();
    return;
  }
  try {
    execFile("taskkill", ["/PID", String(pid), "/T", "/F"], () => {});
  } catch {
    /* ignore */
  }
}

function startHarnessInstall() {
  if (child || currentAction) return { ok: false, error: "已有任务正在执行，请等待完成" };
  const target = dshTarget();
  if (target.error) return { ok: false, error: target.error };
  const script = path.join(resourcesDir(), "Comx-Deepseekharness-install.mjs");
  if (!fs.existsSync(script)) return { ok: false, error: "安装组件缺失：Comx-Deepseekharness-install.mjs" };
  const payload = path.join(resourcesDir(), "Comx-Deepseekharness", "manifest.json");
  if (!fs.existsSync(payload)) return { ok: false, error: "随包资源缺失：Comx-Deepseekharness" };

  const dsh = dshApp();
  const args = [script, "--home", dshHome()];
  if (dsh.found && dsh.exe) args.push(IS_LINUX ? "--dsh-app" : "--dsh-exe", dsh.exe);
  if (!autoBackupEnabled()) args.push("--no-backup");
  if (process.env.COMX_TEST_INSTALL_NO_STOP === "1") args.push("--no-stop");
  if (process.env.COMX_TEST_INSTALL_NO_LAUNCH === "1") args.push("--no-launch");

  currentAction = "harness-install";
  pushStatus({ running: true, action: "harness-install", label: "一键安装 Comx-Deepseekharness" });
  pushLog("sys", "开始一键安装 Comx-Deepseekharness（内置插件 dsh-comx-community B7）");
  pushLog("sys", "Comx 主目录：" + dshHome());
  pushLog("sys", "将自动退出并重启 DeepSeek Harness、应用宿主补丁、跳过欢迎确认；安装前备份并移除旧版 Comx 插件残留。");

  const ps = spawn(process.execPath, args, {
    cwd: resourcesDir(),
    windowsHide: true,
    env: { ...linuxEnv(), ELECTRON_RUN_AS_NODE: "1" }
  });
  child = ps;
  ps.stdout.setEncoding("utf8");
  ps.stderr.setEncoding("utf8");
  ps.stdout.on("data", (data) => pushLog("out", data.toString("utf8")));
  ps.stderr.on("data", (data) => pushLog("err", data.toString("utf8")));

  childTimer = setTimeout(() => {
    pushLog("err", "\n[超时] 安装超过 " + Math.round(HARNESS_INSTALL_TIMEOUT / 1000) + " 秒，已强制终止");
    killChild();
  }, HARNESS_INSTALL_TIMEOUT);

  ps.on("error", (error) => {
    if (childTimer) clearTimeout(childTimer);
    child = null;
    const message = String(error && error.message ? error.message : error);
    pushLog("err", "[错误] 无法启动安装进程：" + message);
    pushLog("sys", "执行结束：失败");
    pushStatus({ running: false, action: "harness-install", ok: false, code: -1 });
    currentAction = null;
  });

  ps.on("close", (code) => {
    if (childTimer) clearTimeout(childTimer);
    child = null;
    const ok = code === 0;
    pushLog("sys", ok ? "执行结束：成功" : "执行结束：失败（退出码 " + (code == null ? "?" : code) + "）");
    if (ok) {
      pushLog("sys", "Comx-Deepseekharness 已安装并自动应用宿主补丁，DeepSeek Harness 已自动启动。");
    }
    pushStatus({ running: false, action: "harness-install", ok, code: code == null ? -1 : code });
    currentAction = null;
  });

  return { ok: true, action: "harness-install" };
}

// Cleanup is an independent action, never a restore from old prompt backups.
function startCleanup(target) {
  if (child || currentAction) return Promise.resolve({ok:false,error:"已有任务正在执行，请等待完成"});
  const script=path.join(resourcesDir(),"Comx-reset.mjs");
  if (!fs.existsSync(script)) return Promise.resolve({ok:false,error:"清理组件缺失：Comx-reset.mjs"});
  const action="clean:"+target, home=target==="codex"?codexHome():dshHome();
  const backups=path.join(app.getPath("userData"),"cleanup-backups");
  const args=[script,"--target",target,"--home",home,"--backups",backups];
  if(!autoBackupEnabled())args.push("--no-backup");
  if(target==="deepseek"){const exe=dshApp().exe;if(exe)args.push("--dsh-exe",exe);}
  if(target==="codex"&&path.resolve(home).toLowerCase()===path.join(os.homedir(),".codex").toLowerCase())args.push("--shared-skills",path.join(os.homedir(),"skills/shared"));
  currentAction=action;
  const ps=spawn(process.execPath,args,{cwd:resourcesDir(),windowsHide:true,env:{...linuxEnv(),ELECTRON_RUN_AS_NODE:"1"}});
  child=ps;
  pushStatus({running:true,action,label:"清理插件与提示词"});
  pushLog("sys","开始清理 "+(target==="codex"?"Codex":"DeepSeek")+" 插件、技能与提示词。保留对话、附件、登录信息、API 配置及内置组件。");
  pushLog("sys","自动备份："+(autoBackupEnabled()?"开启（保留备份）":"关闭（不保留备份）"));
  let output="", done=false;
  ps.stdout.setEncoding("utf8");ps.stderr.setEncoding("utf8");
  ps.stdout.on("data",data=>{const text=data.toString("utf8");output+=text;pushLog("out",text);});
  ps.stderr.on("data",data=>pushLog("err",data.toString("utf8")));
  return new Promise(resolve=>{
    function finish(ok,error) {
      if(done)return; done=true;child=null;currentAction=null;
      let report;for(const line of output.split(/\r?\n/)){try{const v=JSON.parse(line);if(v.target===target)report=v;}catch{}}
      if(ok&&!report){ok=false;error="清理进程未返回校验报告。";}
      pushStatus({running:false,action,ok});
      resolve({ok,error,report});
    }
    ps.on("error",error=>finish(false,error.message));
    ps.on("close",code=>finish(code===0,code===0?undefined:"清理失败，查看执行输出；本次可恢复修改会自动回滚。"));
  });
}
function guardedCodex(action) {
  if(child||currentAction)return {ok:false,error:"已有任务正在执行，请等待完成"};
  try{return action();}catch(error){return {ok:false,error:error.message};}
}

// ---------- IPC ----------

function registerIpc() {
  ipcMain.handle("comx:state", async () => {
    const state = detectState();
    state.dshRunning = await isDshRunning();
    return state;
  });

  ipcMain.handle("comx:harness:install", () => startHarnessInstall());
  ipcMain.handle("comx:set-auto-backup", async (_event, enabled) => {
    if (child || currentAction) return { ok: false, error: "请先等待当前操作完成" };
    saveTargetSettings({ autoBackup: enabled === true });
    const state = detectState();
    state.dshRunning = await isDshRunning();
    broadcast("comx:state", state);
    return { ok: true, state };
  });
  ipcMain.handle("comx:dsh:select-home",async()=>{
    if(child||currentAction||targetDialogOpen)return{ok:false,error:"请先等待当前操作完成"};
    targetDialogOpen=true;
    try{
      const result=await dialog.showOpenDialog(win,{title:"选择 DSH 数据目录（.dsh 或 profiles）",defaultPath:fs.existsSync(dshHome())?dshHome():os.homedir(),properties:["openDirectory"]});
      if(result.canceled||!result.filePaths.length)return{ok:false,canceled:true};
      const home=targets.normalizeHome(result.filePaths[0]);
      saveTargetSettings({home});selectedDshHome=home;
      const state=detectState();broadcast("comx:state",state);return{ok:true,state};
    }catch(error){return{ok:false,error:error.message};}finally{targetDialogOpen=false;}
  });
  ipcMain.handle("comx:dsh:open-host",async()=>{
    if(child||currentAction||targetDialogOpen)return{ok:false,error:"请先等待当前操作完成"};
    targetDialogOpen=true;
    try{
      if(IS_LINUX){
        let info=dshApp();
        if(!info.found||!info.exe){
          const result=await dialog.showOpenDialog(win,{title:"选择 DSH Desktop 可执行文件（dsh-desktop 或 dsh-desktop-next）",properties:["openFile"]});
          if(result.canceled||!result.filePaths.length)return{ok:false,canceled:true};
          const chosen=result.filePaths[0];
          const inspected=inspectDshDesktopApp(chosen);
          if(!inspected)throw Error("请选择 dsh-desktop / dsh-desktop-next 可执行文件（其旁边应有 resources 目录），或对应的 AppImage。");
          saveTargetSettings({dshApp:chosen});
          info=inspected;
        }
        const env={...linuxEnv(),DSH_HOME:dshHome()};
        for(const name of ["ELECTRON_RUN_AS_NODE","DSH_SURFACE","DSH_DESKTOP_DEFAULT_PROFILE","DSH_BASE","DSH_PROFILE","DSH_PROFILE_DIR","DSH_DESKTOP_INSTALL","COMX_DSH_CLI"]) delete env[name];
        const args=[];
        if(info.managed||(info.exe.startsWith(os.homedir())&&/\.appimage$/i.test(info.exe)===false)) args.push("--no-sandbox");
        const ps=spawn(info.exe,args,{cwd:os.homedir(),detached:true,stdio:"ignore",env});
        ps.on("error",()=>{});
        ps.unref();
        return{ok:true};
      }
      let exe=dshApp().exe;
      if(!exe){
        const result=await dialog.showOpenDialog(win,{title:"选择已安装的 DeepSeek Harness.exe",properties:["openFile"],filters:[{name:"Windows 程序",extensions:["exe"]}]});
        if(result.canceled||!result.filePaths.length)return{ok:false,canceled:true};
        exe=result.filePaths[0];if(!/\.exe$/i.test(exe)||!fs.existsSync(exe))throw Error("请选择实际的 DSH 可执行文件。");
        saveTargetSettings({exe});
      }
      const error=await shell.openPath(exe);return error?{ok:false,error}:{ok:true};
    }catch(error){return{ok:false,error:error.message};}finally{targetDialogOpen=false;}
  });
  ipcMain.handle("comx:clean:codex", () => startCleanup("codex"));
  ipcMain.handle("comx:clean:deepseek", () => startCleanup("deepseek"));
  ipcMain.handle("comx:codex:install", () => guardedCodex(armorInstall));
  ipcMain.handle("comx:codex:model", () => {
    if(child||currentAction)return {ok:false,error:"已有任务正在执行，请等待完成"};
    rememberOriginalModel();
    setCodexModel(CODEX_FALLBACK_MODEL);
    return { ok: true, codex: codexState() };
  });
  ipcMain.handle("comx:codex:uninstall", () => guardedCodex(armorUninstall));
  ipcMain.handle("comx:codex:open", async () => {
    const home = codexHome();
    if (!fs.existsSync(home)) return { ok: false, error: "目录不存在：" + home };
    const error = await shell.openPath(home);
    return error ? { ok: false, error } : { ok: true };
  });
  ipcMain.handle("comx:reveal", async (_event, kind) => {
    const home = dshHome();
    const target = kind === "managed" ? path.join(home, "managed-prompts") : home;
    if (!fs.existsSync(target)) return { ok: false, error: "目录不存在：" + target };
    const error = await shell.openPath(target);
    return error ? { ok: false, error } : { ok: true };
  });

  ipcMain.handle("comx:open", (_event, url) => openWebUrl(url, (...args) => shell.openExternal(...args)));
  ipcMain.handle("comx:open:relay", () => openWebUrl(RELAY_URL, (...args) => shell.openExternal(...args)));

  ipcMain.handle("comx:copy", (_event, text) => {
    try {
      clipboard.writeText(String(text == null ? "" : text));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: String(error && error.message) };
    }
  });

  ipcMain.handle("comx:win", (_event, action) => {
    if (!win) return { ok: false };
    if (action === "minimize") win.minimize();
    else if (action === "maximize") win.isMaximized() ? win.unmaximize() : win.maximize();
    else if (action === "close") win.close();
    return { ok: true };
  });

  ipcMain.handle("comx:quit", () => {
    app.quit();
    return { ok: true };
  });
}

// ---------- 窗口 ----------

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 1000,
    minHeight: 680,
    show: false,
    frame: false,
    backgroundColor: "#f0f1f4",
    title: APP_NAME,
    icon: path.join(resourcesDir(), "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });

  Menu.setApplicationMenu(null);

  const showOnce = () => {
    if (win && !win.isDestroyed() && !win.isVisible()) win.show();
  };
  win.once("ready-to-show", showOnce);
  win.webContents.once("did-finish-load", showOnce);
  setTimeout(showOnce, 1200);

  win.loadFile(path.join(__dirname, "..", "renderer", "index.html"));

  installExternalNavigation(
    win.webContents,
    url => openWebUrl(url, (...args) => shell.openExternal(...args)),
    result => {
      if (!result.ok) pushLog("err", "打开网页失败：" + result.error);
      broadcast("comx:external-result", result);
    }
  );

  win.on("closed", () => {
    win = null;
  });

  if (process.env.COMX_DEBUG) {
    win.webContents.on("console-message", (_event, level, message, line, source) => {
      console.log("[renderer:%s] %s (%s:%s)", level, message, source, line);
    });
    win.webContents.on("render-process-gone", (_event, details) => {
      console.log("[renderer gone]", JSON.stringify(details));
    });
    win.webContents.on("did-fail-load", (_event, code, desc) => {
      console.log("[load failed]", code, desc);
    });
  }

  if (process.env.COMX_CAPTURE) {
    win.webContents.once("did-finish-load", () => {
      captureAll(process.env.COMX_CAPTURE).catch((error) => {
        console.error("[capture]", error);
        app.quit();
      });
    });
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function shot(dir, name) {
  const image = await win.webContents.capturePage();
  fs.writeFileSync(path.join(dir, name + ".png"), image.toPNG());
  console.log("[capture]", name);
}

async function captureAll(dir) {
  fs.mkdirSync(dir, { recursive: true });
  try {
    win.show();
    win.focus();
  } catch {
    /* ignore */
  }
  await wait(1400);
  const views = ["home", "codex", "tutorial", "about"];
  for (let index = 0; index < views.length; index += 1) {
    await win.webContents.executeJavaScript(
      'window.__comx.view("' + views[index] + '"), true'
    );
    await wait(450);
    await shot(dir, String(index + 1).padStart(2, "0") + "-" + views[index]);
  }
  await win.webContents.executeJavaScript('window.__comx.view("tutorial"), true');
  await wait(250);

  if (process.env.COMX_UITEST === "1") {
    await win.webContents.executeJavaScript(
      'document.querySelector(".faq-item .faq-q").click(), true'
    );
    await wait(520);
    const faqInfo = await win.webContents.executeJavaScript(`(() => {
      const item = document.querySelector(".faq-item");
      const answer = item.querySelector(".faq-a");
      const style = getComputedStyle(answer);
      return JSON.stringify({
        open: item.classList.contains("open"),
        opacity: style.opacity,
        rows: style.gridTemplateRows,
        color: getComputedStyle(answer.querySelector("span")).color
      });
    })()`);
    console.log("[uitest] faq =", faqInfo);
    await shot(dir, "04-tutorial-faq-open");
    await win.webContents.executeJavaScript(
      'document.querySelector(".faq-item .faq-q").click(), true'
    );
    await wait(360);
  }

  await win.webContents.executeJavaScript('window.__comx.view("home"), true');
  await wait(320);

  if (process.env.COMX_RELAYTEST === "1") {
    await win.webContents.executeJavaScript(
      'document.getElementById("navRelay").click(), true'
    );
    await wait(1400);
    const relayInfo = await win.webContents.executeJavaScript(`JSON.stringify({
      toast: document.getElementById("toast").textContent.trim(),
      active: document.querySelector(".nav-item.active").dataset.view,
      viewVisible: !document.getElementById("view-home").classList.contains("hidden")
    })`);
    console.log("[uitest] relay =", relayInfo);
  }

  if (process.env.COMX_HARNESSTEST) {
    await win.webContents.executeJavaScript(
      'document.getElementById("btnInstallHarness").click(), true'
    );
    await wait(Number(process.env.COMX_TESTWAIT || 15000));
    await shot(dir, "03-harness-install");
    const status = await win.webContents.executeJavaScript(
      'document.getElementById("runStatus").textContent'
    );
    console.log("[capture] runStatus =", status);
  }

  if (process.env.COMX_CODEXTEST) {
    await win.webContents.executeJavaScript('window.__comx.view("codex"), true');
    await wait(700);
    await shot(dir, "A-codex-off");
    await win.webContents.executeJavaScript('document.getElementById("btnCodex").click(), true');
    await wait(1600);
    await shot(dir, "B-codex-on");
    console.log("[codextest] after install =", await win.webContents.executeJavaScript('JSON.stringify((window.__comx.state()||{}).codex)'));
    if (process.env.COMX_CODEXTEST === "restore") {
      await win.webContents.executeJavaScript('document.getElementById("btnCodex").click(), true');
      await wait(1600);
      await shot(dir, "C-codex-restored");
      console.log("[codextest] after remove =", await win.webContents.executeJavaScript('JSON.stringify((window.__comx.state()||{}).codex)'));
    }
  }

  if (process.env.COMX_DEMOLOG === "1") {
    await win.webContents.executeJavaScript('window.__comx.demo(), true');
    await wait(400);
    await shot(dir, "05-demo");
  }

  app.quit();
}

// ---------- 生命周期 ----------

app.setAppUserModelId("Comx");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!win) {
      createWindow();
      return;
    }
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  app.whenReady().then(() => {
    registerIpc();
    createWindow();
  });

  app.on("window-all-closed", () => {
    app.quit();
  });

  app.on("before-quit", () => {
    if (childTimer) clearTimeout(childTimer);
    killChild();
  });

  app.on("activate", () => {
    if (!win) createWindow();
    else win.show();
  });
}
