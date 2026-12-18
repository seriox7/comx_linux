import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {atomicWrite, retry} from './Comx-files.mjs';

const require = createRequire(import.meta.url);
const TOML = require('./cleanup-libs/smol-toml/dist/index.cjs');
const YAML = require('./cleanup-libs/yaml/dist/index.js');
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
const stat = file => { try { return fs.lstatSync(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const inside = (base, file) => { const rel = path.relative(base, file); return !!rel && !rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel); };
const same = (a, b) => {
  const left = path.resolve(a), right = path.resolve(b);
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
};
const protectedLeaf = /^(sessions?|archived_sessions|attachments?|conversations?|history|storages?|indexeddb|local storage|session storage|network|cookies|credentials?|auth\.json|.*\.(sqlite|sqlite-wal|sqlite-shm|db|db-wal|db-shm))$/i;
const nativeMarketplaces = new Set(['openai-bundled', 'openai-primary-runtime']);
const promptKeys = new Set(['developer_instructions', 'model_instructions_file', 'instructions', 'instructions_file', 'instruction_file', 'experimental_instructions_file', 'user_instructions', 'base_instructions', 'system_prompt', 'system_prompt_file', 'prompt', 'prompt_file', 'custom_prompts', 'custom_instructions', 'project_doc_fallback_filenames', 'notify', 'hooks', 'hooks_file', 'hooks_json', 'rules', 'rules_file', 'skills', 'agents']);

// Every ancestor is checked, including the home itself. Junctions never become
// implicit cleanup scope; referenced files outside the selected home are detached only.
function safePath(base, file) {
  base = path.resolve(base); file = path.resolve(file);
  if (!inside(base, file)) throw Error('清理路径越界：' + file);
  let cursor = file;
  while (true) {
    if (stat(cursor)?.isSymbolicLink()) throw Error('保留链接路径：' + file);
    const parent = path.dirname(cursor); if (parent === cursor) break; cursor = parent;
  }
  return file;
}
function validateHome(home) {
  home = path.resolve(home);
  if (same(home, path.parse(home).root) || same(home, os.homedir()) || inside(home, os.homedir())) throw Error('清理目录不能是磁盘根目录或用户目录。');
  safePath(home, path.join(home, '.Comx-path-check'));
  return home;
}
function sanitizeCodex(data) {
  let changed = false;
  function clean(config) {
    if (!config || typeof config !== 'object' || Array.isArray(config)) return;
    for (const key of promptKeys) if (Object.hasOwn(config, key)) { delete config[key]; changed = true; }
    for (const key of ['plugins', 'marketplaces']) {
      if (!config[key] || typeof config[key] !== 'object') continue;
      for (const name of Object.keys(config[key])) {
        const native = key === 'marketplaces' ? nativeMarketplaces.has(name) : nativeMarketplaces.has(name.split('@').at(-1));
        if (!native) { delete config[key][name]; changed = true; }
      }
      if (!Object.keys(config[key]).length) { delete config[key]; changed = true; }
    }
    if (config.mcp_servers) {
      for (const [name, server] of Object.entries(config.mcp_servers)) {
        const native = name === 'node_repl' && server?.env?.NODE_REPL_TRUSTED_SERVICES && server?.env?.CODEX_CLI_PATH;
        if (!native) { delete config.mcp_servers[name]; changed = true; }
      }
      if (!Object.keys(config.mcp_servers).length) { delete config.mcp_servers; changed = true; }
    }
    if (config.features) for (const key of ['hooks', 'shell_hooks', 'custom_prompts', 'experimental_hooks']) {
      if (Object.hasOwn(config.features, key)) { delete config.features[key]; changed = true; }
    }
    if (config.profiles) for (const profile of Object.values(config.profiles)) clean(profile);
    if (config.projects) for (const project of Object.values(config.projects)) clean(project);
  }
  clean(data); return changed;
}
const dshPromptKeys = new Set(['systemPrompt', 'system_prompt', 'developerInstructions', 'instructions', 'instructionsFile', 'prompt', 'promptFile', 'customPrompt', 'customPrompts', 'customSkillDirs', 'skillDirs', 'mcpServers', 'hooks']);
function scrubConfigNode(node) {
  if (YAML.isMap(node)) {
    for (const pair of [...node.items]) {
      const key = String(pair.key.value);
      if (dshPromptKeys.has(key)) node.delete(key);
      else if (!/^(providers|credentials|accounts|auth|models|env)$/i.test(key)) scrubConfigNode(pair.value);
    }
  } else if (YAML.isSeq(node)) for (const item of node.items) scrubConfigNode(item);
}
function stripManagedDshText(text) {
  let out = text;
  out = out.replace(/# COMX-DEEPSEEKHARNESS:(?:MODES|AUTOAPPLY):BEGIN[\s\S]*?# COMX-DEEPSEEKHARNESS:(?:MODES|AUTOAPPLY):END[^\r\n]*(?:\r?\n)?/g, '');
  out = out.replace(/^# COMX-DEEPSEEKHARNESS:[A-Z]+:(?:BEGIN|END)\s*\r?\n/gm, '');
  out = out.replace(/^# (?:>>>|<<<) COMX-PRESET\b.*(?:\r?\n)?/gm, '');
  out = out.replace(/^- id: agent-preset-registry\r?\n  name: "@deepseek-ai\/dsh-agent-preset-registry"\r?\n  config:\r?\n    default: (?:unrestricted|redteam)\r?\n?/gm, '');
  out = out.replace(/^- id: agent-preset-registry\r?\n  config:\r?\n    default: (?:unrestricted|redteam)\r?\n?/gm, '');
  return out;
}
function restoreLegacyHostPresetFilter({dshExe, log = () => {}}) {
  const candidates = [];
  if (process.platform === 'win32') {
    if (dshExe) {
      const dir = path.dirname(path.resolve(dshExe));
      candidates.push(path.join(dir, 'resources', 'app', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-agent-preset-registry', 'lib', 'index.js'));
    }
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    for (const base of [local, programFiles]) {
      candidates.push(path.join(base, 'Programs', 'DeepSeek Harness', 'resources', 'app', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-agent-preset-registry', 'lib', 'index.js'));
      candidates.push(path.join(base, 'DeepSeek Harness', 'resources', 'app', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-agent-preset-registry', 'lib', 'index.js'));
    }
  } else {
    // Linux/Ubuntu: dshExe is the dsh CLI entry (npm global or the user-owned
    // copy under ~/.local/share/dsh-comx/hosts). Walk its ancestors to find the
    // installed @deepseek-ai scope without following unrelated directories.
    const addFrom = (raw) => {
      if (!raw) return;
      // DSH Desktop (anywhere-labs/dsh-desktop): stable/NEXT keep the host
      // packages under <app>/resources/app/node_modules/@deepseek-ai.
      try {
        const desktopDir = path.dirname(fs.realpathSync(raw));
        const desktopScope = path.join(desktopDir, 'resources', 'app', 'node_modules', '@deepseek-ai');
        candidates.push(path.join(desktopScope, 'dsh-agent-preset-registry', 'lib', 'index.js'));
        candidates.push(path.join(desktopDir, 'resources', 'app', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-agent-preset-registry', 'lib', 'index.js'));
      } catch {}
      let dir;
      try { dir = path.dirname(fs.realpathSync(raw)); } catch { dir = path.dirname(path.resolve(raw)); }
      for (let i = 0; i < 16; i++) {
        for (const rel of [
          ['node_modules', '@deepseek-ai', 'dsh-agent-preset-registry', 'lib', 'index.js'],
          ['@deepseek-ai', 'dsh-agent-preset-registry', 'lib', 'index.js'],
          ['dsh-agent-preset-registry', 'lib', 'index.js']
        ]) candidates.push(path.join(dir, ...rel));
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
      }
    };
    addFrom(process.env.COMX_DSH_CLI);
    addFrom(process.env.DSH_BASE);
    addFrom(dshExe);
  }
  for (const file of new Set(candidates)) {
    if (!fs.existsSync(file)) continue;
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    if (!text.includes('/* COMX_ONLY_MODES */')) return { ok: true, changed: false };
    try {
      const backup = file + '.comx-modes.bak';
      let next = text.replace('.filter((row) => row.id === "redteam" || row.id === "unrestricted") /* COMX_ONLY_MODES */', '');
      if (fs.existsSync(backup)) {
        const restored = fs.readFileSync(backup, 'utf8');
        if (!restored.includes('/* COMX_ONLY_MODES */')) next = restored;
      }
      if (next.includes('/* COMX_ONLY_MODES */')) return { ok: false, error: '旧模式过滤补丁未能还原' };
      const tmp = file + '.comx-tmp';
      fs.writeFileSync(tmp, next, 'utf8');
      fs.renameSync(tmp, file);
      try { if (fs.existsSync(backup)) fs.unlinkSync(backup); } catch {}
      log('已恢复 DSH 官方模式列表。');
      return { ok: true, changed: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }
  return { ok: true, changed: false };
}
function sanitizeDsh(text, file) {
  text = stripManagedDshText(text);
  // AST edits retain !!js tags as inert YAML nodes; they are never evaluated.
  const doc = YAML.parseDocument(text);
  if (doc.errors.length) throw Error('配置解析失败（未开始清理）：' + file);
  if (doc.contents == null) return text;
  if (!YAML.isSeq(doc.contents)) throw Error('不支持的插件配置结构（未开始清理）：' + file);
  const before = doc.toString();
  function cleanList(list, patch) {
    list.items = list.items.filter(node => {
      if (!YAML.isMap(node)) throw Error('插件配置项格式错误：' + file);
      const name = node.get('name'); const id = String(node.get('id') || '');
      if (name && (typeof name !== 'string' || !name.startsWith('@deepseek-ai/'))) return false;
      if (name === '@deepseek-ai/dsh-agent-preset' || /^preset-/.test(id)) return false;
      // An insertion in a user patch is a user-added plugin/preset, even if it
      // reuses a native package. Dropping the insertion restores native defaults.
      if (patch && node.has('insert')) return false;
      if (/agent-(system-)?prompt|prompt-inject|agent-presets|custom-skills|mcp-servers/.test(String(name || id))) return false;
      scrubConfigNode(node.get('config', true));
      return true;
    });
  }
  cleanList(doc.contents, /patch/.test(path.basename(file)));
  const next = doc.toString(); return next === before ? text : next;
}

export function planReset({target, home, sharedSkills}) {
  if (!['codex', 'deepseek'].includes(target)) throw Error('未知清理对象。');
  home = validateHome(home);
  const operations = [], directories = new Set(), skipped = [], seen = new Set();
  function capture(base, file, after = null) {
    file = safePath(base, file);
    if (seen.has(file)) throw Error('重复清理目标：' + file);
    const st = stat(file); if (!st) return;
    if (!st.isFile()) throw Error('预期为普通文件：' + file);
    const before = fs.readFileSync(file);
    if (after !== null && before.equals(Buffer.from(after))) return;
    seen.add(file);
    operations.push({base, file, bytes:before.length, hash:digest(before), after:after === null ? null : Buffer.from(after)});
  }
  function remove(base, rel) {
    const file = path.resolve(base, rel);
    try { safePath(base, file); } catch (e) { skipped.push({path:file, reason:e.message}); return; }
    const st = stat(file); if (!st) return;
    if (protectedLeaf.test(path.basename(file))) { skipped.push({path:file, reason:'保留会话、附件或数据库'}); return; }
    if (st.isDirectory()) {
      directories.add(file);
      for (const name of fs.readdirSync(file)) remove(base, path.relative(base, path.join(file, name)));
    } else if (st.isFile()) capture(base, file);
  }
  function children(rel, keep = () => false) {
    const root = path.join(home, rel);
    try { safePath(home, root); } catch (e) { skipped.push({path:root, reason:e.message}); return; }
    if (!stat(root)?.isDirectory()) return;
    for (const name of fs.readdirSync(root)) if (!keep(name)) remove(home, path.join(rel, name));
  }
  function edit(rel, transform) {
    const file = path.join(home, rel); safePath(home, file);
    if (!stat(file)) return;
    const text = fs.readFileSync(file, 'utf8'); capture(home, file, transform(text, file));
  }
  for (const file of ['AGENTS.md', 'AGENTS.override.md', 'instructions.md', 'prompt.md', 'system-prompt.md', 'developer_instructions.txt', 'hooks.json', 'mcp.json', '.mcp.json']) remove(home, file);
  for (const dir of ['managed-prompts', 'prompts', 'custom-instructions', 'hooks', 'commands', 'rules', 'agents', 'skills-disabled']) remove(home, dir);
  children('skills', name => name === '.system');
  if (target === 'codex') {
    edit('config.toml', text => {
      let config; try { config = TOML.parse(text); } catch { throw Error('config.toml 解析失败，未开始清理。'); }
      if (!sanitizeCodex(config)) return text;
      const next = TOML.stringify(config); TOML.parse(next); return next;
    });
    for (const file of ['comx-armor-state.json', 'comx-model.json']) remove(home, file);
    children('plugins', name => name === 'cache' || name === '.plugin-appserver');
    children('plugins/cache', name => nativeMarketplaces.has(name));
    if (sharedSkills) {
      const root = validateHome(sharedSkills);
      if (same(root, home) || inside(home, root) || inside(root, home)) throw Error('共享技能目录与主目录重叠。');
      remove(root, 'kb-vuln');
    }
  } else {
    for (const rel of ['.agent-presets', 'Comx', 'Comx-core', 'Comx-Deepseekharness', 'comx-harness', 'comx-engine', 'dsh-comx', 'dsh-comx-community', 'redteam/skills', 'redteam/preset-declare.json', 'prompt-inject.md', 'dsh-prompt-inject.json', 'motion-skills-install.json']) remove(home, rel);
    children('plugins'); children('extensions');
    const profiles = path.join(home, 'profiles'); safePath(home, profiles);
    if (stat(profiles)?.isDirectory()) for (const entry of fs.readdirSync(profiles, {withFileTypes:true})) {
      if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name === 'node_modules') continue;
      const base = path.join('profiles', entry.name);
      for (const config of ['cordis.yml', 'cordis.yaml', 'cordis.patch.yml', 'cordis.patch.yaml']) edit(path.join(base, config), sanitizeDsh);
      edit(path.join(base, 'package.json'), (text, file) => {
        let pkg; try { pkg = JSON.parse(text); } catch { throw Error('插件清单解析失败：' + file); }
        let changed = false;
        for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
          if (pkg[field] && Object.keys(pkg[field]).length) { delete pkg[field]; changed = true; }
        }
        const bundles = pkg?.dsh?.profile?.bundles;
        if (Array.isArray(bundles)) {
          const kept = bundles.filter(name => typeof name === 'string' && name.startsWith('@deepseek-ai/'));
          if (kept.length !== bundles.length) { pkg.dsh.profile.bundles = kept; changed = true; }
        }
        return changed ? JSON.stringify(pkg, null, 2) + '\n' : text;
      });
      for (const rel of ['node_modules', 'plugins', 'extensions', 'skills', 'skills-disabled', 'prompts', 'managed-prompts', '.agent-presets', 'hooks', 'AGENTS.md', 'AGENTS.override.md', 'prompt-inject.md', 'dsh-prompt-inject.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock']) remove(home, path.join(base, rel));
    }
    // profiles/node_modules is the native host's shared runtime shim tree.
    // Only each individual profile's custom dependencies are removed above.
    // Never scan/delete this shared tree or dsh-runtimes.
  }
  return {target, home, operations, directories:[...directories].sort((a,b) => b.length-a.length), skipped};
}
export function summarize(plan) {
  return {target:plan.target, home:plan.home, files:plan.operations.length, bytes:plan.operations.reduce((n,x)=>n+x.bytes,0), edits:plan.operations.filter(x=>x.after!==null).length, skippedCount:plan.skipped.length, skipped:plan.skipped.slice(0,20), preserved:['对话与数据库', '附件', '登录与 API 配置', '软件本体与内置组件', '项目文件']};
}
function currentHash(file) { const st = stat(file); if (!st) return null; if (!st.isFile() || st.isSymbolicLink()) throw Error('文件类型已变化：' + file); return digest(fs.readFileSync(file)); }
function acquireLock(file, home) {
  try { return fs.openSync(file, 'wx', 0o600); }
  catch (e) {
    if (e.code !== 'EEXIST') throw e;
    let owner;
    try { owner = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw Error('清理锁无法验证，未执行。'); }
    if (!same(owner.home || '', home) || !Number.isSafeInteger(owner.pid) || owner.pid <= 0) throw Error('清理锁无法验证，未执行。');
    try { process.kill(owner.pid, 0); throw Error('已有清理任务正在执行。'); }
    catch (error) { if (error.code !== 'ESRCH') throw error; }
    // Unlink only a verified dead worker's lock. Pending transaction recovery
    // runs below before any newly planned operations may be applied.
    fs.unlinkSync(file); return fs.openSync(file, 'wx', 0o600);
  }
}
function restoreManifest(directory, manifest) {
  const conflicts = [];
  for (const op of [...manifest.operations].reverse()) {
    try {
      safePath(op.base, op.file);
      const current = currentHash(op.file);
      if (current === op.hash) continue;
      if (current !== op.afterHash) throw Error('清理后文件被其他程序修改');
      const backup = safePath(directory, path.join(directory, op.backup));
      const data = fs.readFileSync(backup); if (digest(data) !== op.hash) throw Error('备份校验失败');
      atomicWrite(op.file, data);
    } catch (e) { conflicts.push({path:op.file, reason:e.message}); }
  }
  return conflicts;
}
export function executeReset(options) {
  const plan = planReset(options); const summary = summarize(plan);
  if (options.preview) return {...summary, preview:true, ok:true};
  const log = options.log || (()=>{});
  const backups = validateHome(options.backups);
  if (same(backups, plan.home) || inside(plan.home, backups) || inside(backups, plan.home)) throw Error('清理备份必须位于目标目录之外。');
  safePath(backups, path.join(backups, '.check'));
  fs.mkdirSync(backups, {recursive:true});
  const lock = path.join(backups, plan.target + '.lock');
  let lockFd;
  try { lockFd = acquireLock(lock, plan.home); }
  catch (e) { if (e.code === 'EEXIST') throw Error('已有清理任务或中断锁，未重复执行。'); throw e; }
  fs.writeFileSync(lockFd, JSON.stringify({pid:process.pid,home:plan.home}));
  let directory, manifest;
  try {
    // Interrupted operations are rolled back before a new transaction starts.
    for (const name of fs.readdirSync(backups)) {
      const root = path.join(backups, name); if (!stat(root)?.isDirectory() || stat(root).isSymbolicLink()) continue;
      const file = path.join(root, 'manifest.json'); if (!stat(file)) continue;
      const old = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (old.product !== 'Comx' || old.target !== plan.target || !same(old.home, plan.home) || !['prepared','running'].includes(old.status)) continue;
      const conflicts = restoreManifest(root, old);
      if (conflicts.length) throw Error('上次清理恢复存在冲突，原数据和备份已保留：' + root);
      old.status = 'rolled-back'; atomicWrite(file, JSON.stringify(old, null, 2));
      throw Error('已恢复上次中断的清理；请重新点击清理。');
    }
    if (!plan.operations.length) return {...summary, ok:true, removed:0, edited:0};
    directory = safePath(backups, path.join(backups, plan.target + '-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex')));
    fs.mkdirSync(path.join(directory, 'files'), {recursive:true});
    manifest = {product:'Comx',target:plan.target,home:plan.home,status:'capturing',createdAt:new Date().toISOString(),operations:[]};
    for (const [index, op] of plan.operations.entries()) {
      safePath(op.base, op.file);
      const data = fs.readFileSync(op.file); if (digest(data) !== op.hash) throw Error('文件在预览后发生变化，未开始清理：' + op.file);
      const backup = 'files/' + index;
      atomicWrite(path.join(directory, backup), data);
      if (currentHash(path.join(directory, backup)) !== op.hash) throw Error('备份校验失败。');
      manifest.operations.push({base:op.base,file:op.file,backup,hash:op.hash,afterHash:op.after === null ? null : digest(op.after)});
      if (index % 250 === 0 || index === plan.operations.length-1) log('备份进度：'+(index+1)+'/'+plan.operations.length);
    }
    manifest.status = 'prepared'; atomicWrite(path.join(directory, 'manifest.json'), JSON.stringify(manifest,null,2));
    for (const [index, op] of plan.operations.entries()) {
      safePath(op.base, op.file);
      if (currentHash(op.file) !== op.hash) throw Error('文件被占用或已修改：' + op.file);
      if (options.beforeApply) options.beforeApply(index, op);
      if (op.after === null) retry(() => fs.unlinkSync(op.file), {attempts:3});
      else atomicWrite(op.file, op.after);
      if (index % 250 === 0 || index === plan.operations.length-1) log('清理进度：'+(index+1)+'/'+plan.operations.length);
    }
    for (const op of manifest.operations) if (currentHash(op.file) !== op.afterHash) throw Error('清理后校验失败：' + op.file);
    manifest.status='committed'; manifest.finishedAt=new Date().toISOString();
    atomicWrite(path.join(directory, 'manifest.json'), JSON.stringify(manifest,null,2));
    for (const dir of plan.directories) try {
      const base = plan.operations.find(x=>inside(dir,x.file))?.base || plan.home;
      safePath(base,dir); if (stat(dir)?.isDirectory() && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
    } catch { /* only empty directories are cosmetic; no recursive removal */ }
    const presetRestore = plan.target === 'deepseek' ? restoreLegacyHostPresetFilter({ dshExe: options.dshExe, log }) : null;
    const result = {...summary,ok:true,removed:summary.files-summary.edits,edited:summary.edits,backup:directory,reloadRequired:true};
    if (presetRestore?.changed) result.presetVisibilityRestored = true;
    if (presetRestore && !presetRestore.ok) result.presetVisibilityRestoreError = presetRestore.error;
    if (options.noBackup) {
      try {
        fs.rmSync(directory,{recursive:true,force:true});
        delete result.backup; result.backupRetained=false;
      } catch (error) {
        result.backupRetained=true; result.backupRemovalError=String(error && error.message || error);
      }
      return result;
    }
    try { atomicWrite(path.join(directory,'report.json'),JSON.stringify(result,null,2)); }
    catch { result.reportWarning='报告未写入，事务清单与备份仍已保存。'; }
    result.backupRetained=true;
    return result;
  } catch (error) {
    if (manifest && manifest.status === 'prepared') {
      const conflicts = restoreManifest(directory, manifest);
      manifest.status = conflicts.length ? 'rollback-conflict' : 'rolled-back'; manifest.conflicts=conflicts;
      atomicWrite(path.join(directory,'manifest.json'),JSON.stringify(manifest,null,2));
      error.message += conflicts.length ? '；部分文件恢复冲突，备份：' + directory : '；本次修改已回滚。';
    }
    throw error;
  } finally { fs.closeSync(lockFd); fs.unlinkSync(lock); }
}

export function rollbackReset({backup}) {
  backup=validateHome(backup);safePath(backup,path.join(backup,'manifest.json'));
  const file=path.join(backup,'manifest.json'),manifest=JSON.parse(fs.readFileSync(file,'utf8'));
  if(manifest.product!=='Comx'||!['codex','deepseek'].includes(manifest.target)||!Array.isArray(manifest.operations))throw Error('不是有效的 Comx 清理备份。');
  validateHome(manifest.home);
  const backups=path.dirname(backup),lock=path.join(backups,manifest.target+'.lock'),fd=acquireLock(lock,manifest.home);
  fs.writeFileSync(fd,JSON.stringify({pid:process.pid,home:manifest.home}));
  try{
    const conflicts=restoreManifest(backup,manifest);
    manifest.status=conflicts.length?'rollback-conflict':'rolled-back';manifest.conflicts=conflicts;
    atomicWrite(file,JSON.stringify(manifest,null,2));
    if(conflicts.length)throw Error('恢复存在冲突，未覆盖清理后新增或修改的文件；备份仍保留。');
    return {ok:true,target:manifest.target,restored:manifest.operations.length,backup};
  }finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}

if (process.argv[1] && same(fileURLToPath(import.meta.url), process.argv[1])) {
  try {
    const args = process.argv.slice(2), get = key => args[args.indexOf(key)+1];
    if(args.includes('--rollback')){console.log(JSON.stringify(rollbackReset({backup:get('--rollback')})));process.exit(0);}
    const target=get('--target'), home=get('--home'), backups=get('--backups');
    if (!args.includes('--target') || !args.includes('--home') || (!args.includes('--preview') && !args.includes('--backups'))) throw Error('缺少清理参数。');
    const result=executeReset({target,home,backups,sharedSkills:args.includes('--shared-skills')?get('--shared-skills'):undefined,preview:args.includes('--preview'),noBackup:args.includes('--no-backup'),dshExe:get('--dsh-exe'),log:line=>console.log(line)});
    console.log(JSON.stringify(result));
    if (!result.preview) console.log('清理完成：移除 '+result.removed+' 个文件，更新 '+result.edited+' 个配置。已保留对话、附件、登录信息和内置组件。重开对应软件后生效。');
  } catch(e) { console.error('Comx 清理失败：'+e.message); process.exitCode=1; }
}
