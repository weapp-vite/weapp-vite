---
'@wevu/echarts': minor
---

feat(echarts): 新增 Wevu ECharts 组件、跨平台 canvas 适配和 Vite 静态模块分析，支持按需裁剪 ECharts 生产产物，并通过 `provideZRender` 和 `getZr()` 自定义图元绘制与交互。

支持 Canvas 2D 图片地址导出，并可通过 `toBase64()` 读取 2D 和微信旧版画布的图片编码。

触摸结束后自动收起图表提示和轴指示器，支持通过 `touch-leave-delay` 调整读数保留时间。
