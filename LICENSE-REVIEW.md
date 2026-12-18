# 许可与再分发表（发布前核查）

日期：2026-12-18　对象：`comx-b7-release/`（Comx B7 Ubuntu 移植版）

## 授权状态

2026-12-18：据项目持有人确认，原发布者已同意公开 Ubuntu 适配版的源码和安装包，
且确认范围同时包含 Comx 控制台及 Codex ARMOR。该沟通记录由持有人保留。
本文件记录持有人提供的授权信息，不代表独立核实了对方的全部权利链。
没有将控制台或 ARMOR 重新许可为 MIT，也不公开私人聊天记录。

`UNLICENSED`、`private: true` 等原始元数据保持不变；它们本身不构成公开许可。
若第三方需进一步修改或再分发这些部分，应向相关权利人确认具体许可范围。

## 组件清单

| 组件 | 路径 | 许可依据 | 再分发处理 |
| --- | --- | --- | --- |
| Comx B7 Ubuntu 移植控制器（Electron 主进程、渲染器、安装/清理脚本） | `src/resources/app`、`src/resources/Comx-*.mjs`、`README-LINUX.md` | `package.json` 为 `UNLICENSED` / `private` | 持有人确认已获原发布者许可；见上方授权状态 |
| dsh-comx-community 1.8.10（上游 dsh-comx 的 MIT fork） | `src/resources/Comx-Deepseekharness` | `LICENSE`（MIT，© 2026 小杨）、`NOTICE.md`、`CONTRIBUTORS.md`、`docs/redteam-upstream-*` | 可再分发，**保留全部许可、署名与上游声明** |
| 插件测试夹具中的 DSH agent-loop 代码片段 | `.../test/fixtures/agent-loop-022*` | 保留的 MIT 许可（`agent-loop-022-LICENSE`） | 保留许可文件 |
| Electron 33.4.11 运行时 / Chromium | deb 内 `/opt/comx-b7/comx-bin`、`*.pak`、`*.so`、`LICENSE`、`LICENSES.chromium.html` | Electron / Chromium 许可证随包附带 | 保留许可证文件；**不进 git 仓库**，只放 Release 附件（前提是控制台授权已确认） |
| smol-toml、yaml | `src/resources/cleanup-libs/*` | 各自 `LICENSE`（MIT / ISC） | 保留许可证 |
| Codex ARMOR（hooks、kb-vuln、persona 等） | `src/resources/codex-armor` | **未找到许可证** | 持有人确认已获原发布者许可；见上方授权状态 |
| 图标等资源 | `src/resources/icon.png` 等 | 随项目 | 随控制台授权处理 |

## 许可检查命令

```bash
find src -iname 'LICENSE*' -o -iname 'NOTICE*' | sort
cat src/resources/app/package.json
```

## 备注

- 修改（去广告）不改变原许可义务：如果控制台本身不允许再分发，改过的版本同样不能。
- 把文件放进 GitHub Releases 只解决体积，不解决授权；附件必须同样满足再分发条件。
- 私有仓库只是访问控制，不是许可，也不是安全保证。
