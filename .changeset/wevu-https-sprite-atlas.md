---
"@wevu/pixijs": patch
---

feat(pixijs): 支持通过 HTTPS 素材源加载图集

可用 `loadSpriteAtlas({ url }, assets)` 共用小游戏和 H5 的素材加载。图集中的图片地址以 JSON 请求地址为基准，原有本地图集与预加载图片用法不变。
