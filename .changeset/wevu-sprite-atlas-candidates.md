---
"@wevu/pixijs": patch
---

feat(pixijs): 图集支持按整套素材回退

`loadSpriteAtlas([远程来源, 包内路径], assets)` 按顺序加载各候选自己的 JSON 和对应图片，只有完整通过校验才使用，不混用不同图集的数据与像素。
