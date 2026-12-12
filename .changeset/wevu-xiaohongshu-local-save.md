---
"@wevu/pixijs": patch
---

feat(pixijs): 为小红书小游戏接入本地存档读写

沿用 `createSave()` 读写分数和设置。适配 Android 和 iOS 的键枚举，保留原生旧值且不覆盖未确认归属的存档键。同步删除未确认，`remove()` 返回 `false`，不执行异步删除。
