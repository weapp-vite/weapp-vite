---
"@wevu/pixijs": patch
---

feat(pixijs): 小红书小游戏接入原生短音效

已有小红书小游戏可复用 `playSound()` 和 `stopSounds()`，使用宿主音频的音量与循环设置。切后台或停局时释放本局音效，不改变系统静音设置；验证范围为 Chromium 宿主模拟。
