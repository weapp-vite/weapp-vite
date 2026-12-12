---
'@wevu/pixijs': minor
---

feat(wevu): 支持小游戏替换已解码图片的来源

通过 `startMiniGame` 的 `loadImage` 选项接入已有的素材加载器，不改玩法内的图片调用，仍复用同一路径的加载和缓存。未配置时继续使用微信原生图片工厂。
