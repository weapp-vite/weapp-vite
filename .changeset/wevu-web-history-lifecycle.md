---
"@wevu/pixijs": patch
---

fix(pixijs): H5 小游戏暂停和恢复兼容浏览器历史缓存

`startWebGame` 在收到 `pagehide` 时暂停当前游戏，页面恢复且画布可见时继续原有进度。玩法继续使用 `suspend()` 和 `enter(..., 'resume')`，不需监听浏览器事件。
