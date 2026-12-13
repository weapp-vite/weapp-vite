---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 普通 Canvas 页面和小游戏共用方向滑动手势

`createSwipeGesture()` 使用逻辑像素判定手指抬起时的四方向净位移，取消事件不触发操作。《火把地牢》支持从火把所在格滑动一步，同时保留点按相邻格。
