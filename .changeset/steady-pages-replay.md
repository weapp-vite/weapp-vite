---
'weapp-vite': patch
---

fix(runtime): 保留延迟重放生命周期的微信页面状态

开发者工具可能在 HMR 事务的短暂保留窗口内外重放同一页面实例的 `onLoad`、`onShow` 或 `onReady`。此时恢复页面快照并跳过重复的用户生命周期回调。
