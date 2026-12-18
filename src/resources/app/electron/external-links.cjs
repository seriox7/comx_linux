"use strict";

const RELAY_URL = "https://api.comx.lat/";

function normalizeWebUrl(value) {
  if (typeof value !== "string" || /[\u0000-\u0020\u007f]/.test(value.trim())) {
    throw new Error("链接地址无效");
  }
  const url = new URL(value.trim());
  if (!["https:", "http:"].includes(url.protocol) || !url.hostname) {
    throw new Error("只支持 HTTP 或 HTTPS 网页链接");
  }
  return url.href;
}

async function openWebUrl(value, openExternal) {
  let url;
  try {
    url = normalizeWebUrl(value);
    await openExternal(url, { activate: true });
    return { ok: true, url };
  } catch (error) {
    return { ok: false, ...(url ? { url } : {}), error: String(error && error.message || error) };
  }
}

function installExternalNavigation(webContents, open, onResult) {
  const notify = typeof onResult === "function" ? onResult : () => {};
  const forward = url => {
    Promise.resolve().then(() => open(url)).then(notify).catch(error => {
      notify({ ok: false, error: String(error && error.message || error) });
    });
  };
  webContents.setWindowOpenHandler(({ url }) => {
    forward(url);
    return { action: "deny" };
  });
  webContents.on("will-navigate", (event, url) => {
    if (typeof url === "string" && url.startsWith("file://")) return;
    event.preventDefault();
    forward(url);
  });
}

module.exports = { RELAY_URL, normalizeWebUrl, openWebUrl, installExternalNavigation };
