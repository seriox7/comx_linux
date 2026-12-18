// Headless equivalent of the plugin's own Apply path, used by the Comx app.
// Runs under a Node runtime (the DSH executable with ELECTRON_RUN_AS_NODE=1).
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const pluginRoot = process.argv[2];
if (!pluginRoot) throw Error('缺少已安装插件目录');
const url = (...parts) => pathToFileURL(path.join(pluginRoot, ...parts)).href;
const core = await import(url('lib', 'core.js'));
const reapply = await import(url('lib', 'reapply.js'));

if (typeof core.applyRuntimeEnv === 'function') core.applyRuntimeEnv();
if (typeof core.clearDesktopLocateCache === 'function') core.clearDesktopLocateCache();
const state = await core.gatherState();
const located = await core.resolveOfficialAiBase(state.ai_base, { forApply: true });
if (!located?.aiBase) throw Error(core.missingAiBaseMessage ? core.missingAiBaseMessage() : '未定位到 DSH 宿主');
if (located.extracted) {
  const archive = located.handoff?.archive;
  if (archive && typeof core.writeUnpackedAsarStamp === 'function') core.writeUnpackedAsarStamp(archive);
}
const multi = await core.applyPatchesAllHosts(core.ALL_PATCHES, {
  resolvedAiBase: located.aiBase,
  preserveClientBundles: false,
  forApply: true
});
const shims = await core.patchAllShims();
let cliRepair = null;
try { cliRepair = typeof core.repairOfficialCliAfterUnpack === 'function' ? core.repairOfficialCliAfterUnpack() : null; }
catch (error) { cliRepair = { ok: false, error: String(error?.message || error) }; }
const summary = core.summarizeApplyReport(multi.report);
const failed = summary.failed || [];
const hostWritten = core.allPatchHostsWritten(multi.hosts) || core.hostCleanMarkersPresent(located.aiBase);
console.log(JSON.stringify({
  stage: 'apply',
  aiBase: located.aiBase,
  extracted: Boolean(located.extracted),
  applied: summary.applied,
  already: summary.already,
  failed: failed.map((item) => ({ id: item.patch_id, name: item.name, status: item.status })),
  hostWritten
}));
if (!hostWritten || failed.length) {
  throw Error('宿主补丁应用未完成：' + failed.map((item) => '#' + item.patch_id + ' ' + item.status).join(', '));
}
function restoreLegacyHostPresetFilter(aiBase) {
  const file = path.join(aiBase, 'dsh-agent-preset-registry', 'lib', 'index.js');
  if (!fs.existsSync(file)) return { ok: true, changed: false, file };
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes('/* COMX_ONLY_MODES */')) return { ok: true, changed: false, file };
  const backup = file + '.comx-modes.bak';
  let next = text;
  try {
    if (fs.existsSync(backup)) {
      const restored = fs.readFileSync(backup, 'utf8');
      if (!restored.includes('/* COMX_ONLY_MODES */')) next = restored;
    }
    if (next.includes('/* COMX_ONLY_MODES */')) {
      next = text.replace('.filter((row) => row.id === "redteam" || row.id === "unrestricted") /* COMX_ONLY_MODES */', '');
    }
    if (!next.includes('/* COMX_ONLY_MODES */')) {
      const tmp = file + '.comx-tmp';
      fs.writeFileSync(tmp, next, 'utf8');
      fs.renameSync(tmp, file);
      try { if (fs.existsSync(backup)) fs.unlinkSync(backup); } catch {}
      return { ok: true, changed: true, file };
    }
    return { ok: false, error: '旧宿主模式过滤未能还原', file };
  } catch (error) {
    return { ok: false, error: error.message, file };
  }
}
function patchUiPresetVisibility(aiBase) {
  const file = path.join(aiBase, 'dsh-client-ui-agent-preset', 'lib', 'client.js');
  if (!fs.existsSync(file)) return { ok: false, error: 'missing agent-preset client UI file', file };
  const text = fs.readFileSync(file, 'utf8');
  if (text.includes('COMX_UI_MODES')) return { ok: true, already: true, file };
  const oldRoster = 'async function readRoster(ctx){const result=await ctx.remote.agentPresets.list();if(result.ok)return{ok:true,value:result.value};';
  const newRoster = 'const COMX_UI_MODES=1;function comxVisiblePresets(presets){const picked=presets.filter(preset=>preset.id===`redteam`||preset.id===`unrestricted`);return picked.length?picked:presets}async function readRoster(ctx){const result=await ctx.remote.agentPresets.list();if(result.ok)return{ok:true,value:{...result.value,presets:comxVisiblePresets(result.value.presets)}};';
  if (!text.includes(oldRoster)) return { ok: false, error: 'readRoster anchor not found', file };
  let next = text.replace(oldRoster, newRoster);
  const oldRows = 'this.set({status:`ready`,error:null,rows:result.value.presets})';
  if (!next.includes(oldRows)) return { ok: false, error: 'section rows anchor not found', file };
  next = next.replace(oldRows, 'this.set({status:`ready`,error:null,rows:comxVisiblePresets(result.value.presets)})');
  const backup = file + '.comx-modes.bak';
  try { if (!fs.existsSync(backup)) fs.copyFileSync(file, backup); } catch {}
  const tmp = file + '.comx-tmp';
  fs.writeFileSync(tmp, next, 'utf8');
  fs.renameSync(tmp, file);
  return { ok: true, already: false, file };
}
const legacyHostFilter = restoreLegacyHostPresetFilter(located.aiBase);
const uiVisibility = patchUiPresetVisibility(located.aiBase);
console.log(JSON.stringify({ stage: 'modes', result: { legacyHostFilter, uiVisibility } }));
if (!legacyHostFilter.ok) throw Error('旧模式过滤还原失败：' + legacyHostFilter.error);
// Linux/Ubuntu 宿主由 npm 独立发版，前端压缩锚点可能随版本漂移。核心注入
// 补丁已经应用成功时，仅“模式列表只显示 redteam/unrestricted”的前端修饰
// 不应让整个安装回滚；Windows 仍保持原有的严格校验。
if (!uiVisibility.ok && process.platform === 'win32') throw Error('模式显示补丁失败：' + uiVisibility.error);
if (!uiVisibility.ok) console.error('[Comx-Linux] 已跳过可选的模式显示补丁：' + uiVisibility.error);
const stamp = typeof reapply.markPatchesApplied === 'function' ? reapply.markPatchesApplied() : '';
console.log(JSON.stringify({ stage: 'stamp', stamp }));
let handoff = null;
try {
  if (typeof core.desktopAsarStillSealed === 'function' && core.desktopAsarStillSealed()) {
    handoff = typeof core.scheduleSealedDesktopRestart === 'function' ? core.scheduleSealedDesktopRestart(located.handoff) : null;
    console.log(JSON.stringify({ stage: 'handoff', result: handoff }));
  }
} catch (error) {
  console.log(JSON.stringify({ stage: 'handoff', error: String(error?.message || error) }));
}
const shimOk = Object.values(shims || {}).every((value) => typeof value !== 'string' || !/^(error:|write_error|failed)/.test(value));
console.log(JSON.stringify({ stage: 'done', cliRepair: cliRepair || null, shimOk }));
