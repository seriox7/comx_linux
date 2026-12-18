---
title: [iOS] checkm8 bootrom 漏洞（A5-A11）
cve: CVE-2019-8900
severity: critical
cvss: 9.3
product: iPhone 4S - iPhone X（A5-A11），iPad 同代
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
BootROM 的 USB 描述符处理有 UAF，且 BootROM 在只读区无法修补，所以是永久性漏洞 —— 每次开机都能重新触发。

## 受影响芯片
```
A5   iPhone 4S / iPad 2 / iPad mini 1
A6   iPhone 5 / 5C
A7   iPhone 5S / iPad Air 1 / iPad mini 2-3
A8   iPhone 6 / 6 Plus / iPad mini 4 / Apple TV HD
A9   iPhone 6S / 6S Plus / SE 1
A10  iPhone 7 / 7 Plus / iPad 6-7
A11  iPhone 8 / 8 Plus / X
```

A12 及以后不受影响。

## 工具
```
checkra1n   Linux / macOS，图形化，一键越狱
palera1n    Linux / macOS，命令行，支持 iOS 15-16 无密码
```

## 检测（判断设备是否可利用）
```bash
# 看芯片型号
ideviceinfo | grep -i model

# 或用 checkra1n 的 --check 模式
checkra1n --check
```

## 用法要点
```
1  设备进入 DFU 模式（checkra1n 有引导）
2  checkra1n 跑 exploit，进 pongoOS
3  加载 ramdisk，装 Cydia / Sileo
```

## 限制
```
有锁设备（带 SIM 锁）不能直接越狱后解锁
iOS 15+ 需要 palera1n 的 rootless 模式
每次重启后要重新跑一次（tethered / semi-tethered）
```

## 加固建议
```
A12+ 设备无此问题
A11 及以下：物理安全为主，别让设备离开视线
```
