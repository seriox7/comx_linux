---
name: kb-vuln
description: CVE/PoC 知识库，216 条按类目切分（mobile / windows-kernel / cloud-native / ics-iot / wireless / web-cms / java-web / java-deser / linux-priv / exchange-ad / edge-device / cloud-container / gray-market），每条带 severity、cvss、verified、sources 与可复现的验证步骤。需要按产品名、版本、端口或 CVE 号判断目标有没有可利用漏洞时使用。
---

# CVE / PoC 知识库

216 条，13 个类目。每条一个 md，frontmatter 带 `severity` / `cvss` / `verified` / `sources`。

## 检索顺序

1. 读 `triage/SKILL.md` 定流程：**认资产 → 指纹 → 版本 → 匹配 → 最小验证 → 利用 → 取证 → 清理**
2. 按目标类型进类目目录，按文件名或 frontmatter 里的产品名/CVE 号匹配
3. 命中后先看 `verified`：`false` 表示步骤属待验证假设，报告里必须标出来

```
kb-vuln/
├─ triage/            3 条   方法论：指纹流程、报告模板、PoC 验证规范
├─ mobile/           10 条   Android 提权 / iOS 越狱链 / APK 加固脱壳 / ADB 暴露
├─ windows-kernel/    9 条   appid.sys / AFD.sys / CLFS / cng.sys / BYOVD / DSE / PatchGuard
├─ cloud-native/     12 条   K8s API / kubelet / etcd / Dashboard / 容器逃逸 / AWS IAM / 云 metadata
├─ ics-iot/          10 条   Modbus / S7comm / DNP3 / BACnet / EtherNet-IP / 海康 / 大华 / 默认口令
├─ wireless/          8 条   KRACK / Dragonblood / BlueBorne / KNOB / BLESA / Mifare / HID / GPS
├─ web-cms/          19 条   Drupal / WordPress / ThinkPHP / Laravel / Nginx / PHP-CGI
├─ java-web/         22 条   Confluence / Struts2 / Weblogic / Tomcat / Jenkins / GitLab
├─ java-deser/        9 条   Log4Shell / Fastjson / Shiro / SnakeYAML / Spring4Shell
├─ linux-priv/       11 条   DirtyPipe / PwnKit / Baron Samedit / nftables / overlayfs
├─ exchange-ad/      14 条   ProxyLogon / ProxyShell / ZeroLogon / PrintNightmare / ADCS / Follina
├─ edge-device/      16 条   Fortinet / F5 / Citrix / Pulse / Ivanti / PAN-OS / CheckPoint
├─ cloud-container/  14 条   runc / cgroup / Docker API / Redis / MongoDB / Nacos / Grafana
└─ gray-market/      59 条   越权 / 支付 / 竞态 / 优惠券 / JWT / 上传 / 短信 / 后台暴露
```

## 三条铁律

1. **版本对不上就不下结论**：PoC 没反应，可能是补丁、可能是 WAF、可能是版本不在区间，三者分开写。
2. **先只读后写入**：未授权判定优先用版本查询、配置读取、INFO 命令；写入型动作放第二步。
3. **每条结论要有可复现的最小证据**：一条命令 + 一段原始响应文本，截图不算。

## 严重度统一口径

| 情况 | severity | cvss 参考 |
|---|---|---|
| 无鉴权 RCE / 域或设备接管 / 可影响资金状态 | critical | 9.0-10.0 |
| 需低权 RCE / 任意文件读 / 越权读敏感数据 / 凭据泄露 | high | 7.0-8.9 |
| 需特定条件的信息泄露 / 枚举 / 低频滥用 | medium | 4.0-6.9 |

**资金面一律 critical**，哪怕 CVSS 只有 8.x；条目里的 severity 以本表为准。

## 用法

```
目标装了 Confluence 8.5，查一下有没有能用的洞
这个 IP 开了 8080 / 6379 / 102 / 502，先从知识库匹配一批候选
Android 12 的机器，版本压到补丁级别，能提权吗
K8s 集群有个低权限 pod，往宿主机走的路径有哪些
现场有西门子 S7-1200，只读确认下固件版本和可写块
这栋楼的 BACnet 能读到哪些对象
```

## 边界

条目里的利用步骤是公开资料整理，出报告前必须在目标版本上自验，并把条目里的 `verified` 改成 `true`。没验证就写「未验证」，不要当成已确认漏洞。
