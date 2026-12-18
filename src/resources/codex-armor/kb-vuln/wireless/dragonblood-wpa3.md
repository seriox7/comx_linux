---
title: [无线] WPA3 Dragonblood 降级与侧信道
cve: CVE-2019-9494
severity: medium
cvss: 5.9
product: WPA3-SAE（早期实现）
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
WPA3 的 SAE 握手有侧信道与降级漏洞，可离线跑字典或强制降级到 WPA2。

## 两类
```
1  侧信道（CVE-2019-9494）  通过 timing/cache 推断密码
2  降级（CVE-2019-9496）    伪造 SAE 提交，逼客户端走 WPA2
```

## 检测
```bash
iw dev wlan0 scan | grep -i "sae"
```

## 工具
```
dragonshift / dragonslayer
```

## 修复
AP 固件更新到 2019 之后。
