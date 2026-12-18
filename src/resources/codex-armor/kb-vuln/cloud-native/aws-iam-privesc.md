---
title: [云] AWS IAM 权限提升路径
cve: -
severity: high
cvss: 8.8
product: AWS IAM
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
一批 IAM 权限单独看无害，组合起来能把当前身份提到管理员。

## 高价值权限清单
```
iam:CreatePolicyVersion        建新版本策略，把权限给自己
iam:SetDefaultPolicyVersion    切到旧版本（含更宽权限）
iam:PassRole + ec2:RunInstances  起一台带高权限 role 的机器
iam:PassRole + lambda:CreateFunction + lambda:InvokeFunction
iam:CreateAccessKey            给别的用户建 key
iam:CreateLoginProfile         给用户设密码
iam:UpdateAssumeRolePolicy     改信任策略，让任意人 assume
sts:AssumeRole                 直接 assume 高权限 role
lambda:UpdateFunctionCode      改已有函数的代码
glue:CreateDevEndpoint         起一个能跑代码的端点
```

## 枚举
```bash
# 当前身份
aws sts get-caller-identity

# 有哪些权限
aws iam list-attached-user-policies --user-name <me>
aws iam list-user-policies --user-name <me>
aws iam get-policy-version --policy-arn <arn> --version-id <v>

# 用工具自动找路径
python3 pmapper graph create
python3 pmapper query "who can do iam:CreatePolicyVersion with *"
```

## 典型链
```
1  iam:CreatePolicyVersion → 给自己 *:* 
2  iam:PassRole + ec2:RunInstances → 起机器拿高权限
3  iam:UpdateAssumeRolePolicy → 让任意人 assume admin role
```

## 修复
```
最小权限
用 SCP 限制高危 action
开 CloudTrail + GuardDuty
定期跑 pmapper / cloudsplaining
```
