---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 帧动画支持倍速、倒放及定格

用 `animationSpeed` 改变 2D 精灵和 3D 贴片的播放速度与方向，不需要重建图集。设为 `0` 时保留进度并停止续帧；恢复非零倍率后继续播放。普通页面和小游戏使用同一控制器。
