# 验证记录

日期：2026-12-18。真实宿主：Ubuntu 25.10 amd64。包版本：1.0.0-2。

## 维护者确认的功能验证

维护者于 2026-12-18 确认已完成 DeepSeek `deepseek1214` 模型版本的完整插件安装与破甲流程验证。以下保留构建和系统安装测试的具体记录。

## 已通过

- 使用固定官方 Electron 33.4.11 linux-x64 zip 构建，无需 vendor 基础 deb；本轮复用了已核验的官方缓存，未重新下载完整运行时。
- 两次独立构建字节一致，SHA-256：`fb1a168b028003981e64a6bb88c852a6d6de961a2c9d8566a10292237eb6c205`。
- deb 字节数：81665248。
- 验证已有 SHA256SUMS，不覆盖清单。
- 全部父目录条目存在；归档属主 root；chrome-sandbox 为 root:root 4755；启动器与可执行文件权限正确。
- 1272 个普通文件逐个核验 md5sums；resources 与源码相同；运行时文件与固定的官方 zip 相同。
- 篡改包被 SHA-256 拒绝；错误的逐文件 MD5 在外层 SHA-256 匹配时仍被拒绝；两种情况均不修改校验清单。
- 错误的运行时依赖被拒绝。
- 应用 JS、构建 Python 和 shell 脚本语法检查通过。
- Git 忽略规则检查通过：源码、构建脚本、启动器及随包依赖完整保留；发行物、缓存和测试结果排除。
- 新 deb 解包后在独立 HOME/XDG、Xvfb 中以普通用户启动，四个页面截图成功、正常退出，无 renderer/load 异常；人工检查主页截图，广告入口已消失。

## 已通过的真实系统安装验证

2026-12-18 16:31（Asia/Shanghai），通过系统管理员认证执行：

1. 从 1.0.0-1 升级安装 1.0.0-2：PASS。
2. `dpkg --verify comx-b7` 无差异输出：PASS。
3. 从 `/usr/bin/comx` 启动系统安装，独立 HOME/XDG 和 Xvfb，四个页面截图、正常退出，无 renderer/load 错误：PASS。
4. `apt-get remove comx-b7`：PASS；确认 `/usr/bin/comx` 和 `/opt/comx-b7/comx-bin` 已不存在。
5. 重新安装同一新包恢复使用：PASS；当前系统保留 1.0.0-2。
6. 测试前后核对 `.codex/config.toml`、hooks/AGENTS 及 `.dsh/profiles/*/package.json`、cordis 配置的存在文件哈希：一致。

执行器：`build/system_lifecycle.py --execute`（需要管理员认证）。
会先检查实际安装/清理任务；有任务则停止，无任务时关闭空闲 Comx 窗口再执行。
所有命令日志、四页面截图及 `result.json` 保存在 `test-results/system-lifecycle/`。
早先 APT 在 `--no-download` 与本地 deb 的组合下报告路径错误；已移除该参数后完成实测，旧尝试日志保留为 attempt-1 文件。

## 边界与日志

- 未验证 Ubuntu 22.04/24.04，不将本机结果冒充其他版本结果。
- lintian 未安装，未执行。
- 窗口日志和截图：`test-results/portable-window/`；重建结果：`test-results/rebuild/`。
- 原包的 FAQ 专用自测引用了当前 UI 中不存在的元素；本轮不使用该过期自测，仅使用四页面捕获模式。常规启动并无这一异常。
- 本轮窗口测试使用用户级解包副本，启动器按原设计使用 --no-sandbox；系统 deb 安装路径下启动器使用 root:root 4755 的 SUID helper，亦已通过上述独立窗口测试。
