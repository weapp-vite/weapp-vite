---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 支持从 Canvas 2D 更新 3D 纹理

`renderer.updateTexture(source)` 和 `scene.updateTexture(source)` 可以刷新所有共用同一张源图的网格。可直接把离屏 2D 画布用于 3D 计分牌、动画或状态提示，不用重复创建网格。《浮阶谜径》已接入过桥进度牌。
