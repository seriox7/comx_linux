# Ubuntu / Linux 桌面适配版

面向 Ubuntu / Linux amd64 的非官方桌面适配版本。当前打包版本：**1.0.0-2**。
修复 deb 缺少父目录条目的打包问题。

## 功能与适配目标

用于 **DSH NEXT「1214」版的本地破甲适配与管理**，提供 Ubuntu / Linux amd64 桌面控制台。

- 部署随包插件，并应用、管理本地 DSH 宿主补丁。
- 检测 DSH 宿主与 profile，选择实际数据目录并查看运行状态。
- 提供配置备份、插件与提示词清理入口。

**验证状态：**「1214」为项目持有人指定的适配目标；本轮已验证程序本体的安装、启动和卸载，
尚未针对该版本完成插件安装、宿主补丁及完整破甲流程验证。

## Windows 版与原作者

Windows 版请前往 QQ 群 **970972512** 获取，原作者 **Rain** 也在该群。
本仓库提供 Ubuntu / Linux 适配版。

## 构建依赖

需要 Linux、Python 3.10+ 和 `dpkg-deb`（xz 压缩支持）；不需要系统 Node 或基础 Comx deb。
首次构建下载 Electron **33.4.11 linux-x64**（约 102 MiB）。下载来源、大小和 SHA-256 固定在
`build/runtime.lock.json`，缓存位于被 Git 忽略的 `.cache/`。
自动下载支持 Python 标准的 `https_proxy` / `HTTPS_PROXY` 环境变量，不会修改系统代理。

```bash
# 从源码及官方运行时构建
bash build/make-deb.sh
# 单独生成发布清单（只有发布者执行此步骤）
python3 build/checksums.py --output dist/SHA256SUMS.txt dist/comx-b7_1.0.0-2_amd64.deb
# 按已有清单验证；不会覆盖或重新生成清单
bash build/verify-deb.sh
```

弱网或离线构建可先从 `runtime.lock.json` 指定的官方 URL 获取 zip，再执行：

```bash
python3 build/runtime.py --from-file /path/to/electron-v33.4.11-linux-x64.zip
bash build/make-deb.sh
```

输入运行时也必须通过固定 SHA-256 校验。`vendor/` 中历史 deb 只作本地对照，构建和验证不使用它。
固定源码和运行时、相同 dpkg/xz 工具版本及 `SOURCE_DATE_EPOCH` 时可以重复构建比较哈希；
默认时间戳固定在依赖锁文件中。修改源码后应重新构建并由发布者更新校验清单。

## 安装、启动、卸载

```bash
sudo apt install ./dist/comx-b7_1.0.0-2_amd64.deb
comx
sudo apt remove comx-b7
```

仅支持 amd64/x86_64。需要桌面环境及系统包管理器解析的 GTK/NSS 等依赖。
若使用 DSH 功能，先安装并运行一次 DSH Desktop / NEXT，初始化其 profile。
启动日志可用 `COMX_BOOTLOG=/tmp/comx-boot.log comx` 收集。
安装程序本体不会自动安装插件或激活 Codex ARMOR。卸载程序本体会保留用户配置。
屏幕朗读属于 Ubuntu 无障碍功能，本项目不会卸载或关闭它。

## 仓库结构

- `src/resources/`：应用源码和随包资源、第三方许可证。
- `linux/`：启动器、desktop 条目和便携安装脚本。
- `build/`：公开运行时依赖锁、下载/构建/校验脚本。
- `patches/`：界面调整补丁。
- `dist/`：生成的 deb 和 SHA256SUMS，上传到 GitHub Release，不提交 Git。
- `test-results/`：本机验证记录及截图，不提交 Git。

公开仓库应同时包含 `src/`、`linux/`、`build/`、`patches/` 和顶层说明文件。
不要提交 `.cache/`、`vendor/`、个人配置、密钥、profile、会话或备份。
正式发布前还需对最终 Git 文件集合进行敏感信息检查。

## 验证范围

本轮真实测试宿主是 **Ubuntu 25.10 amd64**，不能据此宣称已在 Ubuntu 22.04/24.04 上完整回归。
构建、负向校验、安装、窗口启动、卸载与恢复的具体结果记录在 `VALIDATION.md`。
窗口验证使用独立 HOME/XDG 目录和 Xvfb，仅切换界面，不执行插件安装、宿主补丁或 ARMOR 激活。
这些可选功能没有纳入本轮验证。

## 来源与授权

据项目持有人确认，已取得原发布者对控制台和 Codex ARMOR 的修改与再分发许可；
授权沟通记录由持有人私下保留，不随仓库公开。该确认没有将整个项目改成 MIT。
各第三方组件继续适用随附的许可证及署名。详见 `LICENSE-REVIEW.md`。

本项目非 DeepSeek 官方产品。使用可选安装功能会修改本机相关配置和宿主文件，
请在操作前阅读界面说明及原项目文档。
