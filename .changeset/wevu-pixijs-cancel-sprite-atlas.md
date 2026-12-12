---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 支持取消精灵图集加载

`loadSpriteAtlas()` 支持传入 `signal`。取消时停止等待图集 JSON 和图片，不再尝试备用图集；其他调用仍可读取和使用相同素材。
