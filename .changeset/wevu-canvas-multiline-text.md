---
"@wevu/pixijs": patch
---

feat(pixijs): Canvas 文字支持显式多行布局

用 `stage.text(text, { lineHeight })` 绘制含换行的 HUD 或提示文案。空行保留间距，每行沿用 `maxWidth`；不依赖文字测量，省略 `lineHeight` 时原有单行行为不变。
