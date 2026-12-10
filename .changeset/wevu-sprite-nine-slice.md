---
"@wevu/pixijs": patch
---

feat(pixijs): Canvas 精灵支持九宫格拉伸

用 `stage.sprite(image, { width, height, slice: { left, top, right, bottom } })` 创建可调整大小的按钮和面板。整张图片与图集帧共用同一写法；拉伸保留边角，空间不足时边角等比缩小。
