---
title: [Android] ADB 调试端口暴露（5555）
cve: -
severity: critical
cvss: 9.8
product: Android 设备 / 模拟器 / 云手机
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
`adbd` 监听 `0.0.0.0:5555` 且未授权，任何能连通该端口的人可直接 `adb shell`，等价于设备完全控制。

## 检测
```bash
# 1 端口探测
nmap -p 5555 --script=banner <target>

# 2 直连
adb connect <target>:5555
adb devices
adb shell id
```

`adb shell` 返回 `uid=2000(shell)` 或 `uid=0(root)` 即确认。

## 判定标准
```
能连上并执行 id          → 确认未授权
能 connect 但 shell 拒绝  → 有授权弹窗，未确认
```

## 影响
```
读全部应用数据（配合 run-as 或 root）
装应用、改配置、录屏、截屏、模拟点击
拿到 WLAN / 账号 / 短信（视权限）
```

## 修复
```
关闭开发者选项里的「USB 调试」与「无线调试」
必须用时：adb tcpip 绑定内网 + adb 授权白名单
云手机/模拟器：映射到内网，不要暴露公网
```
