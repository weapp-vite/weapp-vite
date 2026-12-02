---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 修复纯样式更新重复发布页面脚本

纯 CSS 更新只刷新样式产物，不再触碰未变化的页面脚本时间戳。
