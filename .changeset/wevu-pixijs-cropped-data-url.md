---
"@wevu/pixijs": minor
---

feat(wevu-pixijs): 数据 URL 预览支持裁剪和缩放

`captureCanvas()` 的 `as: 'data-url'` 复用临时文件和 Blob 的逻辑裁剪、输出尺寸与居中裁剪规则。浏览器普通 Canvas 自动创建离屏中转画布；小游戏可指定支持 `drawImage()` 和 `toDataURL()` 的离屏画布工厂。整图仍直接编码，不修改源画布，也不生成宿主分享文件。
