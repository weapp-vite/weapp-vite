---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 提供跨端素材取消控制器

从 `@wevu/pixijs/game` 导入 `createGameAbortController()`，将 `signal` 传给 `loadBundle()` 或原生小游戏的 `downloadAsset()`。换关时可用 `abort()` 结束对应等待，不依赖宿主全局 `AbortController`，也不会取消其他未使用该信号的素材加载。
