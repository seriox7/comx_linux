"use strict";

const { contextBridge, ipcRenderer } = require("electron");

function subscribe(channel) {
  return function (callback) {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  };
}

contextBridge.exposeInMainWorld("comx", {
  state: () => ipcRenderer.invoke("comx:state"),
  harnessInstall: () => ipcRenderer.invoke("comx:harness:install"),
  setAutoBackup: (enabled) => ipcRenderer.invoke("comx:set-auto-backup", enabled),
  codexInstall: () => ipcRenderer.invoke("comx:codex:install"),
  codexUninstall: () => ipcRenderer.invoke("comx:codex:uninstall"),
  cleanCodex: () => ipcRenderer.invoke("comx:clean:codex"),
  cleanDeepseek: () => ipcRenderer.invoke("comx:clean:deepseek"),
  codexOpen: () => ipcRenderer.invoke("comx:codex:open"),
  codexSetModel: () => ipcRenderer.invoke("comx:codex:model"),
  reveal: (kind) => ipcRenderer.invoke("comx:reveal", kind),
  open: (url) => ipcRenderer.invoke("comx:open", url),
  openRelay: () => ipcRenderer.invoke("comx:open:relay"),
  selectDshHome: () => ipcRenderer.invoke("comx:dsh:select-home"),
  openDshHost: () => ipcRenderer.invoke("comx:dsh:open-host"),
  copy: (text) => ipcRenderer.invoke("comx:copy", text),
  win: (action) => ipcRenderer.invoke("comx:win", action),
  quit: () => ipcRenderer.invoke("comx:quit"),
  onLog: subscribe("comx:log"),
  onStatus: subscribe("comx:status"),
  onState: subscribe("comx:state"),
  onExternalResult: subscribe("comx:external-result")
});
