---
"@wevu/pixijs": patch
---

fix(wevu-pixijs): 适配抖音小游戏官方屏幕触点

`startDouyinGame()` 将 `screenX/screenY` 转为玩法的逻辑坐标，同时保留已有 `clientX/clientY` 支持。全屏窗口或宿主已知原点的窗口可直接响应点击、拖动和抬起，2D 和 3D 玩法无需自行适配。

抖音和支付宝窗口原点改变时，正在进行的手势会在旧坐标中取消，避免把换算偏移误认成一次拖动。
