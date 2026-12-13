---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 普通页面复用小游戏图集加载

普通页面的 `assets` 可直接传给 `loadSpriteAtlas()`，从同套素材驱动 2D 精灵或 WebGL 贴片。场景新增 `loadJson()` 和可配置的 `readAssetText`，共享并发读取并在场景释放时取消等待。
