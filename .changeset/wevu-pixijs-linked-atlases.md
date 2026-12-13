---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 支持 TexturePacker 多页图集

`loadSpriteAtlas()` 可读取 `meta.related_multi_packs` 声明的图页，支持跨页序列驱动 Canvas 2D 精灵和 WebGL 贴片。`frameSource()` 同时返回帧与所属图页，旧的 `frame()` 仍只查询当前页。
