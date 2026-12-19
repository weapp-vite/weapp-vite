# @wevu/echarts

Wevu 的 Apache ECharts 组件，支持小程序 canvas 2D、legacy canvas 和 Web canvas。

## 自定义绘制与系列覆盖

ECharts 6.1 的 `echarts/charts` 导出 23 个内置系列，包含 `CustomChart`。需要坐标轴映射、数据缩放或系列提示时使用 `type: 'custom'` 和 `renderItem`。需要自己管理图元、动画和触摸时，可用 `provideZRender` 直接操作组件的 ZRender 实例。两者可以共用同一张画布。

```ts
import { canvasEngine, graphic, registerEChartsModules } from '@wevu/echarts/core'
import { provideECharts, provideZRender } from '@wevu/echarts/injection'
import { CanvasRenderer } from 'echarts/renderers'

registerEChartsModules([CanvasRenderer])
provideECharts(canvasEngine)
provideZRender((zr, chart) => {
  const dot = new graphic.Circle({ shape: { r: 12 }, style: { fill: '#5374d5' } })
  function resize(width: number, height: number) {
    dot.setShape({ cx: width / 2, cy: height / 2 })
  }
  resize(chart.getWidth(), chart.getHeight())
  dot.on('click', () => {
    dot.setStyle('fill', '#16755e')
  })
  zr.add(dot)
  return {
    resize,
    dispose() {
      zr.remove(dot)
    },
  }
})
```

在页面或包装组件的 setup 中注入，用 `<ECharts init-on-visible autoresize />` 承载即可。纯绘制不需要传 `option` 或注册系列，但仍使用 ECharts 核心和 Canvas 渲染器。微信按需加载时把渲染器注册和图元代码放在图表分包中，不要从主包导入完整的 `echarts`。使用异步引擎时，预加载不会执行绘制回调。

每个后代画布初始化后单独执行一次回调，在首次应用图表配置之后、`inited` 之前执行。尺寸变化后 `resize` 接收逻辑像素；销毁前 `dispose` 用于解绑业务监听和释放资源。不要自行销毁共享的 `zr`。只想操作某张图时，可通过组件 ref 的 `getZr()` 获取原生实例；初始化前和释放后返回 `null`，不会触发加载。图元、函数和实例都不要传给微信 `setData`。

## 安装

```sh
pnpm add @wevu/echarts echarts
```

`@wevu/echarts` 只提供 Wevu 组件、平台适配和模块分析，ECharts 由宿主项目单独安装和提供。微信小程序建议将图表页及注册代码放在同一分包，不在主包导入图表，也不要将 `echarts` 添加到全局 npm 入口。

在 `vite.config.ts` 中加入自动模块分析插件。在图表页 setup 中调用 `provideECharts(canvasEngine)`，只向组件提供 `init` 和 `setPlatformAPI`，避免整套 `echarts/core` 导出被保留。已有项目仍可注入完整的 `echarts/core` 命名空间。小程序使用组件子路径的默认导入，以便编译器生成 `usingComponents`。

```ts
import { wevuECharts } from '@wevu/echarts/vite'
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  plugins: [wevuECharts()],
})
```

多个微信分包使用不同的动态图表时，`modules` 可按源文件返回依赖，避免所有页面都注册同一批图表。回调收到不含查询参数的文件路径，仅在文件调用 `defineEChartsOptions()` 时执行。静态分析得到的模块仍会自动合并。

```ts
wevuECharts({
  modules: filename => filename.endsWith('/reports/sales.vue')
    ? ['BarChart', 'GridComponent', 'TooltipComponent']
    : [],
})
```

上例中销售页可调用 `defineEChartsOptions(data)` 加载接口配置，其他分包的静态折线图不会因此引入柱状图。数组形式的 `modules` 仍对所有调用助手的文件生效。

`grid`、`xAxis` 和 `yAxis` 默认只引入 `GridSimpleComponent`。微信异步柱状图不需要坐标指示器，普通点击与 `itemclick` 仍可用。声明 `axisPointer` 或 `tooltip` 会按需带入指示器；若仅在运行时通过 `setOption()` 或 `dispatchAction()` 使用指示器，请在 `modules` 中显式指定 `AxisPointerComponent` 或 `GridComponent`。

## 微信主包按需加载图表引擎

主包页面需要原地显示图表时，从 `@wevu/echarts/injection` 导入注入函数，避免在主包静态引用引擎。微信示例 `pages/chart-loader/index` 使用 `lazy-init`，可直接点击「加载图表」，也可先点「仅预加载引擎」，等用户需要时再绘制：

```ts
// engine.ts：将跨包导入放在独立的 TS 模块中，交给原生分包分析器处理。
export function loadCharts() {
  return import('../echarts/lazy')
}
```

```ts
// 页面 setup
import { provideEChartsBundle } from '@wevu/echarts/injection'
import { ref } from 'wevu'
import { loadCharts } from './engine'

const bars = ref(false)
const preload = provideEChartsBundle(loadCharts, {
  sources: charts => charts.createVisitorOption(false),
  ranking: charts => charts.createVisitorOption(true),
}, { timeout: 15000 })
```

```vue
<ECharts ref="chart" :option-key="bars ? 'ranking' : 'sources'" lazy-init shallow-update />
```

多张图可分别指定 `option-key`，共享分包但各自生成配置。单图可直接传 `provideEChartsBundle(loadCharts, charts => charts.createVisitorOption(bars.value))` 并省略 `option-key`。若配置由页面自己提供，只需 `provideEChartsLoader()` 加载引擎。

开启 `weapp.chunks.dynamicImports: 'native'`，使用静态相对路径指向已声明的**普通分包**。示例 `pages/echarts/lazy.ts` 导出 `canvasEngine` 和 `createVisitorOption()`，在配置工厂内调用 `defineEChartsOptions()`，让插件将环形图、柱状图和所需组件注册在分包内。不要在主包调用这个助手，否则插件会把注册依赖引回主包。独立分包不适用这种跨包导入，仍通过页面导航进入。

两种图表代码随同一分包加载，但只有当前选中的配置会被构造。预加载后可先选图再绘制；绘制后切换键名会复用画布并清除上一个图表的坐标轴。释放再加载时使用最后一次选择。

在「异步图表」页直接点击「对比上周」，本周和上周会共用一次分包加载，各自创建实例。上周图表只在开启对比时挂载；关闭对比不会释放本周画布。单独释放本周画布后仍能切换上周图表的类型，重新加载本周时两张图使用相同类型。柱状图共用相同的数值轴范围，方便比较同一来源的占比。

轻触任一图中的来源，即可突出两图中的同一来源，并查看本周与上周相差的百分点。再次点选同一来源，或点击任一画布的空白区域，可同时取消两图的高亮。单图模式只显示该周占比，点选不会提前初始化另一张图。页面只监听 `itemclick` 和 `blankclick`，按来源名称而非数组下标匹配；后加入或重新加载的图表会读取当前选择。

`provideEChartsBundle()` 返回的 `preload` 还提供同步方法 `preload.getBundle()`。例如，点击图表后可用 `preload.getBundle()?.findVisitorChannel(event.name)` 查询分包内的数据，无需把两周数据附在每个图表元素上。该方法不触发下载、配置求值或画布创建；未加载、加载中、失败或超时时返回 `undefined`。它不是响应式状态，若需要等待加载完成请先调用 `await preload()`。

调用 `await preload()` 只加载引擎，不读取图表配置、不创建 Canvas，也不触发 `inited`。预加载失败时 Promise 会拒绝，调用方应捕获错误；再次调用 `preload()` 或组件的 `init()` 即可重试。不需要预加载时可忽略返回值。

`provideEChartsBundle(load, options, { timeout: 15000 })` 和 `provideEChartsLoader(load, { timeout: 15000 })` 可限制每次共享加载等待的毫秒数，默认或 `0` 不限时。超时以 `TimeoutError` 拒绝，后加入的图表不会延长倒计时。超时不会中止微信底层下载，但迟到的结果不会覆盖重试加载的配置。该时限不包含画布测量和绘制。

同一提供者下的预加载和图表初始化共享加载请求和成功结果。组件调用 `init()` 时，等引擎就绪才创建原生画布并读取配置，失败通过 `error` 报告。在等待引擎、布局延迟或画布查询时调用 `dispose()`，本次 `await init()` 会立即返回 `null`，不必等待宿主回调。此时可重新调用 `init()`，旧请求不会创建画布或触发错误。取消不会中止其他图表共用的下载，释放画布也不会卸载已下载的分包。

生产构建后检查主包入口是否生成 `require.async`，并检查共享依赖的归属。综合示例将 `@wevu/echarts/core` 与共用的 ECharts、ZRender 实现分到普通分包的引擎文件，避免异步柱状图为了获取注册助手而执行趋势页的缩放和指示器代码。其他项目应按自己的分包边界配置，不能让主包同步引用分包文件。

在仓库根目录运行 `pnpm --filter wevu-comprehensive-demo build`，随后运行 `pnpm --filter wevu-comprehensive-demo test:chart-size`。检查会从生产产物的应用入口、首页和两个图表示例页追踪同步依赖，检查图表分包未被同步引用或配置为页面预下载，并确认两个示例页能通过微信 `require.async` 到达普通分包入口。

检查还会执行异步入口，统计它同步加载的 JS 文件，验证依赖留在普通图表分包且总计不超过 512 KiB。这个数字不是微信分包下载大小：首次下载仍以整个分包为单位。

同一检查会验证 `pages/chart-gallery` 的独立分包声明、画布组件注册与分包内 JS 的静态引用。画廊不能引用主包或普通图表分包的脚本和组件；主包示例及趋势页通过页面导航进入画廊，不直接引入画廊代码。

## 微信图表画廊

综合示例首页的「图表画廊」对应 `pages/chart-gallery/index`，覆盖 ECharts 6.1 的 23 种内置系列。雷达、仪表盘、热力图、K 线、箱线图、桑基图、弦图、树图、地图和自定义区间条等示例见 `apps/wevu-comprehensive-demo/src/pages/chart-gallery/charts.ts`。地图使用本地虚构园区数据，不请求远程服务。

画廊使用独立分包，进入时下载画廊所用的系列模块，不影响基础图表页的按需注册。切换时只构造当前选项，在同一个 Canvas 上使用 `notMerge: true` 清除上一种图表的坐标系和系列。业务页面只需引入实际使用的配置，不要从画廊整体导入。

微信可以通过 `/pages/chart-gallery/index?chart=sankey` 直达桑基图。页面在 `onLoad` 中按示例 `id` 选图，首次创建画布时只构造所选配置；缺少或无法识别的 `chart` 回退到雷达图。分享给好友、分享到朋友圈或添加收藏时保留当前示例，不携带业务数据或追加的散点。量价联动图和小时客流图还会保留选区。直达链接不会把独立分包拆成逐图下载。

画廊共有 66 个示例。除基础系列外，还包含极坐标柱图、日历热力图、矩阵饼图、瀑布图、玫瑰图、阈值折线、气泡图、堆叠面积图、双轴图、断轴柱图、抖动散点、排名变化、时间轴、缩略导航、区间滑块、客流下钻、双图对照、万点采样、峰值标注、分页图例、百分比堆叠、正负条形图、阶梯折线、缺测折线、帕累托图、温度区间带、人口金字塔、哑铃图、子弹图、斜率图、四象限图、进度甘特图、多环进度图、嵌套饼图、发散堆叠图、误差棒图、直方图、累计分布图、洛伦兹曲线、过程控制图、移动平均图、布林带和量价联动图。

`/pages/chart-gallery/index?chart=price-volume` 在一个 Canvas 上联动上方的 K 线和下方的成交量。点击「近三日」查看周五至周日，点击「全周」恢复七天数据。也可以拖动滑块两端选取至少三天，或拖动选区平移。两个面板同步更新，切换深浅主题会保留日期范围。轻触任一面板即可查看同一天的开盘价、收盘价、最低价、最高价与成交量。红色表示收盘高于开盘，绿色表示低于开盘，灰色表示两者相同。

分享量价图时，链接保留当前日期范围，例如 `?chart=price-volume&range=5-7` 直达周五至周日。起止日都包含在内，1 表示周一，7 表示周日。全周分享省略 `range`；缺失、越界、倒序或不足三天的范围均显示全周。

`/pages/chart-gallery/index?chart=bollinger` 用模拟收盘价计算 5 日均值，上下轨分别加减两倍总体标准差。前 4 日只显示收盘价。第 13 日窗口内价格全部相同，三轨重合；次日价格变化后重新展开。

`/pages/chart-gallery/index?chart=moving-average` 将每日订单量与 3 日、7 日移动平均线叠加。均值包含当天，样本不足时不补零。轻触日期可查看当日读数，点击图例可单独隐藏或恢复各条均线。

分享或收藏移动平均图、布林带、堆叠面积图、双轴图和矩阵饼图时，`series` 按图例顺序记录显示状态，`1` 显示、`0` 隐藏。例如 `?chart=moving-average&series=101` 显示订单和 7 日均线；`?chart=bollinger&series=0111` 只显示三条轨道。矩阵饼图的六个饼共用两个图例项，`?chart=matrix-pie&series=01` 只显示老访客。全部显示时省略参数，位数不符或包含其他字符时恢复全部显示。

`/pages/chart-gallery/index?chart=control-chart` 展示 12 次模拟灌装量。以预设均值 500 毫升、标准差 2 毫升计算三倍标准差控制限。494 和 506 毫升仍在界内，只有超出范围的点才显示红色菱形。轻触可查看读数和越界方向。

`/pages/chart-gallery/index?chart=lorenz` 将十家门店按订单量从低到高排列。虚线表示订单均分时的占比，实线表示实际累计占比。轻触横轴 50% 处可看到，订单量最低的五家门店合计占全部订单的 18%。

`/pages/chart-gallery/index?chart=ecdf` 和直方图使用同一批等候记录。轻触某一分钟可查看等候时间不超过该值的人数与比例。25 分钟有两条记录，累计人数从 14 人升至 16 人；40–49 分钟没有新增记录，曲线保持水平。

`/pages/chart-gallery/index?chart=histogram` 将 25 人的等候时长按整分钟分组，每组 10 分钟。9 分钟计入第一组，10 分钟计入第二组。轻触任意一列可查看人数和占比，40–49 分钟无人等候也保留该列。

`/pages/chart-gallery/index?chart=error-bar` 对比五家门店的配送耗时。圆点表示样本均值，两端短线表示实测最短和最长时间，不是置信区间。耗时全部相同时只画圆点，轻触该列仍可查看读数。

`/pages/chart-gallery/index?chart=likert` 展示四级满意度问卷。两档不满向左堆叠，两档满意向右堆叠。轻触任一行可读到四档的实际占比，包括没有人选择的 0%。

`/pages/chart-gallery/index?chart=nested-pie` 用内层展示线上和线下订单总量，外层展示每个渠道的订单明细。内层由外层数据汇总，两层触摸提示均以全部订单为分母。

`/pages/chart-gallery/index?chart=activity-rings` 在同一画布上从外到内展示步数、锻炼和站立目标。圆环最多填满一圈，图例保留实际完成率。轻触圆环可查看实际值与目标值，例如站立 12 小时、目标 10 小时，完成率为 120%。

`/pages/chart-gallery/index?chart=gantt` 展示 14 天的版本排期。每行用深浅两段表示已完成和剩余工作，轻触可查看起止日期与完成比例。工期包含结束日，因此第 14 天上线的单日任务也占完整一天。

`/pages/chart-gallery/index?chart=quadrant` 用两条虚线标出需求的成本和收益阈值，分数达到 50 即归为高。轻触散点可查看两项评分。标线放在散点下方并设置 `silent: true`，避免遮挡交点上的「收藏」。

`/pages/chart-gallery/index?chart=slope` 用斜率图对比五个渠道两个月的访客占比。线段两端标出渠道和比例，轻触左侧或右侧可按对应月份的占比从高到低查看渠道。

`/pages/chart-gallery/index?chart=bullet` 用横条显示门店月销量，用矩形散点标出各店目标。轻触任意一行即可查看实际销量、目标和差额，零销量也能查看。

`/pages/chart-gallery/index?chart=dumbbell` 用自定义系列对比各门店两个月的满意度。空心圆代表上月，实心点代表本月，持平时两点同心。轻触整行可查看两个月的分数及变化。

`/pages/chart-gallery/index?chart=population-pyramid` 用镜像条形对比六个年龄段的人口。左侧用负值控制绘制方向，横轴刻度和触摸提示都显示实际人数。轻触任一侧即可同时查看两组数据。

`/pages/chart-gallery/index?chart=temperature-band` 用阴影表示每天的气温范围。上界以 `stackStrategy: 'all'` 把温差叠加到最低温上，即使最低温为负也能正确跨过零度。触摸时显示实际最低温和最高温，而不是温差。

`/pages/chart-gallery/index?chart=pareto` 将售后原因按工单数从高到低排序。柱形读左轴，累计占比折线读右轴。轻触第三项「退款」可看到该项有 24 单，前三项合计占全部工单的 80%。

`/pages/chart-gallery/index?chart=missing-data` 展示逐时降雨。11:00 和 12:00 没有观测数据，用 `'-'` 保留时间位置，折线在此断开。轻触缺口显示「缺测」，而 9:00 和 18:00 的实际读数显示「降雨量 0 毫米」。

`/pages/chart-gallery/index?chart=step-line` 展示模拟分时电价。`step: 'end'` 让上一时段的电价保持到切换整点，轻触整点可查看新价格。末尾的 24:00 用来画完最后一小时。

`/pages/chart-gallery/index?chart=diverging-bar` 对比每天与上周同期的客流。减少向左、增加向右，持平显示 0。轻触任意一行即可查看变化值，不必点中条形。

`/pages/chart-gallery/index?chart=annotations` 用 `markPoint` 自动标出全天峰值，用 `markArea` 标出午间时段。标注设为 `silent: true`，触摸时仍由折线图显示对应时刻的客流。插件分别识别点、线和区域标注；配置为 `null` 或 `false` 时不引入对应模块，运行时可能开启的分支仍会保留。

`/pages/chart-gallery/index?chart=linked-panels` 用一个 Canvas 绘制周五和周六两组客流。通过 `axisPointer.link` 同步两组横轴，轻触任一面板即可对照同一小时。与两张独立图表的 `group` 联动不同，两个面板会一起加载和释放。

`/pages/chart-gallery/index?chart=drilldown` 首次只绘制一周汇总。点击柱子后才生成所选日期的 24 个小时数据，复用当前画布切换到折线图。只有汇总视图订阅 `itemclick`。分享明细时附带 `day=1` 至 `day=7`（周一至周日），可直接打开当天；无效日期回退到周汇总。示例使用本地数据，按需构造明细不等于重新下载分包。

`/pages/chart-gallery/index?chart=graph-overview` 展示可拖动、双指缩放的配送网络。设置 `thumbnail: { seriesIndex: 0 }` 后，插件按需引入 `ThumbnailComponent`，普通关系图无需该模块。缩略导航和区间滑块启用 `disable-scroll`，切换到普通图表后恢复页面滚动。

插件根据坐标轴的 `breaks`、`jitter` 和系列的 `labelLayout` 按需注册 `AxisBreak`、`ScatterJitter` 和 `LabelLayout`。把这些配置放在 `baseOption`、`media` 或时间轴的 `options` 中也能识别。

内联对象展开同样支持网格、坐标轴与响应式覆盖配置，例如 `yAxis: { ...(compact && { breaks: ranges }) }`。微信画廊 `/pages/chart-gallery/index?chart=axis-break` 支持轻触断轴展开，也可以用按钮调用 `dispatchAction({ type: 'toggleAxisBreak', yAxisIndex: 0, breaks: [{ start: 150, end: 850 }] })`。监听 `@axisbreakchanged`，从 `event.breaks` 读取实际的 `isExpanded` 状态。

分享或收藏断轴柱图时，展开状态会生成 `?chart=axis-break&expanded=1`，打开后直接显示完整刻度。收起后分享省略 `expanded`，其他参数值也按默认压缩刻度显示。

ECharts 6 新项目推荐 `grid: { outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' }`，将坐标轴标签限制在网格布局范围内。兼容旧项目时，插件会为 `grid.containLabel: true` 或运行时开关注册 `LegacyGridContainLabel`，显式关闭则不引入。若整个 `grid` 来自外部变量且使用旧布局，请在插件 `modules` 中显式添加该模块。此兼容选项与微信 `canvas-type="legacy"` 无关。

声明 `matrix` 时插件注册 `MatrixComponent`。`rows.map()` 和 `Array.from()` 的内联同步回调可以直接返回配置，也可以先计算数据，再用 `return` 返回配置对象。插件合并不同分支返回的系列类型，不会把嵌套函数返回的数据项当作系列。外部回调或无法静态判断的返回值仍需显式指定图表模块。

微信画廊 `/pages/chart-gallery/index?chart=percent-stack` 在选中后按天计算访客来源占比，使用同一 `stack` 绘制百分比堆叠柱。轻触柱子查看各来源的占比，原始数量不经过页面 `setData`。

连续色阶和分段色阶可分别指定 `visualMap.type: 'continuous'` 或 `'piecewise'`。省略类型时，插件按 ECharts 的 `categories`、`pieces`、`splitNumber` 和 `calculable` 配置选择实现。混合使用或无法静态判断时注册完整的 `VisualMapComponent`。

在微信画廊的 `?chart=heatmap` 中点击色块可切换访问量区间；在 `?chart=bubble` 中拖动色阶手柄可调整客流范围。原地切换主题会保留分段选中项和连续筛选范围，不重复发送 `datarangeselected`。连续色阶恢复全选后，范围会随新的 `min` 和 `max` 更新。

分享或收藏热力图时，`bands` 的三位依次对应低于 30、30–69、70 及以上，`1` 表示选中，`0` 表示取消。例如 `?chart=heatmap&bands=101` 只突出低、高两档。`000` 保留全部取消的状态；全选时链接省略 `bands`，无效值也按全选打开。

分享或收藏气泡图时，`?chart=bubble&traffic=32-72` 会恢复客流 32 至 72 的筛选结果，包含两个端点。滑动产生的小数边界会保留，不会因取整改变入选的气泡。全选时省略 `traffic`；倒序、越界或格式错误的范围回退到全选。

## 使用

```vue
<script setup lang="ts">
import { canvasEngine, defineEChartsOptions, provideECharts } from '@wevu/echarts'
import ECharts from '@wevu/echarts/components/echarts'

provideECharts(canvasEngine)

const option = defineEChartsOptions({
  grid: { outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
  tooltip: {},
  xAxis: { type: 'category', data: ['Mon', 'Tue', 'Wed'] },
  yAxis: { type: 'value' },
  series: [{ type: 'line', data: [120, 200, 150] }],
})
</script>

<template>
  <view class="chart-frame">
    <ECharts :option="option" autoresize />
  </view>
</template>

<style>
.chart-frame {
  display: block;
  width: 100%;
  height: 480rpx;
}
</style>
```

默认在挂载且页面可见时初始化，随后跟随 `option` 更新。设置 `manual-update` 时仍会应用初始配置，之后通过组件 ref 调用 `setOption()`。

大数据图表可在挂载时设置 `<ECharts option-key="samples" shallow-update init-on-visible />`。默认深度监听，开启 `shallow-update` 后仅在配置对象引用改变时刷新，不会递归读取数据点。通过 `provideEChartsOption('samples', getter)` 提供配置时，getter 应在数据变化后返回新对象；原地修改 `series[0].data` 不会单独触发刷新。`manual-update` 优先于这两种自动更新模式。

微信画廊 `/pages/chart-gallery/index?chart=sampling` 选中后才在逻辑层生成一周 10,080 个分钟样本。`shallow-update` 减少监听开销，折线的 `sampling: 'lttb'` 减少绘制点数；滑块松手后按新窗口重新采样。采样不会减少原始数据的存储量。

动态增删曲线时，给 `series` 数组中的每一项设置稳定、唯一的 `id`。组件按 `id` 保留匹配项，移除不再出现的系列，`series: []` 清空全部系列。未提供 `series` 或数组中存在无 `id` 的项时，沿用 ECharts 默认合并规则。显式传入 `update-options` 或手动调用 `setOption()` 时不做自动替换。插件能识别 `series` 中使用三元表达式和数组展开声明的静态图表类型。

在响应式配置里用 `series: [{ id: 'current', type: showBars.value ? 'bar' : 'line', data: values.value }]` 切换图表类型。插件会把两个分支需要的模块一起打进当前分包，不会在切换时再下载代码。若某个分支的类型由接口决定，需在 `wevuECharts({ modules: [...] })` 中列出可能的图表模块，仅配置 `TooltipComponent` 等辅助组件不足以渲染图表。

微信「异步图表」示例也支持 `series: [{ data, ...(bars ? { type: 'bar' } : { type: 'pie' }) }]`。插件按对象展开顺序分析内联的 `series` 和 `type`：后面的分支都覆盖旧类型时，旧系列不会打包；`...(enabled && { type: 'bar' })` 仍保留未启用时的原类型。外部对象中的动态类型需显式声明模块。

设置 `lazy-init` 后，组件只保留容器，直到调用 `await chart.value?.init()` 才创建原生 Canvas 和图表。成功返回实例，隐藏或失败时返回 `null`，失败通过 `error` 事件报告。隐藏期间的请求会在显示后继续，可监听 `inited`。调用 `dispose()` 可销毁实例并移除画布；再次 `init()` 时应用当前 `option`，不会恢复仅通过 `setOption()` 写入的数据。

长页面可使用 `<ECharts :option="option" init-on-visible />`。组件首次进入可视区时创建 Canvas 并应用最新配置，随后停止观察，滚出再返回不会重建。宿主没有可用的可视区观察器时回退到挂载初始化。可提前调用 `init()`；同时设置 `lazy-init` 时以手动初始化为准。`dispose()` 后需要主动调用 `init()` 才会重建。

微信长页面可用 `<ECharts option-key="weekly" dispose-on-exit :viewport-margin="{ top: 96, bottom: 96 }" />`。在挂载时按逻辑像素（不是 rpx）扩展观察区域：图表距屏幕还有 96px 时开始创建画布，滚出这段缓冲区才释放。在屏幕边缘来回滚动时仍复用实例。只需预加载、不想回收时改用 `init-on-visible`。默认边距为零；单独设置边距不会启用观察，也不会预下载微信分包。

若只想提前下载引擎，可使用 `provideEChartsBundle()` 和 `<ECharts dispose-on-exit :dispose-delay="800" :preload-margin="{ bottom: 160 }" />`。图表距屏幕下沿 160 个逻辑像素时只请求引擎，不生成配置或创建画布；进入视口才绘制。`preload-margin` 和 `viewport-margin` 都相对屏幕计算，不相加。

`dispose-delay` 只对 `dispose-on-exit` 生效，默认离屏立即释放。上例在离开绘制区域后保留已绘制的画布 800 毫秒，期间滚回会复用原实例和交互状态。超过时限才释放，再次进入时只重建画布，不重复加载引擎。尚未完成的初始化、显式 `dispose()`、组件卸载和 `dispose-on-hide` 不等待这段时间。

预加载只尝试一次，失败后首次绘制会重新请求，正式加载失败才触发 `error`。仅异步引擎配合 `init-on-visible` 或 `dispose-on-exit` 时启用；手动 `lazy-init` 不会自动预加载。

长列表开启 `dispose-on-exit` 后，多个列表项在引擎就绪后分批创建画布。默认间隔 16 毫秒，根据同宿主近期创建和绘制耗时调节，最长 64 毫秒。滚出观察区域的待创建项立即退队，不占画布预算。此机制只虚拟化画布，不移除列表行本身。

微信「分包场景」页还启用了 `keep-canvas-node`。使用 `wx.pageScrollTo({ duration: 0 })` 瞬跳时，微信开发者工具可能不显示刚插入的 2D 画布。该模式从挂载时就保留 2D 节点，但仍按需加载引擎、读取配置和绘制。回收时销毁实例并将像素缓冲区缩至 1×1，再次进入时恢复实际尺寸。旧版画布不保留。每张图都会占用一个节点，建议只为需要瞬跳定位的图表开启；普通长列表默认移除节点。

长列表中可改用 `<ECharts option-key="share" dispose-on-exit />`。它包含首次可见加载，并在容器完全离屏时销毁实例、移除原生画布、取消尚未完成的初始化。保留有尺寸的容器以继续观察，再次进入时按最新配置重建。仅存在于实例中的缩放、选择和手动更新不会保留，需要持久化时请将状态写入页面配置或使用 `init-on-visible`。`lazy-init` 优先，显式 `dispose()` 会停止观察，调用 `init()` 后恢复。

微信小程序可在 `defineAppJson` 中设置 `lazyCodeLoading: 'requiredComponents'`，只在需要时注入页面组件。将图表页放入 `subpackages`，不要在首页的 `preloadRule` 中预下载该分包。组件注入、分包下载和 `lazy-init` 控制的是三个不同阶段。

普通图表分包通过 `wx.navigateTo` 进入，由微信按需下载。不要用只支持 workers 分包的 `wx.preDownloadSubpackage`。导航失败时重试导航，进入页面后若画布初始化失败则监听组件的 `error`，在容器可见且有尺寸后调用组件 `init()` 重试。`inited` 表示初始化完成，等待动画结束再导出图片应使用 `finished`。

微信画廊在首次可见时初始化，使用 `:canvas-query-timeout="5000"` 限制等待画布尺寸和节点的时间。默认 `0` 不限时。该时限从发起查询开始，不包含分包加载、`init-delay`、后续尺寸调整或绘制。超时后 `init()` 返回 `null` 并触发 `error`（`TimeoutError`），不会用迟到的结果创建实例。手动取消不报超时。

画廊初始化失败时可点击画布区域重试，也可切换到其他示例重新加载。重试期间再次选图只更新目标配置，不会并行创建多张画布。已初始化的图表遇到尺寸更新错误时保留画布并单独显示错误。

微信默认使用 `canvas-type="2d"`。宿主没有返回节点、节点缺少 `getContext`、获取 2D 上下文返回空值或抛错时，若有 `createCanvasContext`，组件会切换到带 `canvas-id` 的旧版画布。也可显式设置 `canvas-type="legacy"`。旧版按逻辑像素绘制，不需要再手动乘以屏幕像素比。配置错误和容器尺寸为零不会触发降级。

在 `inited` 后通过组件 ref 调用 `getCanvasType()` 可查看实际绘制模式（`'2d'` 或 `'legacy'`），未初始化或释放后返回 `null`。画布类型在初始化时读取；需要切换时先调用 `dispose()`，更新属性后再调用 `init()`。自动降级不会修改请求的类型，下次初始化会重新尝试 2D。

微信长列表中可设置 `<ECharts option-key="weekly" :max-pixel-ratio="2" dispose-on-exit />`。2D 画布默认跟随设备，指定 `initOptions.devicePixelRatio` 时优先使用指定值，再按 `max-pixel-ratio` 限制上限。上限不会提高低分屏的分辨率，也不改变布局和触摸坐标。在 3 倍屏上限制为 2 倍，画布像素数降至原来的 4/9，代价是细线和导出图片的清晰度可能降低。更改上限会重建已加载的实例；旧版画布始终按 1 倍绘制。

### 故障恢复和资源降级

两个选项都默认关闭。`<ECharts auto-recover adaptive :canvas-query-timeout="5000" />` 开启后：

- 引擎加载、节点查询或初始化画布失败时，等待 250 毫秒再试一次。动画帧、原生画布错误或 `contextlost` 触发时，先释放失效实例和节点，尝试恢复数据和交互。`recovering` 可记录本次错误，成功后重新触发 `inited`。同一组件 10 秒内最多自动重试一次，取消、超预算和无效配置不循环重试。最终失败触发 `error`；修正原因后可调用 `init()`。隐藏、卸载或主动销毁会取消正在等待的重试。
- `adaptive` 同时观察 ZRender 绘制耗时和连续帧节奏。连续 8 次绘制超过约 16.7 ms 时降一级。不限帧时，连续 24 个间隔内平均低于 49.2 FPS、至少 3 次明显超时且至少 6 次准时，也会进入 1 级，但仅凭间隔波动不会进入 2 级。间隔达到 250 ms 时重新采样，避免把静止或均匀低频更新当成卡顿。变级后冷却 30 帧，持续 120 帧绘制不超过约 8.3 ms 且节奏稳定后恢复一级。0 级不限帧，1 级约 30 FPS，2 级约 20 FPS 且 2D 像素比不超过 1.5。同步绘制和触摸事件不节流。监听 `qualitychange` 或调用 `getQualityLevel()` 读取等级。
- 实时自绘层可返回 `setReducedDetail(reduced: boolean)`。提供此方法后，1 级改为降低绘制细节，不限制动画帧率；2 级仍限制帧率和像素比。AED 示例将波形从每 2 个逻辑像素一组改为每 3 个像素一组，每组保留极值，不改变原始采样和计数。
- 收到微信内存告警时先释放开启 `adaptive` 的隐藏画布，再将可见图表锁定到 2 级。内存恢复后由业务调用 `resetQuality()` 解锁，仍受像素预算约束。隐藏实例再次显示时分批启动，避免同时申请画布。

### 超大画布和多图预算

单图默认最多 4,194,304 个物理像素、最长边 4096 像素。用 `:max-canvas-pixels="2000000"` 和 `:max-canvas-side="3072"` 调整，分别设为 `0` 可关闭对应限制。Canvas 2D 会在设备像素比和 `max-pixel-ratio` 的基础上继续降低分辨率，必要时低于 1 倍，逻辑尺寸和触摸坐标不变。旧版画布不能降采样，超限时触发 `error`。

在页面或父组件的 setup 中设置共享额度，限制其后代图表，其他页面不受影响：

```ts
import { provideEChartsCanvasBudget } from '@wevu/echarts/injection'

const usage = provideEChartsCanvasBudget({ maxPixels: 2400000, maxInstances: 4 })
```

`usage.usedPixels` 和 `usage.activeCount` 可按需读取，不是响应式状态。设置 `maxInstances` 后，剩余像素按可用名额均分，小图未使用的额度可供后续图表使用。只设置 `maxPixels` 则按初始化顺序分配，不为后续图表预留。实例数已满或无法分配有效宽高时，初始化返回 `null` 并触发 `error`；释放其他图表后可调用 `init()` 重试。隐藏但保留实例、等待延迟回收的画布仍占用额度。长列表建议搭配 `dispose-on-exit`，切页可搭配 `dispose-on-hide`。

尺寸放大或增加图层超限时组件会在原节点重建实例并重新触发 `inited`，不要缓存旧实例。尺寸缩小时归还像素额度，不自动升高像素比。预算包括主画布和根据基础配置、媒体规则及时间轴帧估算的 `zlevel`、渐进绘制层、飞线拖尾缓冲。增量更新保留历史图层预留；切换完整配置时用 `notMerge: true` 释放不需要的层。自绘新增的层、数据、原生节点和导出临时图片不在估算内。按每像素 4 字节估算，240 万像素约为 9.2 MiB，并非进程内存上限。

地图飞线请给 `lines` 设置独立 `zlevel`，避免拖尾影响底图；不需要残影时设置 `effect.trailLength: 0`。画廊的「路径图」可拖动、双指缩放。若某个实例的动画帧绘制抛错，组件会停止并释放出错的实例，触发 `error`，修正配置后可调用 `init()` 重试，不会停止同页其他图表。

微信 Canvas 2D 支持 ECharts 的 `image://` 图片标记。可在图表分包中用 `import marker from './marker.png?inline'` 引入小图，再设置 `symbol: 'image://' + marker`。图片数据随分包下载，绘制到该系列时才创建图片对象；不需要在首页预加载图片。

网络图片加载失败或 30 秒未完成时，本次请求结束；再次创建同地址图片时可重新加载。销毁图表只解除自身等待中的图片订阅，不中断其他实例共享的加载，也不清空引擎中已成功加载的图片缓存。

### 动态主题

通过组件切换主题、调整像素预算或因尺寸变化重建渲染器时，会恢复地图、Geo、Tree 和 Graph 的缩放中心及倍率，并保留树节点的展开状态。需要重排时，请为 `series`、`dataZoom`、`legend` 和 `visualMap` 分别设置稳定的 `id`，未指定时按下标匹配。删除后重新创建的系列不会继承旧系列的追加记录。完整替换数据、主动 `dispose()` 或配置离屏销毁后重新挂载，不属于保留交互的重建。


页面 setup 中调用 `provideEChartsTheme(() => dark.value ? 'dark' : 'default')` 可为多张图切换主题，单张图的 `theme` 属性优先。切换主题不重建 Canvas；尚未加载的图表在首次初始化时读取最新主题，隐藏的图表恢复显示时再更新。已导出的静态图片不会自动换肤，需要重新生成。

微信画廊 `/pages/chart-gallery/index?chart=timeline` 可在指定月份切换深浅主题。换肤会保留时间轴当前帧以及播放或暂停状态，无需页面额外订阅时间轴事件。这只适用于原实例换肤；释放画布后重建仍按传入的配置初始化。

分享给好友、分享到朋友圈或收藏时，时间轴会记录当前月份。例如 `?chart=timeline&month=3` 打开三月销量，默认暂停，不会自动跳到下一月。一月的链接省略 `month`；缺失或不在 1–4 范围内的月份回到一月。

在「断轴柱图」中展开或收起断轴后切换主题，组件按坐标轴和区间起止值恢复展开状态，不重复触发 `axisbreakchanged`。多轴图建议为每个轴设置稳定的 `id`。

### 数据加载遮罩

`<ECharts :loading="pending" :loading-options="{ text: '加载中' }" />` 控制已初始化图表的遮罩。也可以用组件 ref 调用 `showLoading({ text: '加载中' })`、`showLoading('default', options)` 和 `hideLoading()`。声明式属性变化会覆盖手动设置。

遮罩不会触发分包下载或提前创建懒加载画布。图表隐藏时暂停遮罩，重新显示后按最新状态恢复；`dispose()` 会清除手动状态。导出快照前先关闭遮罩并等待 `finished`。

### 微信页面中的尺寸变化

页面隐藏或设置 `:visible="false"` 时，保留实例的图表会停止预约动画帧。隐藏期间的唤醒请求合并到恢复显示时，动画不补跑后台时间。自定义定时器和业务请求仍由页面自行暂停。在 `swiper`、Tab 或弹窗中，把 `visible` 绑定到当前页或弹窗的显示状态；在 `scroll-view` 或嵌套组件中可增加 `pause-on-exit`，完全离开可视区后暂停绘制和手势，保留数据与预算。需要释放内存则使用 `dispose-on-exit`。

在轮播 `animationfinish`、滚动结束或弹窗定位完成时调用 `await chart.value?.refreshLayout()`，再读取位置或导出联动图。未启用 `autoresize` 时只更新坐标，不覆盖手动指定的画布尺寸。连续调用 `refreshLayout()` 和 `resize()` 时，旧的异步查询结果不再覆盖较新的请求；自动轮询会让正在进行的显式请求先完成。多个联动图表需分别更新。

若 `scroll-view` 只占屏幕的一部分，完全滚出容器的画布仍可能在屏幕范围内。开启 `pause-on-exit` 后，在每次滚动结束时调用 `await chart.value?.refreshLayout(rect)`，传入容器 `boundingClientRect()` 返回的 `left`、`top`、`width`、`height`。重新进入时也要调用；传 `null` 可清除容器裁剪限制。


`autoresize` 响应窗口变化和图表重新显示。折叠面板可同时使用 `v-show` 隐藏容器并将图表的 `visible` 设为 `false`。隐藏期间的声明式更新和尺寸请求会在恢复显示后应用，不会触发懒加载图表初始化。

默认隐藏时保留实例。设置 `dispose-on-hide` 后，页面隐藏或 `visible` 变为 `false` 时取消初始化并释放画布。与内存告警回收一样，重新显示时恢复缩放、图例选择和通过组件 `appendData` 追加的数据，再触发 `inited`。隐藏或重建期间若更新响应式配置，以新配置为准，不回填旧数据。显式 `dispose()` 清除快照。

自绘图层可在 `provideZRender((zr, chart, saved) => …)` 返回对象中实现 `snapshot()`，自动重建时由第三个参数 `saved` 取回。首次创建时为 `undefined`。只保存有界业务数据，例如最近四秒采样，不要保存图元、画布或实例。

自绘快照抛错时通过 `error` 报告，图表状态仍单独保存。自动重建或换肤可恢复 Brush 选区、关系图视图坐标系中的拖动位置和系列选择（包括 `custom`）。给系列和节点设置稳定的 `id`；力导向图从原位置继续计算，不会冻结布局。自定义 `renderItem` 闭包中的业务变量仍由调用方管理。

异步 `toBase64()` 和 `toTempFilePath()` 等待当前图表已发起的图片请求结束，超时或实例被替换时拒绝导出。同步 `getDataURL()` 仍截取当前帧。

默认最多等待 30 秒，普通图片加载失败时仍导出已绘制内容。需要完整图片时用 `await chart.value.toBase64({ strictImages: true, imageTimeout: 3000 })`，或给 `toTempFilePath` 传同样的参数。严格模式拒绝等待期间发生的加载错误，无法检测调用前已经结束的请求。

`dispose-on-hide` 不会唤醒尚未请求的 `lazy-init` 或 `init-on-visible` 图表。与 `dispose-on-exit` 同用时，完全离开观察区域后要等重新进入才会加载。显式 `dispose()` 会取消自动恢复，需调用 `init()` 重新加载。

首次查询不到容器或宽高为零时，组件等待布局完成再初始化，不会用零尺寸创建实例。查询间隔从 40 毫秒逐步增加到 500 毫秒。`canvas-query-timeout` 限制整个查询和等待过程，默认不设时限。容器可能长期折叠时，请绑定 `visible` 或设置超时。隐藏时停止等待，重新显示后按原请求初始化；显式销毁会取消请求。

启用 `autoresize` 后，Web 使用 `ResizeObserver`，微信小程序默认每 300 毫秒串行检查父容器布局，宽高不变不重绘。页面隐藏、`visible` 为假或实例释放时停止检查。用 `:autoresize="{ pollInterval: 600 }"` 降低检查频率，正值最小为 100 毫秒；设为 `0` 关闭轮询，仍响应窗口变化和重新显示。

需要立即更新时可在 `await nextTick()` 后调用 `chart.value?.resize({ height: 'auto', silent: true })`。未传入或设为 `'auto'` 的维度从容器测量，数字按逻辑像素处理。`resize()` 不会修改容器样式。

使用 ECharts `media` 可以按画布尺寸调整展示。微信示例在放大趋势图后显示数值标签，并用没有 `query` 的默认分支在缩小时关闭标签。插件会合并 `baseOption.series`、`media[].option.series` 和时间轴 `options[].series` 所需的模块，切换布局时不用额外下载代码。只修改数据或样式的分支可省略 `type`，沿用基础系列。

微信页面需要横竖屏切换时，配置 `pageOrientation: 'auto'` 并开启 `autoresize`。窗口改变时会结束旧触摸并重新测量。仅提供 `tap` 的小程序宿主可通过画布点击位置触发读数；已有触摸序列时不重复派发。多端宿主若没有可用的 2D 上下文但提供旧 API，会降级到旧版画布；2D 原生导出和多层特效仍需要宿主支持。

Skyline 页面请显式设置画布父容器的宽高。如果微信报告不支持 `canvas.type.2d` 但支持离屏画布，组件改用离屏 2D 绘制，原生 `image` 显示并接收触摸。可用 `canvas-type="preview"` 主动选择此路径，缺少离屏能力时回到普通 2D。`getCanvasType()` 仍为 `2d`。预览根据编码耗时与传输大小在 100–500 毫秒间调节，持续高负载时单层像素上限从 15 万逐级降至 11.25 万、7.5 万；持续轻载后逐级恢复。相同图片不重复发送，隐藏期间不编码。高帧率动画建议使用原生 2D 可用的 WebView 页面。

### 微信输入与整体旋转

- 独占拖动的地图等可在挂载时设置 `catch-touch-move`，通过微信 `catchtouchmove` 阻止冒泡。默认保留事件传播；`horizontal-lock` 优先保留纵向滚动，不会同时启用拦截。不要给普通列表里的每张图都开启拦截。
- 桌面微信或企业微信可设置 `support-hover`。宿主提供对应事件时支持鼠标点击、移动、拖动和滚轮；同时发出触摸与点击的宿主按一次操作处理。兼容层优先使用原生渐变、字体和圆角。没有渐变接口时以起始色绘制；不支持 `evenodd` 的旧上下文回退到默认填充规则。
- `<ECharts :rotate="90" />` 将整张画布顺时针旋转，支持负角度和非直角，居中等比适配。旋转需要宿主支持 `setTransform`，非直角可能留白。更改角度时重建画布，重新触发 `inited`。这不是地图单独旋转手势。
- 图表尺寸、`convertToPixel` 和 ZRender 事件使用旋转前的逻辑坐标；自定义浮层用 `toCanvasPoint(x, y)` 转为容器局部坐标，外部触摸用 `toChartPoint(x, y)` 逆变换。两者都不乘 DPR。组件导出按可见方向输出，裁剪参数以旋转后的图片为准。
- 画廊入口：`pages/chart-gallery/index?chart=bar&rotate=90`，可选 `canvas=preview` 或 `catchMove=1`。

竖向滚动容器内用 `<ECharts horizontal-lock long-press-inspect />`，不要同时打开 `disable-scroll`。单指轻点仍可选中数据点，纵向拖动不触发图内平移，横向拖动交给图表；长按可查看读数。树图、关系图和地图需要任意方向平移时，请用 `roam: true` 和 `disable-scroll`，并通过 `scaleLimit` 限制缩放范围。

### 按需转发事件

`<ECharts :forward-events="['itemclick', 'blankclick']" @itemclick="selectItem" @blankclick="clearSelection" />` 可区分数据点与空白点击。`blankclick` 只返回相对画布左上角的 `{ x, y }`（逻辑像素）。图例、静默图元等被 ZRender 命中的区域不算空白。该事件需显式订阅，不改变默认 `zr:click` 的行为。

只需要定位数据点时，用 `<ECharts :forward-events="['itemclick']" @itemclick="openDay" />`。`EChartsItemClickEvent` 只包含 `seriesIndex`、`dataIndex`、`name` 和可选的 `seriesType`、`dataType`，不传原始数据、样式或渲染对象。`dataIndex` 是缩放前的源数据索引。该派生事件需显式加入列表，默认 `all` 不会重复发送。需要业务数据或非系列点击时请使用原始 `click`。

默认转发全部图表事件。微信页面可用 `:forward-events="['click', 'datazoom', 'showtip']"` 只转发需要的事件，减少 `rendered`、`mousemove` 等高频通知。列表包含 ECharts 事件、`zr:` 和 `native:` 前缀事件，修改列表不重建画布。

纯展示图可设置 `:forward-events="[]"`，仍会收到 `inited` 和 `error`。图例点击、缩放联动和旧版画布提交绘制不依赖事件转发。如果页面需要在动画完成后导出快照，请将 `finished` 加入列表。

微信画布会合并同一帧中的移动事件，松手前将最后一个待处理位置交给图表；触摸取消或画布回收时丢弃待处理的移动。拖动途中任一方向偏离起点达到 10 个逻辑像素，即使返回起点松手，也不会合成图表 `click`。这不改变微信原生 `tap` 的判定。

### 微信原生提示框

同时使用轴提示和 `dataZoom.type: 'inside'` 时，可设置 `<ECharts long-press-inspect disable-scroll />`。单指按住 300 毫秒再滑动只移动读数；在 300 毫秒内移动达到 10 个逻辑像素则从起点平移，拖动中途停顿不会改成查看模式。轻点仍可点击图例和数据点，双指仍用于缩放。此模式会延迟派发 `mousedown`，默认关闭，不建议用于需要立即响应按下的自定义拖拽或滑块。

最后一根手指松开后默认保留读数 1500 毫秒，再通过 ZRender 的 `globalout` 通知图表收起提示框和轴指示器。再次触摸会取消上一次倒计时。设置 `:touch-leave-delay="0"` 可在点击派发后立即离开，设置 `:touch-leave-delay="-1"` 可保留原来的松手行为。滑出画布、取消触摸或隐藏页面时立即离开。提示框的 `hideDelay`、`alwaysShowContent` 和手动触发配置仍由 ECharts 处理。

微信没有浏览器 DOM，轴提示可配置 `tooltip: { trigger: 'axis', renderMode: 'richText', confine: true }`，让提示留在画布内。需要同步显示到页面的 `<view>` 时，监听 `@showtip` 和 `@hidetip`。`showtip` 只传递可用的数值字段：`seriesIndex`、`dataIndex`、`dataIndexInside`、`x` 和 `y`，不传递内部坐标系或回调。缩放后请用 `dataIndex` 读取原始数据，不能把当前窗口内的 `dataIndexInside` 当作源数据索引。仅按坐标触发的提示可能没有数据索引。

### 轮播、十字准星与框选缩放

综合小程序「每周访问趋势」中，点击「自动轮播」按当前可见日期循环显示读数，手动读数或缩放时停止。启用「框选缩放」后，在绘图区左右任意方向拖动，松手放大选中的日期范围。双击绘图区只恢复全范围，保留图例选择。

从 `@wevu/echarts` 引入 `createEChartsInspector`，从 `@wevu/echarts/core` 引入 `graphic`。在 `inited` 后创建 `createEChartsInspector(chart.value.chart, graphic.Rect, { interval: 2000 })`。多网格图可以传 `gridIndex`、`xAxisIndex` 和 `dataZoomIndex`，仅操作对应横轴。缩放器指向其他轴或共用多轴时拒绝框选和复位，以免串改其他网格。使用 `tooltip.trigger: 'axis'`、`tooltip.axisPointer.type: 'cross'` 和 `long-press-inspect` 实现长按十字读数。使用原生浮层时可关闭 `tooltip.showContent`。

调用 `play()`、`stop()` 控制轮播，`reset()` 复位。框选模式下用覆盖画布的透明 `view` 接收 `touchstart`、`touchmove`、`touchend`，分别把事件传给 `begin`、`move`、`end`，用 `cancel()` 放弃选区。短拖或多指不会提交。组件隐藏时暂停轮播并取消选区，显示后只恢复未主动停止的轮播。组件释放实例时自动注销控制器；业务也可以主动调用 `dispose()` 提前解绑。

### 微信原生滚动提示

需要自定义排版时，配置 `tooltip: { trigger: 'axis', showContent: false }`，保留轴指示器并关闭内置浮层。把图表和原生 `<view>` 放在同一个相对定位的容器内。在 `@showtip` 中用 `layoutEChartsTooltip(chart.value, event, 170, 174)` 获取 `left`、`top`、`width`、`height`，按 `px` 设置绝对定位，不要再乘 DPR。画布尚无尺寸时返回 `undefined`。

标题和关闭按钮放在固定区域，其余内容用限定高度的 `<scroll-view scroll-y>`。设置 `:touch-leave-delay="-1"` 让手指离开画布后仍可滚动。主动关闭时，对仍存活的 ECharts 实例调用 `dispatchMouseEvent(instance, 'mouseout', {})`，同时结束悬停和轴指示；仅派发 `hideTip` 可能留下指示线。`@hidetip` 只清理原生浮层，不重复派发离开事件。缩放、切页或容器尺寸变化时也应关闭旧提示。完整示例见综合小程序的每周访问趋势。

`createEChartsTooltip(graphic.Rect, 10)` 返回可复用的提示控制器。`graphic` 从 `@wevu/echarts/core` 按需导入。调用 `controller.show(chart.value.chart, event, 170, 174)` 会按触点定位并在画布中留出透明区域，返回浮层矩形。响应 `hidetip` 时用 `hide()`，主动关闭用 `close()`，卸载用 `dispose()`。普通弹窗用 `createEChartsOverlay(graphic.Rect, radius)`，以 `show(instance, popupRect, canvasRect)` 传入同一视口测得的矩形，滚动后重新测量。遮挡解决方案需要 Canvas 2D 支持 `destination-out`，不改变系统原生控件的层级。

### 大数据窗口与命中

微信画廊的热力图和散点图可切换到 3 万点模式，每次只绘制 600 点。`createHeatmapIndex(rows)` 和 `createScatterIndex(rows)` 从 `@wevu/echarts` 导入，数据行前两列为数值坐标。索引只建一次，坐标或顺序改变后重建，不要把索引和全量数组绑定到小程序模板。

```ts
const index = createScatterIndex(rows)
const bounds = { xMin: 0, xMax: 30, yMin: 0, yMax: 20 }
const { data, sourceIndices } = index.window(bounds)
```

把 `data` 交给系列；`itemclick` 的 `dataIndex` 用 `sourceIndices[dataIndex]` 还原。点击点间空隙时，用 `convertFromPixel` 还原数据坐标，再以 `index.nearest(x, y, 9, { bounds, xScale, yScale })` 查找 9 个逻辑像素内最近的源下标，两个比例分别为每个数据单位的像素数。热力图使用 `index.hit(x, y, bounds)`，局部类目编号需先加回窗口起点。未命中均返回 `-1`。窗口包含边界，分窗时注意避免重复包含分界点。

### 按需性能诊断

`@wevu/echarts/diagnostics` 是独立入口。未开启时没有帧监听或采样定时器。综合小程序可用 `pages/echarts/aed?hz=1000&diagnostics=1` 查看高频模拟，或用 `pages/echarts/index?diagnostics=1` 查看主图和共享预算，加载、卸载其他图表时观察实例数变化。

```ts
import { createEChartsDiagnostics } from '@wevu/echarts/diagnostics'

const meter = createEChartsDiagnostics(chart, {
  interval: 1000,
  renderBudgetMs: 1000 / 60,
  onReport(report) {
    console.log(report.fps, report.frameP95Ms, report.slowRenders)
  },
})
```

传入 `inited` 后取得的 ECharts 实例，不是组件 ref。可选 `budget` 参数接收 `provideEChartsCanvasBudget()` 的返回值。页面隐藏时 `meter.pause()`，显示时 `meter.resume()` 从新窗口开始；重建时重新绑定，卸载时 `meter.dispose()`。报告间隔不得低于 250 毫秒。

- `fps` 是窗口内 ZRender 完成绘制的次数除以实际秒数，不代表屏幕刷新率或传感器采样率。静态画面为 0 属正常。`frameP95Ms` 取最近 256 个有效间隔的第 95 百分位，`maxFrameGapMs` 取窗口最大间隔，没有有效间隔均为 `null`。跨窗口间隔归入后一帧所在窗口；默认达到 50 ms 计入 `longFrames`，达到 1000 ms 视为空闲，可用 `longFrameMs` 和 `idleGapMs` 调整。
- `averageRenderMs`、`maxRenderMs`、`slowRenders` 使用引擎 `rendered.elapsedTime`，不包含业务计算、跨线程传输或屏幕合成。慢绘制只计超过 `renderBudgetMs` 的次数，不把静止算成卡顿。
- `width`、`height` 为主缓冲物理尺寸。`buffers`、`pixels`、`estimatedBytes` 统计主画布、内置离屏图层及拖尾缓冲，按 RGBA 每像素 4 字节估算，不代表进程内存。`budget` 是共享作用域的存活实例数与预留像素快照，不应再叠加主图占用。

在诊断入口调用 `createEChartsDiagnosticsHistory(60)`，将 `history.onReport` 传给采样器，错误时调用 `history.recordError(error)`。`history.snapshot()` 提供近期趋势，`history.exportJSON()` 导出脱敏报告。报告和错误各保留最近 60 条，容量可设为 1–600。报告不包含图表数据、错误原文或绝对时间。示例面板点击「复制报告」才写入剪贴板。

### 高频时间序列与 AED 模拟训练

`createEChartsStream` 从 `@wevu/echarts/platform` 导入。适用于连续读数、传感器曲线等需要滚动时间窗的场景。`push(time, value)` 接收严格递增的毫秒时间和有限数值；重复、乱序或无效输入返回 `false`。超过时间窗或容量时先淘汰最旧的数据，不向页面 `setData` 传递历史数组。

```ts
const stream = createEChartsStream(zr, {
  capacity: 4001,
  windowMs: 4000,
  onFrame(window) {
    const points: number[][] = []
    window.forEach((time, value) => points.push([time, value]), 180)
    chart.setOption({ series: [{ id: 'signal', data: points }] })
  },
})
```

在 `provideZRender` 回调中创建流，收到采样时调用 `stream.push(time, value)`，销毁时调用 `stream.dispose()`。同一帧只通知一次，回调收到的是可复用的当前窗口而非历史快照。`forEach` 不传列数时按时间遍历原始样本；指定绘图区逻辑像素列数后，密集区保留各列最小值和最大值以及全局首尾。`flush()` 立即处理待提交数据，`clear()` 取消待提交帧并允许时间从头开始。

综合小程序 `pages/echarts/aed` 默认以 250 Hz 生成模拟信号。用 `pages/echarts/aed?hz=1000` 打开 1,000 Hz 压测模式，点击「开始模拟」。两种模式都按批写入最近 4 秒的窗口，胸廓、深度和曲线共用同一帧。手动练习使用同一个绘制入口。该页面不连接医疗设备，模拟采样频率不是屏幕帧率，也不代表设备采集能力。

### 分批加载散点数据

暂存队列还设有 100,000 个元素的总上限，嵌套数组项、对象字段和 TypedArray 元素一起计数。目标系列只能在恢复后验证；无法应用的批次通过 `error` 报告，不阻止后续有效数据写入。

通过组件 ref 调用 `appendData` 追加的普通数组、带 `dimensions` 的 TypedArray 和紧凑线路数据，在换肤或像素预算触发的重建中保留。带稳定 ID 的系列使用自动合并时，重新传入相同的基础数据不会截断追加点。要主动重置，请明确调用 `setOption` 或指定 `updateOptions`。组件不缓存每一批数组；请不要绕过组件直接向底层引擎追加。


微信画廊的「散点图」首次绘制 64 个点，之后只把新增的点交给图表实例，不把累计数组传入 `setData`。在 `inited` 之后调用 `chart.value.appendData({ seriesIndex: 0, data: nextPoints })`。尚未初始化、显式销毁或长列表完全离屏回收后调用仍会抛错。

自动故障恢复、`dispose-on-hide` 或内存告警回收期间，组件复制待追加的数据。每轮最多提交 4 片，每片初始最多 512 行，按耗时缩小到最低 32 行。达到 6 毫秒后让出执行权；这不是硬时限，单条线路和一次引擎调用不能拆分。TypedArray 按完整行、紧凑线路按整条切分。时间有序性和线路格式按原批次验证，坏批次通过 `error` 报告，不与相邻批次拼接。

前台大批次也会分帧消费。默认 `append-ownership="copy"` 会在调用返回前复制输入，可立即复用蓝牙、WebSocket 的数组或二进制缓冲区。显式设置 `append-ownership="borrow"` 可省去输入快照，只适用于不再修改的数据。切片和合并仍可能分配内存，队列归零后引擎仍可能引用原始数据；需要复用缓冲区时不要选此模式。

恢复开始时已暂存的批次会在 `inited` 前写入，新输入排在后面。用 `:append-buffer-limit="16"` 调整队列容量（默认 64，0 禁用暂存与切片）。溢出同步抛出 `RangeError`。样式更新保留待处理批次；显式替换系列数据或数据集时仅丢弃受影响的批次，`notMerge`、切换配置、`clear()` 和 `dispose()` 清空队列。默认检查原地修改；若 `series.data` 和 `dataset.source` 连同嵌套内容永远不可变，可在挂载时设置 `immutable-sources` 复用数据指纹，更新时必须换新引用。

`getAppendStats()` 按原始批次统计。`received` 等于全部成功 `consumed`、部分成功 `partial`、整批丢弃 `dropped` 和等待中 `pending` 之和。`getPendingAppendCount()` 则按合并后的队列项计数。

- `receivedPoints`、`consumedPoints`、`failedPoints`、`cancelledPoints` 按可识别数据行计数，紧凑线路按整条计。失败时保留已成功提交的点，当前批次未提交的剩余点计为失败；暂停丢弃、被新批次替代或清空的剩余点计为取消。滑动窗口淘汰不是丢弃。无法识别的残行只计失败批次。
- `currentWaitMs` 是队首当前等待时间，`maxWaitMs` 是已结束批次的最长等待时间。`pendingBytes` 估算剩余数据载荷，不是 JS 堆或 GPU 使用量。
- 向 `createEChartsDiagnostics` 传入 `getAppendStats: () => component.getAppendStats()`，在 `report.append` 查看批次和点数吞吐、失败及取消增量和队列快照。微信示例：`pages/chart-gallery/index?chart=scatter&diagnostics=1`。

### 滑动窗口和后台输入

```vue
<ECharts :append-window="{ maxPoints: 2000, maxAgeMs: 30000 }" background-append="merge" />
```

- 默认不裁剪。每次 `appendData` 按目标系列取最近 2000 条与最近 30 秒的交集，可只指定一项。时间取数据首维的毫秒值或 Date，必须非递减，包含起点；重复时间戳不会自动限制条数。TypedArray 需要完整行且与系列格式一致。`lines` 只支持按整条线路计数。首次配置和 `setOption` 不裁剪。
- 淘汰时按保留窗口替换系列数据。非 SSR 环境同步更新模型、合并同帧绘制，读取最终像素请等待队列归零和 `finished`。散点图示例可连续追加并保留最近 512 个点。高频自绘信号继续使用 `createEChartsStream`。
- `background-append` 控制页面或图表隐藏期间的输入：默认 `continue`，有实例则继续写入；`pause` 丢弃隐藏期间的输入；`latest` 只留每个系列最后一批；`merge` 合并相邻同系列同格式批次。暂存受批次和元素上限约束。该策略不会关闭业务侧订阅。

按 ECharts 的增量绘制要求，散点图使用直接的 `series.data`，预先指定数值轴 `min`、`max`，不要和 `dataset` 混用。追加不会自动扩展坐标范围。用 `setOption(initialOption, { notMerge: true })` 重置；离屏回收后若要恢复追加的数据，需由业务层保存。

### 数据集排序与筛选

`defineEChartsOptions` 中声明 `dataset` 会注册 `DatasetComponent`。使用 `dataset.transform` 时，插件再注册 ECharts 内置的 `TransformComponent`，支持 `sort` 和 `filter`。`source` 中的业务列名不会触发图表组件注册。如果整个数据集来自运行时变量且包含转换，请显式补充 `TransformComponent`。

微信示例的每周访问图通过 `datasetIndex` 切换周序与降序。配置放在 `provideEChartsOption` 的 getter 中并启用 `dispose-on-exit`，离屏时不再计算排序数据，重新进入时按最新数据、排序和图表类型绘制。

### 柱状图与环形图过渡

两种系列使用相同的 `id`、`encode.itemId` 和 `universalTransition: true`，在同一个实例上切换。示例用星期匹配数据项，排序后仍能对应到同一天。插件会按需注册 `UniversalTransition`；静态关闭的配置不引入该模块，运行时开关则保留它。需要过渡时不要销毁实例或设置 `notMerge: true`。

### 按需加载图例

`defineEChartsOptions()` 中的 `legend: {}` 和 `legend: { type: 'plain' }` 只注册普通图例。`type: 'scroll'` 注册滚动图例；混合或动态类型使用完整的 `LegendComponent`。为系列设置不同的 `name`，用户即可点击图例切换显示状态。通过 `@legendselectchanged` 读取事件中的 `selected`，例如 `selected['本周']`。

微信画廊 `/pages/chart-gallery/index?chart=scroll-legend` 使用 `legend.type: 'scroll'` 和 `selectedMode: 'single'`，点击翻页箭头浏览日期，点选日期查看当天客流。原地换肤会保留选中项和图例起始位置 `scrollDataIndex`，无需页面额外转发图例事件。

分享给好友、分享到朋友圈或收藏时保留选中日，不记录只翻页未选中的日期。`?chart=scroll-legend&day=6` 直接显示周六客流，并将周六移到可见位置。周一省略 `day`，无效日期回退到周一。

### 多图联动与延迟加入

在页面 `setup` 中调用一次 `const group = useEChartsGroup()`，将返回值通过 `:group="group"` 传给多张图。每次调用创建独立的 ECharts 联动组，页面作用域销毁时断开连接。已有 `echarts.connect()` 连接的项目仍可直接传入自己的组名。

微信示例 `pages/echarts/index` 将访问量和订单量放在同一时间轴上。点击「联动订单图」才挂载第二张画布，关闭联动即卸载。后加入或重建的图表从仍在组内的图表同步缩放窗口和图例选择，不需要业务层读取另一张图的配置。两图应使用相同顺序的类目和对应的缩放轴。最后一个成员离开后不再保存组状态。

### 按需加载区间缩放

在 `defineEChartsOptions()` 里配置 `dataZoom: [{ type: 'inside', xAxisIndex: 0 }]` 可启用图内缩放。微信 Canvas 支持双指缩放，也可通过组件 ref 调用 `dispatchAction({ type: 'dataZoom', start: 0, end: 100 })` 还原全区间。长页面默认保留页面滚动，需要由画布接管滚动手势时再设置 `disable-scroll`。

插件只为静态的 `inside` 或 `slider` 引入对应模块。省略 `dataZoom.type` 时按 ECharts 默认值选择滑块。混合使用两种模式或无法静态判断时，注册完整的 `DataZoomComponent`。`series.encode.tooltip` 仅指定数据维度，不会自动引入提示框；需要提示框时请另设 `tooltip`。

`dataZoom: enabled ? [{ type: 'slider' }] : []` 只引入滑块实现，空数组不引入图内缩放。`legend` 和 `visualMap` 的条件分支及数组展开也遵循这一规则。微信画廊「区间滑块」使用 `setOption()` 配合 `replaceMerge: 'dataZoom'` 切换到全周概览，移除滑块并恢复页面滚动，不重建画布或重传数据。切回时重新定位到周末。运行时隐藏组件不会卸载已下载的模块。

微信画廊的 `/pages/chart-gallery/index?chart=slider` 展示一周 168 个小时的客流，初始显示周末 48 小时。拖动选区平移，拖动手柄调整范围。`realtime: false` 让主图在松手后才更新，避免拖动过程中反复重绘主图。图表数据仍在本地，缩放不触发网络请求。

分享时 `range=1-24` 表示周一 0 时至 23 时，首尾均计入。滑块选区至少包含 12 小时，超出 1–168 或格式无效时回到默认周末。`range=1-168` 保留全宽滑块，`range=all` 则直接打开无滑块的全周概览。

### 导出图片和 Base64

Skyline 离屏预览模式的 `toTempFilePath()` 使用微信本地用户文件目录保存 PNG/JPEG，支持裁剪、缩放和 JPEG 质量。实例销毁不删除已交付的文件。无需继续使用时用 `wx.getFileSystemManager().unlink` 主动清理；长期保存请复制到其他路径。每个小程序最多 64 份此类快照，达到上限会拒绝新导出；后续运行会在导出时清理超过 24 小时的旧快照。只需要字符串时用 `toBase64()`，无需落盘。


组件 ref 的 `getDataURL({ pixelRatio: 2 })` 支持纯 ZRender 绘制。`pixelRatio` 和小程序 `toTempFilePath({ destWidth, destHeight })` 的目标尺寸同样受 `max-canvas-pixels`、`max-canvas-side` 限制，超过时等比例缩小输出，不修改源裁剪区域、屏幕画布或共享额度。

微信 Canvas 2D 可调用 `chart.value.getConnectedDataURL()`，按最近测得的位置拼接同一 `group` 内已初始化且可见的组件。全部隐藏时抛错。传入 `{ pixelRatio: 1, connectedBackgroundColor: '#fff', excludeComponents: ['legend'] }` 可指定倍率、间隙底色和要排除的组件。`connectedBackgroundColor` 和单图的 `backgroundColor` 都支持纯色、线性和径向渐变。单图和联动导出会临时补回原生提示框遮住的图表区域，取像后恢复屏幕遮罩，不包含页面文字或浮层本身。有遮罩时微信 2D 临时图片使用与 Skyline 相同的文件管理规则。合成图片遵循调用方的单图尺寸上限，不代表所有临时图层的总内存上限。直接调用底层 ECharts 实例不经过组件的合成适配。

等 `finished` 后再导出完整图表。组件 ref 的 `getDataURL({ type: 'png' })` 同步返回带 `data:image/png;base64,` 前缀的地址，要求原生 2D 节点支持 `toDataURL`。微信旧版画布请用异步接口：

```ts
const base64 = await chart.value.toBase64({ fileType: 'jpg', quality: 0.85 })
const { tempFilePath } = await chart.value.toTempFilePath({ fileType: 'png' })
```

`toBase64()` 默认导出 PNG，返回不带前缀的字符串。2D 画布直接编码当前像素；没有同步编码能力时，先导出临时文件，再用宿主文件系统按 Base64 读取。导出前不要释放画布。大图预览优先使用临时文件，避免把整段 Base64 传给小程序视图层。

### 用静态图释放画布

长列表里不需要持续交互的图表，可在 `finished` 事件后调用 `await chart.value.toTempFilePath({ fileType: 'png' })`。将返回的 `tempFilePath` 绑定到小程序 `<image>`，图片加载成功后再调用 `dispose()`，避免导出失败时丢失原图。需要恢复交互时调用 `init()`，在 `inited` 后移除图片。数据更新时应丢弃旧快照。

导出不会主动初始化懒加载图表。未初始化、导出中销毁或宿主导出失败时，Promise 会拒绝。微信 2D 画布通过节点导出，旧版画布等待绘制提交后通过 `canvasId` 导出。

### 在微信逻辑层生成配置

包含 `formatter` 函数或大数组的配置不适合通过小程序属性传递。在页面 setup 中调用 `provideECharts(canvasEngine)` 后，按名称提供 getter，模板只传名称。配合 `init-on-visible`，首次进入可视区才求值；配合 `lazy-init`，调用 `init()` 才求值。`manual-update` 只读取初始化配置，后续更新使用 `setOption()`。

```ts
import { defineEChartsOptions, provideEChartsOption } from '@wevu/echarts'
import { ref } from 'wevu'

const visits = ref([{ name: '周一', value: 120 }, { name: '周二', value: 200 }])
provideEChartsOption('share', () => defineEChartsOptions({
  series: [{
    type: 'pie',
    label: { formatter: ({ name, percent }) => `${name} ${percent}%` },
    data: visits.value,
  }],
}))
```

```vue
<ECharts option-key="share" init-on-visible />
```

`option-key` 可以动态绑定。自动更新时切换键名默认使用 `notMerge: true`，清除旧坐标轴、缩放和系列，不重新加载引擎或重建画布。同一键名的数据更新沿用原合并策略。显式设置 `update-options` 时以业务配置为准；需要跨图保留状态时可指定 `{ notMerge: false }`。

显式传入的 `option` 优先于命名配置。切换到未知名称时使用默认注入配置；若没有默认配置则清空旧图。未挂载时只记录当前选择；使用 `manual-update` 时，初始化后仍需手动调用 `setOption()`。

`defineEChartsOptions()` 只分析静态对象。接口返回的 option 可用 `wevuECharts({ modules: ['BarChart', 'GridComponent'] })` 指定模块，再调用 `defineEChartsOptions(data)`。插件只向调用该助手的文件注入注册代码；不使用助手时，在分包内手动注册：

```ts
import { registerEChartsModules } from '@wevu/echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

registerEChartsModules([LineChart, GridComponent, TooltipComponent, CanvasRenderer])
```

组件支持 `option`、`theme`、`initOptions`、`updateOptions`、`group`、`manualUpdate`、`autoresize`、`loading`、`visible`、`canvasType`、`disableScroll`、`supportHover` 和 `initDelay`。实例方法通过组件 ref 暴露，包含 `setOption`、`resize`、`dispatchAction`、`getDataURL`、`clear`、`dispose` 和 `toTempFilePath`。

需要完整 ECharts 模块时使用 `@wevu/echarts/auto`。生产小程序建议使用静态 option 分析或显式模块注册，以保持最小产物。
