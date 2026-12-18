# Ubuntu / Linux 桌面适配版

**简体中文** | [English](README.en.md)

面向 Ubuntu / Linux amd64 的非官方桌面适配版本。当前打包版本：**1.0.0-2**。
修复 deb 缺少父目录条目的打包问题。

## 功能与适配目标

用于 **DSH NEXT 中 DeepSeek `deepseek1214` 模型版本的破甲适配与管理**，提供 Ubuntu / Linux amd64 桌面控制台。`1214` 指 DeepSeek 模型版本，不是 DSH NEXT 的软件版本。

- 部署随包插件，并应用、管理本地 DSH 宿主补丁。
- 检测 DSH 宿主与 profile，选择实际数据目录并查看运行状态。
- 提供配置备份、插件与提示词清理入口。

**验证状态：**已验证程序本体的安装、启动和卸载；针对 DeepSeek `deepseek1214` 模型版本的完整插件安装与破甲流程尚未专项验证。

## Windows 版与原作者

Windows 版请前往 QQ 群 **970972512** 获取，原作者 **Rain** 也在该群。
本仓库提供 Ubuntu / Linux 适配版。

## 软件界面怎么用

安装好管理台后，按下面顺序操作。Comx 负责插件部署和宿主适配，实际对话仍在 DSH NEXT 中进行。

### 第一步：先打开一次 DSH NEXT

启动 DSH NEXT，完成首次设置，确保 profile 已创建，然后退出。
如果你已经正常使用过 DSH NEXT，可以直接进入下一步。

### 第二步：打开 Comx，确认安装目标

运行 `comx`，进入左侧 **「Comx-Deepseekharness」** 首页；截图中的 **「使用教程」** 页只用于查看说明。
在首页检查 **「DSH 主目录」** 和 profile：

- 提示没有宿主时，点 **「打开 DSH」**，选择 `dsh-desktop-next`；常见路径是 `/opt/DSH NEXT/dsh-desktop-next`。
- 提示目录未初始化时，点 **「选择 DSH 目录」**，选择实际包含 `profiles` 的目录，通常为 `~/.dsh`。
- 找不到 profile 时，回到 DSH NEXT 完成初始化，再回来选择它实际使用的数据目录。

### 第三步：开启备份，点击「一键安装」

保存 DSH 中正在进行的工作，在 Comx 首页打开 **「自动备份」**，再点 **「一键安装」**。
等待下方控制台执行完毕；设计流程包括校验资源、安装插件、尝试应用宿主补丁并重新启动 DSH。
过程中 DSH 会被关闭和重启，请勿重复点击安装。

首次创建用户级宿主副本时可能耗时较长。以控制台最终成功或失败日志为准；若报错，保留完整日志，
不要把窗口已打开当作插件安装成功。

### 第四步：回到 DSH NEXT 使用

安装流程成功后，进入它启动的 DSH NEXT，在 DSH NEXT 中配置自己的模型服务、选择 DeepSeek `deepseek1214` 模型版本 并开始对话。
Comx 自身不是聊天窗口；单纯打开 Comx 或教程页面，并不会完成插件安装。

若日志显示使用了 `~/.local/share/comx-b7/dsh-desktop/next/` 下的副本，
以后请通过 Comx 的 **「打开 DSH」** 启动这个副本，避免误开系统菜单中的原安装。
该版本的完整插件和破甲流程尚未专项验证，本段描述的是设计操作流程。

### 清理按钮什么时候用

**「清理插件与提示词」是移除功能，不是安装或激活按钮。**
它涉及全部自定义插件、技能、模式及提示词；只有确认要清理时才使用，并先检查备份开关。

## 下载安装与故障排查

### 1. 准备 DSH NEXT

仅支持 **Linux x86_64 / amd64**，不支持 ARM64。
先从 [DSH Desktop / NEXT 官方项目](https://github.com/anywhere-labs/dsh-desktop) 获取并安装 DSH NEXT，
至少启动一次，完成数据目录及 profile 初始化，然后退出 DSH NEXT。

默认数据目录为 `~/.dsh`；如果在 DSH NEXT 中选择了其他目录，后续应使用同一个目录。
本项目的适配目标为 DSH NEXT 中的 DeepSeek `deepseek1214` 模型版本；完整插件和破甲流程尚未专项验证，详见下方验证范围。

### 2. 安装本项目

安装包发布后，从本仓库 [Releases](https://github.com/seriox7/comx_linux/releases) 下载
`comx-b7_1.0.0-2_amd64.deb` 和对应的 `SHA256SUMS.txt`，放在同一目录。
如果 Releases 尚无安装包，可按下方「构建依赖」章节自行构建。

在安装包所在目录打开终端，执行：

```bash
# 核对安装包，输出 OK 后再安装
sha256sum -c SHA256SUMS.txt
sudo apt install ./comx-b7_1.0.0-2_amd64.deb
```

### 3. 启动并确认目录

```bash
comx
```

首次打开后，确认 DSH 主目录和已初始化的 profile 正确：

- 如果提示未找到宿主，点击 **「打开 DSH」**，选择实际的 `dsh-desktop-next` 可执行文件。
  deb 安装的常见位置为 `/opt/DSH NEXT/dsh-desktop-next`。
- 如果没有识别到 profile，点击 **「选择 DSH 目录」**，选择包含 `profiles` 的实际数据目录，通常为 `~/.dsh`。
- 操作前建议开启界面中的 **「自动备份」**。

也可以在启动时指定宿主：

```bash
DSH_APP="/opt/DSH NEXT/dsh-desktop-next" comx
```

### 4. 安装插件并查看结果

确认宿主、数据目录和 profile 后，点击主界面的 **「一键安装」**，查看下方控制台日志。
该操作会部署随包插件、尝试应用宿主补丁，并重启 DSH；运行中的 DSH 可能因此退出。
操作完成前请不要重复点击安装按钮。

如果系统安装目录不可写，程序会在 `~/.local/share/comx-b7/dsh-desktop/next/` 创建用户级副本。
使用了副本时，后续通过本项目的 **「打开 DSH」** 启动它；系统菜单中的原图标可能仍启动原安装。
安装成功与否以完整控制台日志为准，失败时保留日志及备份，便于排查。

### 5. 常见问题与卸载

启动没有窗口时，在终端收集启动日志：

```bash
COMX_BOOTLOG=/tmp/comx-boot.log comx
cat /tmp/comx-boot.log
```

若提示 `comx: command not found`，检查安装是否成功：

```bash
dpkg-query -W comx-b7
```

**「清理插件与提示词」会清理全部自定义插件、技能、模式与提示词，并不只针对本项目。**
请先确认清理范围和备份状态。

卸载管理台：

```bash
sudo apt remove comx-b7
```

卸载管理台不会自动撤销已应用的 DSH 宿主补丁，也不会自动清除用户配置。
需要还原宿主时，应先根据插件说明、安装日志及备份执行恢复，再卸载管理台。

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

原项目作者为 **Rain**，Windows 版获取及联系渠道为 QQ 群 **970972512**。
据仓库维护者确认，Rain 已同意由本维护者公开 Ubuntu/Linux 适配版的源码及安装包，
范围包括 Comx 控制台与 Codex ARMOR；授权沟通记录私下保留。

**本仓库不整体采用 MIT 许可证。** 上述发布许可不自动扩大为对第三方的统一开源许可；
各组件原有的版权、许可证和署名继续保留。`smol-toml` 为 BSD-3-Clause，`yaml` 为 ISC，
随包社区插件保留其 MIT 许可证及上游声明。

详见 [许可及授权说明](LICENSE)、[作者与来源](NOTICE.md) 和 [组件许可清单](LICENSE-REVIEW.md)。

本项目非 DeepSeek 官方产品。使用可选安装功能会修改本机相关配置和宿主文件，
请在操作前阅读界面说明及原项目文档。
