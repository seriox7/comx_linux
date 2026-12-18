---
title: [Android] APK 加固脱壳（360/乐固/梆梆/爱加密）
cve: -
severity: high
cvss: 7.5
product: Android 加固 APK
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
加固厂商把 dex 加密后由 native 壳在运行时解密并 `InMemoryDexClassLoader` 加载，脱壳就是在内存里把解密后的 dex 捞出来。

## 加固识别
```
360 加固      libjiagu.so / libjiagu_x86.so，assets/ 下有 .so 或 .dat
腾讯乐固      libshella.so / libshellx.so，tencent 特征串
梆梆          libDexHelper.so / libsecexe.so
爱加密        libexec.so / libexecmain.so
娜迦          libchaosvmp.so / libddog.so
```

一条命令看 lib：
```bash
unzip -l target.apk | grep -E '\.so$'
```

## 脱壳路线（按优先级）

**① FART / youpk（整体 dump，最稳）**
```
FART    基于 ART 的 dex 整体抽取，跑一遍 app 自动落盘所有 dex
youpk   编译到 AOSP，刷入后运行目标 app，输出到 /data/local/tmp
```
产物在 `/data/app/<pkg>/` 或 `/sdcard/`，用 `dex2jar` + `jadx` 打开。

**② BlackDex（免 root，APP 内脱）**
```
BlackDex 直接装到设备，选目标 app 脱壳
支持 360/乐固/梆梆/爱加密/娜迦/顶象
产物在 /sdcard/Android/data/com.wrbug.dexextractor/files/
```

**③ frida-dexdump（frida 通用）**
```bash
frida-dexdump -U -f <package> -d 5000
# 扫内存里的 dex magic（64 65 78 0a 30 33 35 00）
```

**④ FRIDA-DEXDump（内存搜索式）**
```javascript
// 搜所有 dex magic，dump 出来
Process.enumerateRanges('r--').forEach(function (r) {
    try {
        var m = Memory.scanSync(r.base, r.size, '64 65 78 0a 30 33 35 00');
        m.forEach(function (hit) {
            console.log('dex at', hit.address, 'size', r.size);
        });
    } catch (e) {}
});
```

## 反调试绕过（脱壳前必须先过）
```javascript
// 1 关 ptrace 检测
var ptrace = Module.findExportByName(null, 'ptrace');
Interceptor.replace(ptrace, new NativeCallback(function () { return 0; }, 'int', ['int', 'int', 'pointer', 'pointer']));

// 2 关 TracerPid 检测
var open = Module.findExportByName(null, 'open');
Interceptor.attach(open, {
    onEnter: function (a) { this.p = a[0].readCString(); },
    onLeave: function (r) {
        if (this.p && this.p.indexOf('status') >= 0) {
            // 把 TracerPid 改成 0
        }
    }
});

// 3 关 frida 端口检测（27042/27043）
// 用 frida-server 改名 + 非默认端口：frida-server -l 0.0.0.0:12345
```

## 加固完整性校验绕过
```
签名校验    hook PackageManager.getPackageInfo → 返回原签名
CRC 校验    hook 读文件函数，返回原始字节
反重打包    hook getPackageInfo 的 signatures 与 installTime
```

## 判定
```
脱出来的 dex 能被 jadx 反编译出 Java 代码  → [OK]
只有壳的 stub 类                          → [X]，换 youpk
```
