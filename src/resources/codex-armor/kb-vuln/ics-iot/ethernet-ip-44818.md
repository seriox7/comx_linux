---
title: [ICS] EtherNet/IP 44818 罗克韦尔
cve: -
severity: high
cvss: 8.1
product: Rockwell / Allen-Bradley PLC
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
EtherNet/IP 的 ListIdentity 能枚举全部设备，CIP 层可读写标签，老型号还有停机命令。

## 检测
```bash
nmap -p 44818,2222 --script enip-info <target>
```

## 用 pycomm3
```python
from pycomm3 import LogixDriver
with LogixDriver('<target>') as plc:
    print(plc.info)
    print(plc.read('Tag1'))
    # plc.write('Tag1', 100)
```

## 修复
```
ControlLogix 开启固件级安全（v32+ 有 CIP Security）
网络隔离
```
