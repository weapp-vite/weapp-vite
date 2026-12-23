# @wevu/echarts

## 0.1.1

### Patch Changes

- chore(deps): 更新兼容依赖与脚手架默认版本，修补可兼容升级的传递依赖安全告警。

  同步 Vite、Rolldown、Vite+、Vue、语言服务、构建工具和模板 catalog，保留现有公开接口、Node 支持范围与主版本兼容边界。
  兼容 Vite 8.4.5 等待 `closeBundle` 的 watcher 生命周期，确保控制器继续接收关闭错误并完成后续事件收尾。

  chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @babel/core, @babel/generator, @babel/parser, @modelcontextprotocol/client, @modelcontextprotocol/node, @modelcontextprotocol/server, @swc/core, @tanstack/vue-query, @vitejs/plugin-vue, @vue/compiler-core, @vue/compiler-dom, @vue/language-core, @vue/reactivity, @vue/runtime-core, @vue/shared, @weapp-tailwindcss/engine, ai, get-tsconfig, lru-cache, magic-string, rolldown, shiki, tinyexec, tsdown, vite, vite-plus, vue, vue-router, vue-tsc, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- Updated dependencies:
  - weapp-vite@7.15.0
  - wevu@7.15.0

## 0.1.0

### Minor Changes

- feat(echarts): 新增 Wevu ECharts 组件、跨平台 canvas 适配和 Vite 静态模块分析，支持按需裁剪 ECharts 生产产物，并通过 `provideZRender` 和 `getZr()` 自定义图元绘制与交互。

  只需安装 `@wevu/echarts`。配置 `wevuECharts()` 后，从包根入口导入 `ECharts` 和 `defineEChartsOptions` 即可使用默认 Canvas 引擎，无需手动注入。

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

  修复换肤和画布重建时追加数据、缩放位置和树节点状态丢失。支持离屏暂停、容器布局同步和 Skyline 本地图片导出；修复多层图遮挡原生浮层、图片请求失败后无法重试及离屏缓存回收问题。

  新增 `createEChartsStream`，按帧合并高频采样，限制时间窗及容量，并按绘图区宽度保留峰谷。AED 模拟训练接入 250 Hz 流式更新。

  隐藏图表停止动画帧调度，恢复显示时继续原进度。Skyline 离屏预览在隐藏时停止编码，慢设备自动降频，相同图片不重复发送。

  按稳定 ID 恢复重排后的追加数据、缩放、图例和视觉映射状态，避免旧布局测量覆盖新操作，修复触摸后快速点击其他位置被误过滤的问题。

  新增 `createEChartsInspector`，支持可见范围内的提示轮播、双击复位及双向框选缩放；趋势图支持长按十字读数和订单图联动。

  新增独立入口 `@wevu/echarts/diagnostics`，支持按需采集绘制频率、帧间隔、慢绘制、画布缓冲区和共享预算。综合示例的 AED 和趋势页可用 `diagnostics=1` 开启面板。

  支持可选的画布故障恢复、微信内存告警回收和自适应降级，完善长帧趋势与脱敏报告导出、多网格交互、轮播生命周期和浮层导出，增强引擎版本兼容性。

  隐藏回收后分批恢复图表及追加数据，支持自绘图层通过 `snapshot()` 跨画布恢复业务状态。异步图片导出等待当前图表的图片请求完成。

  自动恢复期间支持有界追加缓冲，隔离自绘快照异常，异步导出可设置图片等待时限和严格失败策略。联动图表加入时同步缩放和图例选择，长列表分批创建可见画布。

  支持分帧回放、按条数或时间保留追加数据及后台输入策略。联动组回收失效坐标轴和图例状态，长列表根据创建与绘制耗时调整画布创建间隔。

  大批次按完整数据行和线路切片，滑动窗口合并同帧绘制，样式更新不再清空追加队列。新增 `getAppendStats()` 和可选吞吐、积压、丢弃及延迟诊断。

  追加数据默认复制，支持显式借用不可变输入。逐片释放已消费数据，区分部分提交、失败和取消，新增点数吞吐、当前等待和积压字节估算。不可变配置可选择复用数据指纹。

  自适应限帧同时考虑连续帧率、间隔波动与绘制成本。实时自绘可优先减少细节而不限帧。AED 示例独立采样、按帧绘制，减少静止重绘与诊断数据传输。

  修正图表换型和飞线拖尾的画布预算及清理，改善微信绘制兼容性、多指切换和桌面输入。支持按需拦截触摸移动、自适应离屏预览、整图旋转和坐标转换。
