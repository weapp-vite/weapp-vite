---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(react): 在通用动态模板中标记无法显示的内容

通用动态模板会在不支持的宿主标签、超出渲染深度的子节点和 `input` 子节点所在位置显示提示，保留其他可渲染内容，不影响自定义 WXML、静态模板或原生 DOM。
