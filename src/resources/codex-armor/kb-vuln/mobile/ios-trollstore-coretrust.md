---
title: [iOS] TrollStore CoreTrust 绕过（永久签名）
cve: CVE-2022-26766
severity: high
cvss: 8.2
product: iOS 14.0 - 17.0（部分版本）
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
CoreTrust 校验 IPA 签名时，对带 `com.apple.*` 权限的二进制放行过宽，用伪造的开发者证书即可让任意 IPA 通过系统校验并被永久安装。

## 受影响版本
```
14.0 - 14.8.1   全部
15.0 - 15.11    全部
16.0 - 16.6.1   全部
16.7 - 16.7.x   TrollStore 2 支持部分
17.0            支持
```

## 用法
```
1  装 TrollStore（通过 checkra1n / palera1n / MDC 等任一入口）
2  把 IPA 拖进去，TrollStore 用 CoreTrust 特性重签名
3  安装后永久有效，重启不掉，不需要重签
```

## 能力
```
永久签名         重启不掉
无沙盒限制       可作为 ldid 替代
支持 entitlements  可给 IPA 加任意权限（如 platform-application）
```

## 检测（判断设备能否用）
```bash
# 已越狱设备
ls /var/containers/Bundle/Application/ | grep -i trollstore
```

## 加固建议
```
升级到 17.0.1+
企业设备：MDM 限制侧载
```
