---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 普通页面场景支持作用域图片加载

`mount()` 的 setup 回调可从第二个参数获取 `loadImage()`，以与小游戏相同的字符串／候选列表写法加载图片。2D 精灵和 3D 贴图复用宿主解码；同场景合并请求，换画布或卸载时清理缓存和在途等待。
