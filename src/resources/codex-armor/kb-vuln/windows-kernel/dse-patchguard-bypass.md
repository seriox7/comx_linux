---
title: [Win] DSE 与 PatchGuard 绕过思路
cve: -
severity: high
cvss: 7.9
product: Windows x64（开启 Secure Boot / HVCI 时更难）
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
DSE 拦未签名驱动加载，PatchGuard 周期性校验内核关键结构；两者都不是不可绕，但代价递增。

## DSE 绕过路线（按难度）
```
1  BYOVD              用合法签名驱动，不碰 DSE —— 最实用
2  测试签名模式        bcdedit /set testsigning on，需要关 Secure Boot
3  签名伪造           偷合法证书 + 时间戳，微软会吊销
4  g_CiOptions patch  改内核变量跳过校验，PatchGuard 会抓
5  HVCI 关闭后加载    需要先关 VBS，重启生效
```

## PatchGuard 绕过
```
1  hook 掉校验函数（KeBugCheckEx 的调用点）
2  改 DPC 定时器，让校验跑不到关键结构
3  用 hypervisor 隐藏（VT-x / EPT hook）—— 最干净
4  只读操作，不改被校验的结构
```

## 检测（判断目标环境）
```powershell
# Secure Boot
Confirm-SecureBootUEFI

# HVCI / VBS
Get-CimInstance -ClassName Win32_DeviceGuard -Namespace root\Microsoft\Windows\DeviceGuard |
  Select-Object -ExpandProperty SecurityServicesRunning

# 测试签名
bcdedit /enum {current} | Select-String testsigning
```

## 实践建议
优先级：BYOVD（不动 DSE）> 测试签名模式 > 自签 + 关 DSE > PatchGuard 绕过。越往后代价越高、越容易被抓。
