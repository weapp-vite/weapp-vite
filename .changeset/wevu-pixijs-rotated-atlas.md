---
"@wevu/pixijs": minor
---

feat(wevu): 支持精灵图集的 90 度旋转帧

读取 PixiJS/TexturePacker 对象格式的 `rotated: true`，绘制时自动恢复正向，保留原有裁边偏移、显示尺寸与拾取范围。自定义帧可以直接指定旋转存放，不创建额外图片。
