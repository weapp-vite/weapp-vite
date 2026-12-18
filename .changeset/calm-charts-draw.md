---
'@wevu/echarts': minor
---

feat(echarts): 新增 Wevu ECharts 组件、跨平台 canvas 适配和 Vite 静态模块分析，支持按需裁剪 ECharts 生产产物，并通过 `provideZRender` 和 `getZr()` 自定义图元绘制与交互。

支持 Canvas 2D 图片地址导出，并可通过 `toBase64()` 读取 2D 和微信旧版画布的图片编码。

触摸结束后自动收起图表提示和轴指示器，支持通过 `touch-leave-delay` 调整读数保留时间。

首次初始化等待有效容器尺寸，开启 `autoresize` 后小程序画布可跟随父容器尺寸变化。

支持 `long-press-inspect`，在图内缩放时区分长按滑动读数和直接拖动平移。

新增单画布像素和边长限制，可用 `provideEChartsCanvasBudget` 为多张图共享像素和实例额度。

单图导出沿用画布尺寸上限，纯 ZRender 画布也可指定导出倍率。

新增 `layoutEChartsTooltip`，支持微信原生提示框按画布边缘定位和滚动展示长内容。

修复响应式更新或切换主题时，局部 `media` 规则和时间轴帧误删其他带 ID 系列的问题。

修复微信 `getConnectedDataURL()` 无参调用报错，以及多张联动图无法按布局位置拼接导出的问题。

画布预算计入多图层、渐进绘制和飞线拖尾，隔离单图动画异常。新增热力图和散点窗口索引、原生提示及弹窗避让、滚动容器横向手势锁定。改善小程序点击和多端 Canvas 降级，联动导出忽略隐藏成员并支持排除组件及渐变背景。
