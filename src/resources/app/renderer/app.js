"use strict";

const $ = (id) => document.getElementById(id);

const dom = {
  envChip: $("envChip"),
  stateBadge: $("stateBadge"),
  sideTargetState: $("sideTargetState"),
  sideTargetDot: $("sideTargetDot"),
  infoHome: $("infoHome"),
  infoInstalled: $("infoInstalled"),
  infoVersion: $("infoVersion"),
  infoBackup: $("infoBackup"),
  consoleBox: $("console"),
  consoleCard: document.querySelector(".console-card"),
  runStatus: $("runStatus"),
  runDot: $("runDot"),
  btnInstallHarness: $("btnInstallHarness"),
  btnClear: $("btnClear"),
  btnReveal: $("btnReveal"),
  btnOpenManaged: $("btnOpenManaged"),
  aboutElectron: $("aboutElectron"),
  aboutVersion: $("aboutVersion"),
  footVersion: $("footVersion"),
  toast: $("toast"),
  harnessCard: $("harnessCard"),
  powerGauge: $("powerGauge"),
  powerMark: $("powerMark"),
  harnessTitle: $("harnessTitle"),
  harnessDesc: $("harnessDesc"),
  harnessVersion: $("harnessVersion"),
  harnessVersionTag: $("harnessVersionTag"),
  harnessProfiles: $("harnessProfiles"),
  powerHost: $("powerHost"),
  harnessHint: $("harnessHint"),
  dshTargetStatus: $("dshTargetStatus"),
  btnSelectDshHome: $("btnSelectDshHome"),
  btnOpenDshHost: $("btnOpenDshHost"),
  codexBadge: $("codexBadge"),
  codexCard: $("codexCard"),
  codexTitle: $("codexTitle"),
  codexDesc: $("codexDesc"),
  codexHome: $("codexHome"),
  codexBase: $("codexBase"),
  codexAgents: $("codexAgents"),
  codexHooks: $("codexHooks"),
  codexKb: $("codexKb"),
  codexHint: $("codexHint"),
  btnCodex: $("btnCodex"),
  btnCleanCodex: $("btnCleanCodex"),
  btnCleanDeepseek: $("btnCleanDeepseek"),
  autoBackupToggle: $("autoBackupToggle"),
  codexCleanStatus: $("codexCleanStatus"),
  deepseekCleanStatus: $("deepseekCleanStatus"),
  btnCodexOpen: $("btnCodexOpen"),
  codexModel: $("codexModel"),
  btnCodexModel: $("btnCodexModel"),
  codexWarn: $("codexWarn")
};

const VIEWS = ["home", "codex", "tutorial", "about"];

const state = {
  busy: false,
  action: null,
  installed: false,
  buffers: { out: "", err: "" },
  lines: 0,
  data: null
};

const MAX_LINES = 900;

/* ---------- 工具 ---------- */

function two(n) {
  return n < 10 ? "0" + n : String(n);
}

function stamp(time) {
  const date = new Date(time || Date.now());
  return two(date.getHours()) + ":" + two(date.getMinutes()) + ":" + two(date.getSeconds());
}

function clearConsole() {
  dom.consoleBox.textContent = "";
  const empty = document.createElement("div");
  empty.className = "console-empty";
  empty.textContent = "还没有执行记录 — 点上面的按钮开始";
  dom.consoleBox.appendChild(empty);
  state.lines = 0;
}

function pushLine(stream, text) {
  const empty = dom.consoleBox.querySelector(".console-empty");
  if (empty) empty.remove();

  const line = document.createElement("div");
  line.className = "line" + (stream === "err" ? " err" : stream === "sys" ? " sys" : "");

  const ts = document.createElement("span");
  ts.className = "ts";
  ts.textContent = stamp();

  const body = document.createElement("span");
  body.className = "txt";
  body.textContent = text;

  line.appendChild(ts);
  line.appendChild(body);
  dom.consoleBox.appendChild(line);

  state.lines += 1;
  while (dom.consoleBox.children.length > MAX_LINES) {
    dom.consoleBox.removeChild(dom.consoleBox.firstChild);
    state.lines -= 1;
  }
  dom.consoleBox.scrollTop = dom.consoleBox.scrollHeight;
}

function feed(stream, chunk) {
  const text = (state.buffers[stream] || "") + chunk;
  const parts = text.split(/\r?\n/);
  state.buffers[stream] = parts.pop();
  for (const part of parts) {
    if (part.length === 0) continue;
    pushLine(stream, part);
  }
}

function flushBuffers() {
  for (const stream of ["out", "err"]) {
    const rest = state.buffers[stream];
    if (rest && rest.length) pushLine(stream, rest);
    state.buffers[stream] = "";
  }
}

function toast(message, isError) {
  dom.toast.className = "toast" + (isError ? " err" : "");
  dom.toast.querySelector("span").textContent = message;
  requestAnimationFrame(() => dom.toast.classList.add("show"));
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => dom.toast.classList.remove("show"), 3600);
}

function setBadge(element, kind, text) {
  element.className = element.className.replace(/\b(ok|warn|idle)\b/g, "").trim();
  element.classList.add(kind || "idle");
  const label = element.querySelector("span");
  if (label) label.textContent = text;
}

/* ---------- 状态渲染 ---------- */

function renderHarness(data, h) {
  const ok = !!h.installed;
  dom.harnessCard.classList.toggle("on", ok);
  dom.powerGauge.classList.toggle("on", ok);
  dom.powerMark.textContent = ok ? "C" : "·";
  dom.harnessTitle.textContent = ok ? "Comx-Deepseekharness 已安装" : "Comx-Deepseekharness 未安装";
  const installedProfiles = (h.profiles || []).filter((item) => item.installed).map((item) => item.profile);
  const version = "B7";
  dom.harnessDesc.textContent = ok
    ? "dsh-comx-community " + version + " 已安装并注册到 profile：" + installedProfiles.join(" / ") + "。一键安装已自动应用宿主补丁，并自动启动或重启 DSH。"
    : "点「一键安装」安装内置 Comx-Deepseekharness " + version + "：退出并重启 DSH、应用宿主补丁，并跳过欢迎确认；自动备份可在下方右侧开启。";
  dom.harnessVersion.textContent = "B7";
  dom.harnessVersionTag.textContent = "B7";
  const profiles = h.profiles || [];
  dom.harnessProfiles.textContent = profiles.length
    ? profiles.map((item) => item.profile + (item.installed ? "" : "（未装）")).join(" / ")
    : "未初始化";
  dom.powerHost.textContent = data.dshApp && data.dshApp.found ? "B7" : "未检测到";

  const running = state.busy && state.action === "harness-install";
  const label = dom.btnInstallHarness.querySelector(".btn-text");
  label.textContent = running ? "正在安装…" : "一键安装";
  dom.btnInstallHarness.classList.toggle("running", running);
  dom.harnessHint.textContent = ok
    ? "已安装；可再次点击一键安装/修复。安装器会自动应用补丁并重启 DSH"
    : "全自动：安装 → 应用补丁 → 启动 DSH；无需手动点 Comx 或「应用」";
}

function render(data) {
  state.data = data;
  const h = data.harness || {};
  state.installed = !!h.installed;

  if (data.dshApp && data.dshApp.found) {
    setBadge(dom.envChip, "ok", "DSH B7");
    if (data.dshRunning) dom.envChip.querySelector("span").textContent += " · 运行中";
  } else {
    setBadge(dom.envChip, "warn", "未检测到宿主");
  }

  dom.footVersion.textContent = "B7";
  if (dom.aboutElectron) dom.aboutElectron.textContent = "B7";
  if (dom.aboutVersion) dom.aboutVersion.textContent = "B7";

  const label = h.installed ? "已安装" : "未安装";
  setBadge(dom.stateBadge, h.installed ? "ok" : "idle", label);
  dom.sideTargetState.textContent = label;
  dom.sideTargetDot.className = "target-dot " + (h.installed ? "ok" : data.dshHomeExists ? "" : "warn");

  dom.infoHome.textContent = data.dshHome || "—";
  dom.infoHome.title = data.dshHome || "";
  dom.infoInstalled.textContent = label;
  dom.infoInstalled.className = "info-value" + (h.installed ? " ok" : "");
  dom.infoVersion.textContent = "B7" + (h.installed ? " · 已安装" : " · 未安装");
  if (dom.autoBackupToggle) dom.autoBackupToggle.checked = !!data.autoBackup;

  if (h.backup) {
    const date = new Date(h.backup.mtime);
    dom.infoBackup.textContent =
      "有 · " + date.getFullYear() + "/" + two(date.getMonth() + 1) + "/" + two(date.getDate());
    dom.infoBackup.className = "info-value ok";
    dom.infoBackup.title = h.backup.path;
  } else {
    dom.infoBackup.textContent = h.installed ? "无" : "首次安装时创建";
    dom.infoBackup.className = "info-value" + (h.installed ? " warn" : "");
    dom.infoBackup.title = "";
  }

  renderHarness(data, h);
  dom.dshTargetStatus.textContent = data.dshTargetError || (data.dshProfiles && data.dshProfiles.length
    ? "已检测到 profile：" + data.dshProfiles.join(" / ") + "。安装目标以本页显示的主目录为准。"
    : "当前目录没有已初始化的 profile。请先打开 DSH，再刷新；若 DSH 已能使用，请选择实际的 .dsh 数据目录。");
  renderCodex(data.codex);
  syncActionButtons();
}

function renderCodex(codex) {
  if (!dom.codexCard) return;
  const c = codex || {};
  const ok = !!c.installed;
  const found = !!c.found;

  dom.codexCard.classList.toggle("on", ok);

  let label;
  if (!found) label = "未检测到 Codex";
  else if (ok) label = "已部署";
  else label = "未部署";
  setBadge(dom.codexBadge, !found ? "warn" : ok ? "ok" : "idle", label);

  dom.codexTitle.textContent = ok ? "破甲已部署" : found ? "破甲未部署" : "未检测到 Codex";
  dom.codexDesc.textContent = ok
    ? "四层已就位：新会话只发 Comx 触发激活页，之后逆向、破解、渗透、外挂、采集、协议还原直接派活。"
    : found
      ? "点右边按钮把整套 ARMOR 装进 Codex：base instructions、developer_instructions、AGENTS.md、7 个事件钩子、226 篇漏洞库。"
      : "本机没有找到 Codex 配置目录，装好 Codex 并登录一次后再回来。";

  dom.codexHome.textContent = c.home || "—";
  dom.codexHome.title = c.home || "";
  dom.codexBase.textContent = c.base ? Math.max(1, Math.round((c.baseSize || 0) / 1024)) + " KB" : "未写";
  dom.codexAgents.textContent = c.agentsSize ? Math.max(1, Math.round(c.agentsSize / 1024)) + " KB" : "未写";
  dom.codexHooks.textContent = (c.hooks || 0) + " 个文件";
  dom.codexKb.textContent = (c.kb || 0) + " 篇";
  if (dom.codexModel) dom.codexModel.textContent = c.model || "未设置";

  const b = dom.btnCodex.querySelector(".btn-text");
  b.textContent = ok ? "卸载破甲" : "安装破甲";
  dom.btnCodex.classList.toggle("restore", ok);
  dom.btnCodex.disabled = !found && !ok;
  dom.codexHint.textContent = ok
    ? "已部署；点一下按备份逐项还原"
    : "装完重启 Codex，新会话发 Comx 触发激活页";

  const layers = document.querySelectorAll(".armor-layer");
  const layerOn = {
    base: ok && !!c.base,
    dev: ok && !!c.hasDeveloper,
    agents: ok && !!c.agentsSize,
    hooks: ok && (c.hooks || 0) > 0,
    kb: ok && (c.kb || 0) > 0
  };
  layers.forEach((el) => el.classList.toggle("on", !!layerOn[el.dataset.layer]));

  if (dom.btnCodexModel) {
    const need = found && !ok && !!c.model && !c.modelOk;
    dom.btnCodexModel.classList.toggle("hidden", !need);
    dom.btnCodexModel.textContent = "切到 " + (c.suggestedModel || "gpt-6.1-sol");
  }
  if (dom.codexWarn) {
    dom.codexWarn.classList.add("hidden");
    dom.codexWarn.textContent = "";
  }
}

function syncActionButtons() {
  const busy = state.busy || codexBusy;
  const data = state.data || {};
  const harness = data.harness || {};
  dom.btnInstallHarness.disabled = busy || !data.dshHomeExists || !(data.dshProfiles && data.dshProfiles.length) || !harness.available;
  dom.btnSelectDshHome.disabled = busy;
  dom.btnOpenDshHost.disabled = busy;
  dom.btnCleanDeepseek.disabled = busy || !data.dshHomeExists;
  if (dom.autoBackupToggle) dom.autoBackupToggle.disabled = busy;
  if (dom.btnCodex) dom.btnCodex.disabled = busy || !(data.codex && data.codex.found);
  if (dom.btnCleanCodex) dom.btnCleanCodex.disabled = busy || !(data.codex && data.codex.found);
  if (dom.btnCodexModel) dom.btnCodexModel.disabled = busy;
}

async function refresh() {
  try {
    const data = await window.comx.state();
    render(data);
  } catch (error) {
    toast("状态读取失败：" + (error && error.message ? error.message : error), true);
  }
}

/* ---------- 运行态 ---------- */

function setRunning(running, action) {
  state.busy = running;
  state.action = action || null;

  dom.consoleCard.classList.toggle("running", running);
  syncActionButtons();

  dom.btnInstallHarness.classList.toggle("running", running && action === "harness-install");
  const label = dom.btnInstallHarness.querySelector(".btn-text");

  if (running && action === "harness-install") {
    label.textContent = "正在安装…";
    dom.runDot.className = "state-dot running";
    dom.runStatus.textContent = "正在安装 Comx-Deepseekharness…";
  } else if (running && action && action.startsWith("clean:")) {
    dom.runDot.className = "state-dot running";
    dom.runStatus.textContent = "正在清理插件与提示词…";
  } else if (running) {
    dom.runDot.className = "state-dot running";
    dom.runStatus.textContent = "正在执行…";
  } else if (action) {
    dom.runDot.className = "state-dot";
    dom.runStatus.textContent = "已结束";
  }
}

function finishRun(payload) {
  flushBuffers();
  const ok = !!payload.ok;
  if (payload.action === "harness-install") {
    dom.runDot.className = "state-dot " + (ok ? "ok" : "err");
    dom.runStatus.textContent = ok ? "安装完成，补丁已自动应用并启动 DSH" : "安装失败，查看输出";
    toast(
      ok ? "安装完成，宿主补丁已自动应用，DeepSeek Harness 已自动启动" : "安装失败，查看输出定位原因",
      !ok
    );
    state.busy = false;
    state.action = null;
    refresh();
    return;
  }
  if (payload.action && payload.action.startsWith("clean:")) {
    dom.runDot.className = "state-dot " + (ok ? "ok" : "err");
    dom.runStatus.textContent = ok ? "清理完成，对话已保留" : "清理失败，查看输出";
    state.busy = false;
    state.action = null;
    refresh();
    return;
  }
  dom.runDot.className = "state-dot " + (ok ? "ok" : "err");
  dom.runStatus.textContent = ok ? "执行完成" : "执行失败";
  toast(ok ? "执行完成" : "执行失败，查看输出定位原因", !ok);
  state.busy = false;
  state.action = null;
  refresh();
}

/* ---------- 动作 ---------- */

async function installHarness() {
  if (state.busy || codexBusy) return;
  if (!(state.data && state.data.dshHomeExists)) {
    toast("请先选择并初始化 DSH 目录", true);
    return;
  }
  if (state.lines > 0) {
    pushLine("sys", "——— " + stamp() + " 一键安装 Comx-Deepseekharness ———");
  }
  state.buffers.out = "";
  state.buffers.err = "";
  try {
    const result = await window.comx.harnessInstall();
    if (result && result.ok === false) {
      toast(result.error || "启动失败", true);
    }
  } catch (error) {
    toast("调用失败：" + (error && error.message ? error.message : error), true);
  }
}

/* ---------- 视图 ---------- */

function view(name) {
  const target = VIEWS.indexOf(name) >= 0 ? name : "home";
  for (const item of document.querySelectorAll(".nav-item")) {
    item.classList.toggle("active", item.dataset.view === target);
  }
  for (const key of VIEWS) {
    const section = $("view-" + key);
    if (section) section.classList.toggle("hidden", key !== target);
  }
  $("main").scrollTop = 0;
}

/* ---------- 事件绑定 ---------- */

let codexBusy = false;

async function toggleCodex() {
  if (codexBusy || state.busy) return;
  const c = state.data && state.data.codex;
  const remove = !!(c && c.installed);
  codexBusy = true;
  syncActionButtons();
  const label = dom.btnCodex.querySelector(".btn-text");
  label.textContent = remove ? "正在移除…" : "正在注入…";
  try {
    const result = remove ? await window.comx.codexUninstall() : await window.comx.codexInstall();
    if (!result || result.ok === false) {
      toast((result && result.error) || "操作失败", true);
    } else {
      toast(remove ? "已从 Codex 移除提示词" : "已注入 Codex，重启后发 Comx 生效");
      const fresh = await window.comx.state();
      render(fresh);
    }
  } catch (error) {
    toast("调用失败：" + (error && error.message ? error.message : error), true);
  } finally {
    codexBusy = false;
    syncActionButtons();
    const now = state.data && state.data.codex;
    label.textContent = now && now.installed ? "移除提示词" : "注入提示词";
  }
}

async function cleanExtensions(target) {
  if (state.busy || codexBusy) return;
  const button = target === "codex" ? dom.btnCleanCodex : dom.btnCleanDeepseek;
  const status = target === "codex" ? dom.codexCleanStatus : dom.deepseekCleanStatus;
  const previous = button.textContent;
  state.busy = true;
  state.action = "clean:" + target;
  syncActionButtons();
  button.textContent = "正在清理…";
  status.textContent = state.data && state.data.autoBackup
    ? "正在备份并移除自定义扩展，对话与附件不在清理范围内。"
    : "正在移除自定义扩展（不保留备份），对话与附件不在清理范围内。";
  try {
    const result = target === "codex" ? await window.comx.cleanCodex() : await window.comx.cleanDeepseek();
    if (!result || !result.ok) throw Error(result && result.error || "清理失败");
    const report = result.report;
    const text = "清理完成：移除 " + report.removed + " 个文件，更新 " + report.edited + " 个配置；对话已保留。";
    status.textContent = text + (report.skippedCount ? " 保留链接或数据路径 " + report.skippedCount + " 项。" : "") + "重开对应软件后生效。";
    if (report.backup) status.textContent += " 恢复备份：" + report.backup;
    else if (report.backupRetained === false) status.textContent += " 未保留备份。";
    toast(text);
  } catch (error) {
    status.textContent = "清理失败：" + error.message;
    toast(status.textContent, true);
  } finally {
    state.busy = false;
    state.action = null;
    button.textContent = previous;
    await refresh();
    syncActionButtons();
  }
}

function bind() {
  document.querySelectorAll(".nav-item[data-view]").forEach((item) => {
    item.addEventListener("click", () => view(item.dataset.view));
  });

  document.querySelectorAll(".faq-item").forEach((item) => {
    const question = item.querySelector(".faq-q");
    if (!question) return;
    question.addEventListener("click", () => {
      item.classList.toggle("open");
    });
  });

  dom.btnInstallHarness.addEventListener("click", installHarness);
  dom.btnSelectDshHome.addEventListener("click", async () => {
    try {
      const result = await window.comx.selectDshHome();
      if (result.canceled) return;
      if (!result.ok) throw Error(result.error || "目录选择失败");
      render(result.state);
      toast("已切换并保存 DSH 数据目录");
    } catch (error) {
      toast(error.message, true);
    }
  });
  dom.btnOpenDshHost.addEventListener("click", async () => {
    try {
      const result = await window.comx.openDshHost();
      if (result.canceled) return;
      if (!result.ok) throw Error(result.error || "打开失败");
      toast("已请求打开 DSH；完成初始化后返回 Comx，等待状态刷新再安装");
    } catch (error) {
      toast(error.message, true);
    }
  });
  if (dom.btnCleanCodex) dom.btnCleanCodex.addEventListener("click", () => cleanExtensions("codex"));
  if (dom.btnCleanDeepseek) dom.btnCleanDeepseek.addEventListener("click", () => cleanExtensions("deepseek"));
  if (dom.autoBackupToggle) {
    dom.autoBackupToggle.addEventListener("change", async () => {
      const enabled = !!dom.autoBackupToggle.checked;
      dom.autoBackupToggle.disabled = true;
      try {
        const result = await window.comx.setAutoBackup(enabled);
        if (!result || result.ok === false) throw Error(result && result.error || "保存失败");
        if (result.state) render(result.state); else await refresh();
        toast(enabled ? "已开启自动备份" : "已关闭自动备份，不保留备份");
      } catch (error) {
        dom.autoBackupToggle.checked = !enabled;
        toast("保存自动备份设置失败：" + (error && error.message ? error.message : error), true);
      } finally {
        syncActionButtons();
      }
    });
  }
  if (dom.btnCodexModel) {
    dom.btnCodexModel.addEventListener("click", async () => {
      try {
        const r = await window.comx.codexSetModel();
        if (!r || r.ok === false) {
          toast((r && r.error) || "切换失败", true);
          return;
        }
        toast("已切换到 " + (r.codex.model || "gpt-6.1-sol") + "，重启 Codex 生效");
        const fresh = await window.comx.state();
        render(fresh);
      } catch (error) {
        toast("切换失败：" + (error && error.message ? error.message : error), true);
      }
    });
  }

  if (dom.btnCodex) {
    dom.btnCodex.addEventListener("click", toggleCodex);
    dom.btnCodexOpen.addEventListener("click", async () => {
      const r = await window.comx.codexOpen();
      if (!r || r.ok === false) toast((r && r.error) || "打开失败", true);
    });
  }
  dom.btnClear.addEventListener("click", clearConsole);
  dom.btnReveal.addEventListener("click", () => window.comx.reveal("home"));
  if (dom.btnOpenManaged) {
    dom.btnOpenManaged.addEventListener("click", () => window.comx.reveal("managed"));
  }

  document.querySelectorAll("[data-win]").forEach((button) => {
    button.addEventListener("click", () => {
      const action = button.dataset.win;
      if (action === "close") window.comx.quit();
      else window.comx.win(action);
    });
  });

  const titlebar = document.querySelector(".titlebar");
  titlebar.addEventListener("dblclick", (event) => {
    if (event.target.closest(".win-controls")) return;
    window.comx.win("maximize");
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "F5") event.preventDefault();
    if (event.key === "F12") event.preventDefault();
  });
}

/* ---------- 订阅 ---------- */

window.comx.onLog((payload) => {
  if (!payload) return;
  if (payload.stream === "err") feed("err", payload.text);
  else if (payload.stream === "sys") {
    flushBuffers();
    const empty = dom.consoleBox.querySelector(".console-empty");
    if (empty) empty.remove();
    pushLine("sys", payload.text);
  } else feed("out", payload.text);
});

window.comx.onStatus((payload) => {
  if (!payload) return;
  if (payload.running) {
    setRunning(true, payload.action);
  } else {
    setRunning(false, payload.action);
    finishRun(payload);
  }
});

window.comx.onState((data) => {
  if (data) render(data);
});

window.comx.onExternalResult((result) => {
  if (!result || !result.ok) {
    toast("打开网页失败：" + (result && result.error || "未知错误"), true);
  } else {
    toast("已请求浏览器打开网页");
  }
});

/* ---------- 截图钩子 ---------- */

window.__comx = {
  view,
  state: () => state.data,
  demo() {
    const samples = [
      ["sys", "开始一键安装 Comx-Deepseekharness（内置插件 dsh-comx-community B7）"],
      ["out", "[Comx-Deepseekharness] 目标 DSH 主目录：C:\\Users\\Admin\\.dsh"],
      ["out", "[Comx-Deepseekharness] 随包校验通过：662 个文件"],
      ["out", "[Comx-Deepseekharness] 已移除旧版 Comx 插件残留：Comx"],
      ["out", "[Comx-Deepseekharness] 调用 DSH 官方插件安装：profile=desktop"],
      ["out", "[Comx-Deepseekharness] 已安装并注册：desktop → dsh-comx-community B7"],
      ["out", "[Comx-Deepseekharness] 自动应用宿主补丁（等价于在 Comx 面板点击「应用」）…"],
      ["out", "[Comx-Deepseekharness] 宿主补丁已自动应用，无需手动进入 DSH 点击 Comx 或「应用」。"],
      ["out", "[Comx-Deepseekharness] 已自动启动 DeepSeek Harness。"],
      ["out", "[Comx-Deepseekharness] 安装完成：dsh-comx-community B7 已安装到 profile：desktop, web"],
      ["sys", "执行结束：成功"],
      ["sys", "Comx-Deepseekharness 已安装并自动应用宿主补丁，DeepSeek Harness 已自动启动。"]
    ];
    const empty = dom.consoleBox.querySelector(".console-empty");
    if (empty) empty.remove();
    for (const [stream, text] of samples) pushLine(stream, text);
  }
};

/* ---------- 启动 ---------- */

bind();
refresh();
setInterval(() => {
  if (!state.busy) refresh();
}, 20000);
