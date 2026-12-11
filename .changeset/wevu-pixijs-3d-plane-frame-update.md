---
"@wevu/pixijs": minor
---

feat(pixijs): 允许原地切换 3D 平面的图集帧

`plane.setFrame(atlas.frame(name))` 更新同一平面的裁切和 UV，不重新创建网格或上传贴图；`plane.setFrame()` 恢复整张图。按需绘制的玩法仍用 `invalidate()` 调度，恢复 WebGL 上下文后显示最新帧。
