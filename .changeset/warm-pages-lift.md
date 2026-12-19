---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(runtime): 保留微信开发者工具热重载时的页面状态

开发者工具在脚本补丁后可能复用同一 Page 对象并重放 `onLoad`。此时恢复热重载前的页面数据，避免实例状态被默认值覆盖。
