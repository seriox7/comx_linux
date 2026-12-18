---
title: [Android] SELinux 宽松模式与策略绕过
cve: -
severity: medium
cvss: 6.1
product: Android 4.3+（permissive 或策略缺陷）
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
`getenforce` 返回 `Permissive` 时所有 SELinux 拒绝只记录不拦截；`Enforcing` 下则要找策略里的 `allow` 过宽点。

## 检测
```bash
adb shell getenforce          # Enforcing / Permissive
adb shell dmesg | grep avc    # 看拒绝日志
```

## 常见绕过点
```
1  init 域         init 进程能写很多位置
2  shell 域        adb shell 的权限边界
3  untrusted_app   普通应用，找 allow 到 system_file 的规则
4  厂商自定义域     /sepolicy 里 grep 厂商名
```

## 提权到 root 的路径
```
1  找 setuid 二进制：find / -perm -4000 -type f 2>/dev/null
2  找可写 + 可执行的目录，配合 PATH 劫持
3  找 init.rc 里的 service，如果 binary 可替换
4  找 /data/local/tmp 下可执行的 su（已 root 设备）
```

## Magisk / KernelSU（已 root 后的隐藏）
```
Magisk     Zygisk + DenyList，绕过大部分 root 检测
KernelSU   内核态 root，更隐蔽，需要内核支持
APatch     内核 patch，不需要改 boot.img
```

## 加固建议
```
保持 Enforcing
定期审 /sepolicy 的 allow 规则
关掉 adb root（userdebug 版本才有）
```
