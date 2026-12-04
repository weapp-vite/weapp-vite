---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(weapp-vite): 默认使用原生配置加载器，消除 Vite runner 弃用告警

开发和 CLI 配置读取默认使用 Vite 的 native loader，保留显式 loader 配置和 native 加载失败时的兼容回退。
