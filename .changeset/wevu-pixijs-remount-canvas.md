---
'@wevu/pixijs': minor
---

feat(pixijs): 支持页面重新绑定替换后的 Canvas

布局替换同一选择器下的画布节点后，可调用 `mount()` 返回的 `remount()`。SDK 会释放旧场景并在新画布上重新初始化；setup 可指定 `dispose` 清理动画和订阅。普通尺寸刷新不重新建场景。
