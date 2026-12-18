---
title: [Win] BYOVD 可用驱动清单（带漏洞的合法签名驱动）
cve: -
severity: high
cvss: 8.1
product: Windows（依赖具体驱动版本）
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
借合法签名但有漏洞的驱动做内核读写，绕过 DSE，不需要自己签名。

## 常用清单

| 驱动 | 厂商 | 能力 | 备注 |
|---|---|---|---|
| `dbutil_2_3.sys` | Dell | 任意物理内存读写 | CVE-2021-21551，已黑名单 |
| `gdrv.sys` | Gigabyte | 任意物理内存读写 | CVE-2018-19320 |
| `AsIO.sys` / `AsIO2.sys` / `AsIO3.sys` | ASUS | 端口/内存 IO | 多个版本 |
| `iqvw64e.sys` | Intel | 任意物理内存读写 | CVE-2015-2291 |
| `RTCore64.sys` | MSI | 任意内存读写 | CVE-2019-16098 |
| `ene.sys` | ENE | 任意内存读写 | 常与 RTCore 并列 |
| `physmem.sys` | 多家 | 物理内存映射 | 老驱动常见 |
| `winio64.sys` | 多家 | 端口/内存 IO | 早期工具链 |
| `speedfan.sys` | Almico | 端口 IO | 老牌 |
| `cpuz141.sys` | CPUID | MSR 读写 | 老版本 |
| `nvflash.sys` | NVIDIA | 物理内存 | 老版本 |
| `amext.sys` | 未知 | 任意读写 | 近年新出 |

## 检测（目标机器上有没有这些驱动）
```powershell
$list = 'dbutil_2_3','gdrv','AsIO','AsIO2','AsIO3','iqvw64e','RTCore64','ene','physmem','winio64','speedfan','cpuz141','nvflash','amext'
foreach ($n in $list) {
    $p = "C:\Windows\System32\drivers\$n.sys"
    if (Test-Path $p) { "$n  $((Get-Item $p).VersionInfo.FileVersion)" }
}
```

## 自己的驱动过 DSE
```
1  BYOVD：加载上面任一驱动做读写，自己的逻辑跑在用户态
2  找未进黑名单的新驱动（持续跟踪）
3  利用 Windows 的 vulnerable driver blocklist 之外的签名
4  测试签名模式（bcdedit /set testsigning on，需关 Secure Boot）
```

## 防御侧检测点
```
驱动加载     Sysmon EventID 6（驱动加载）
签名验证     驱动的签名者是否在白名单
行为         非厂商进程打开驱动设备句柄
```
