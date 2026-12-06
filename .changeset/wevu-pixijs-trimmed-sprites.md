---
"@wevu/pixijs": minor
---

feat(wevu): 支持裁边精灵图集并保留原始逻辑尺寸

命名图集可用 `sourceSize` 和 `spriteSourceSize` 指定裁边前大小及偏移。缩放、拾取和换帧沿用未裁边画面的尺寸，绘制只提交实际裁剪块。手写精灵帧也可直接提供 `trim`。
