---
title: [Android] WebView 远程代码执行面
cve: CVE-2020-6507 等
severity: high
cvss: 8.1
product: Android WebView（Chrome < 83 等）
verified: false
sources: 公开资料整理（厂商公告 / 公开分析）
---

## 一句话
WebView 的 V8 / Blink 漏洞可以在渲染恶意页面时执行任意代码，宿主 app 有 `addJavascriptInterface` 时可直接调 Java 方法。

## 高风险配置
```java
// 1 JS 桥暴露（4.2 之前反射任意方法）
webView.addJavascriptInterface(new JsBridge(), "android");

// 2 允许 file 访问
webView.getSettings().setAllowFileAccess(true);
webView.getSettings().setAllowFileAccessFromFileURLs(true);
webView.getSettings().setAllowUniversalAccessFromFileURLs(true);

// 3 混合内容
webView.getSettings().setMixedContentMode(MIXED_CONTENT_ALWAYS_ALLOW);
```

## 检测
```bash
# 看 WebView 版本
adb shell dumpsys webviewupdate | grep -i version

# 看目标 app 是否暴露 JS 桥（jadx 搜）
grep -r "addJavascriptInterface" 
```

## 攻击链
```
1  用户点开恶意链接（或 app 内加载可控 URL）
2  WebView 渲染，触发 V8 漏洞
3  拿到 renderer 进程的代码执行
4  若有 JS 桥 → 反射调用宿主 Java 方法
5  组合 file:// 读取私有文件
```

## 加固建议
```
minSdk >= 21 时用 @JavascriptInterface 白名单
关掉 file 跨域访问
WebView 更新走 Google Play 系统组件
加载外部 URL 前做域名白名单
```
