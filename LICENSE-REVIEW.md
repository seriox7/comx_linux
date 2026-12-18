# 许可与再分发表

核查日期：2026-12-18。对象：本仓库源码和后续构建的 Linux 安装包。

## 授权状态与范围

据仓库维护者确认，原作者 **Rain** 已同意由本维护者公开 Ubuntu/Linux 适配版的源码及安装包，
并确认范围同时包括 **Comx 控制台与 Codex ARMOR**。授权沟通记录由维护者私下保留。
Windows 版及原作者联系渠道：QQ 群 **970972512**。

本文件记录维护者提供的信息，不声称独立核实了全部权利链；不将控制台、ARMOR 或整个项目改为 MIT。
该发布许可也不自动成为对后续所有使用者的统一开源授权。根目录 [LICENSE](LICENSE) 说明许可范围，
[NOTICE.md](NOTICE.md) 保留原作者、适配维护者和第三方署名。

## 实际分发组件

| 组件 | 仓库路径 | 依据及处理 |
| --- | --- | --- |
| Comx 控制台及宿主适配/安装脚本 | `src/resources/app/`、`src/resources/Comx-*.mjs`、`linux/` | 原包元数据为 `UNLICENSED` / `private: true`；维护者确认已取得上述发布许可，保留原元数据，不另行声明 MIT。 |
| Codex ARMOR 载荷 | `src/resources/codex-armor/` | 随包未提供独立 LICENSE；维护者确认该部分亦在 Rain 的发布许可范围内，不据此推定为 MIT。 |
| 图标及其他原项目资源 | `src/resources/icon.png` 等 | 随原项目保留；不新增独立开源许可。 |
| dsh-comx-community 1.8.10 | `src/resources/Comx-Deepseekharness/package/` 及相邻 tgz | MIT，版权文本为 © 2026 小杨；保留 `LICENSE`、`NOTICE.md`、`CONTRIBUTORS.md`、`docs/upstream/` 和适用的 `docs/redteam-upstream-*` 声明。 |
| redteam 上游内容 | 插件的 `docs/redteam-upstream-LICENSE`、`docs/redteam-upstream-DISCLOSURE` | 保留随包 MIT 版权文本及披露说明，不将这些说明改写为本项目的统一条款。 |
| smol-toml 1.4.2 | `src/resources/cleanup-libs/smol-toml/LICENSE` | **BSD-3-Clause**，不是 MIT；保留版权、三项条件及免责声明。 |
| yaml（cleanup-libs 副本） | `src/resources/cleanup-libs/yaml/LICENSE` | **ISC**，保留版权及许可证文本。 |
| yaml（插件随包副本） | `src/resources/Comx-Deepseekharness/package/node_modules/yaml/LICENSE` | **ISC**，该副本亦保留完整许可证；不可因全局忽略 node_modules 而漏掉。 |
| Electron 33.4.11 / Chromium | 由 `build/runtime.lock.json` 固定的官方运行时，在 deb 中位于 `/opt/comx-b7/` | 保留 Electron 的 `LICENSE` 和完整 `LICENSES.chromium.html`；后者包含 Chromium 及其他运行时组件的声明，不将运行时全部概括为 MIT。 |

表中的“许可”按实际随包文本和组件元数据记录，不替第三方增加或删减条件。

## 上游文档中提到、但当前未分发的夹具

插件的原始 `NOTICE.md` 提到 `test/fixtures/agent-loop-022*` 及其许可证。
核查当前源码目录和 `dsh-comx-community-1.8.10.tgz` 后，均未发现这些夹具或对应许可证文件。
因此本表不再声称它们已随本仓库分发或已保留；若日后引入这些代码，应同时引入并核实其原始许可。
原始上游 NOTICE 保持原样。

## 源码与安装包

- 根目录 `LICENSE`、`NOTICE.md` 和本文件应随源码提交。
- 构建脚本会将这些文件及中英文 README 放入 deb 的 `/usr/share/doc/comx-b7/`。
- `/opt/comx-b7/LICENSE` 仍是 **Electron 的许可证**，不能用本仓库的授权说明覆盖它。
- 各组件自己的许可证与声明仍在原位置保留。
- 以前构建的 deb 不会因本次文档修改自动改变；后续 Release 必须使用重新构建并校验过的产物。

## 说明

本项目并非统一 MIT 开源项目。GitHub 可查看或 fork 与获得额外修改、再许可或再分发权利并不是同一件事。
发布前仍应检查实际提交和 Release 附件，私有仓库与 Releases 均不替代相关权利人的许可。
