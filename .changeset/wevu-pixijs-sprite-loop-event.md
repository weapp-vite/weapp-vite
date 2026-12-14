---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 精灵与 3D 贴片支持循环动画事件

`createSpriteAnimation()` 新增 `onLoop`，正放、倒放或跨过多圈时按实际播放进度通知，每次帧更新最多一次。即使画面落回相同帧也不会漏掉循环；暂停、跳帧和切换序列不会伪造循环。
