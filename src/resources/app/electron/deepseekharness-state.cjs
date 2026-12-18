"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { isProfileName } = require("../../Comx-targets.cjs");

const PACKAGE_NAME = "dsh-comx-community";

function readJSON(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return fallback;
  }
}

function deepseekharnessState(home, resources) {
  const manifest = readJSON(path.join(resources, "Comx-Deepseekharness", "manifest.json"), null);
  const names = [];
  try {
    const root = path.join(home, "profiles");
    if (fs.existsSync(root)) {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
        if (entry.name === "node_modules" || !isProfileName(entry.name)) continue;
        if (fs.existsSync(path.join(root, entry.name, "package.json"))) names.push(entry.name);
      }
    }
  } catch {
    /* keep the profile list empty; state still reports unavailable/missing */
  }
  names.sort();

  const profiles = names.map((profile) => {
    const root = path.join(home, "profiles", profile);
    const installedPkg = readJSON(path.join(root, "node_modules", PACKAGE_NAME, "package.json"), null);
    const profilePkg = readJSON(path.join(root, "package.json"), {}) || {};
    const dependency = profilePkg?.dependencies?.[PACKAGE_NAME] || "";
    const bundles = Array.isArray(profilePkg?.dsh?.profile?.bundles) ? profilePkg.dsh.profile.bundles : [];
    const registered = !!dependency && bundles.includes(PACKAGE_NAME);
    const installed = !!(
      manifest &&
      installedPkg &&
      installedPkg.name === PACKAGE_NAME &&
      installedPkg.version === manifest.version &&
      registered
    );
    return {
      profile,
      installed,
      registered,
      version: installedPkg?.version || "",
      dependency
    };
  });

  const state = readJSON(path.join(home, "managed-prompts", "Comx-Deepseekharness", "install-state.json"), null);
  let backup = null;
  if (state && typeof state.snapshot === "string") {
    try {
      const stat = fs.statSync(state.snapshot);
      backup = { path: state.snapshot, mtime: stat.mtime.toISOString() };
    } catch {
      backup = null;
    }
  }

  const installed = !!(manifest && profiles.length && profiles.every((item) => item.installed));
  return {
    available: !!manifest,
    bundledVersion: manifest?.version || "",
    packageName: PACKAGE_NAME,
    installed,
    profiles,
    installedAt: state?.installedAt || "",
    backup,
    runtimeVerified: false
  };
}

module.exports = { deepseekharnessState, PACKAGE_NAME };
