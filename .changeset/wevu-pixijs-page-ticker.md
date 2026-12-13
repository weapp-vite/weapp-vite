---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 普通页面与小游戏共享动画时钟接口

`useGraphicsPage()` 返回的对象可直接作为 2D 精灵或 3D 贴片的 `ticker`。也可用 `onFrame()` 在绘制前按秒更新，并用 `invalidate()` 合并请求一次重绘。页面时钟不在后台推进，卸载时释放订阅，不添加独立帧循环。
