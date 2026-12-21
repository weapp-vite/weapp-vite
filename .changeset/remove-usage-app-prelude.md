---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(weapp-vite): 移除 usage 模式自定义 app prelude

`appPrelude.mode: 'usage'` 不提供自定义 app prelude 语义：不再注入或执行自定义 app prelude，不再生成独立 vendor chunk，发现自定义 `app.prelude` 时会提示该项无效、可安全移除；这是对语义不成立的普通模块兼容行为的撤回，不是执行缺陷修复。`inline`、`entry`、`require` 模式的 `app.prelude.js` 行为不变。
