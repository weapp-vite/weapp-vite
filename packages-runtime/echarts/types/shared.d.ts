import type { ECElementEvent, EChartsOption, EChartsType, ElementEvent, SetOptionOpts } from 'echarts'
import type * as echarts from 'echarts/core'

export type EChartsEngine = Pick<typeof echarts, 'init' | 'setPlatformAPI'>

/** 当前画布的原生 ZRender 实例，沿用宿主 ECharts 的版本。 */
export type ZRenderInstance = ReturnType<EChartsType['getZr']>

/** 每张画布独立的业务图层。 */
export interface ZRenderLayer {
  /** 提供后一级降级由图层减少细节替代限帧；二级仍受帧率和分辨率限制。 */
  setReducedDetail?: (reduced: boolean) => void
  /** 自动重建前保存业务数据，不要返回图元、画布或实例。 */
  snapshot?: () => unknown
  /** 画布完成尺寸调整后调用，宽高使用逻辑像素。 */
  resize?: (width: number, height: number) => void
  /** 在 ECharts 销毁前解绑业务监听、停止动画或释放外部资源。 */
  dispose?: () => void
}

/** 仅在图表初始化后调用；销毁后重新初始化会再次调用。 */
export type ZRenderSetup = (zr: ZRenderInstance, chart: EChartsType, snapshot?: unknown) => void | ZRenderLayer

export type { EChartsOption, EChartsType, SetOptionOpts }

export type EChartsAutoResize = boolean | {
  throttle?: number
  /** 小程序容器尺寸检查间隔（毫秒），默认 300，最小 100，0 只响应窗口事件。 */
  pollInterval?: number
  onResize?: () => void
}

export interface EChartsLoadingOptions {
  text?: string
  textColor?: string
  fontSize?: number | string
  fontWeight?: number | string
  fontStyle?: string
  fontFamily?: string
  maskColor?: string
  showSpinner?: boolean
  color?: string
  spinnerRadius?: number
  lineWidth?: number
  zlevel?: number
}

export interface EChartsProps {
  option?: EChartsOption
  optionKey?: string
  theme?: string | object
  initOptions?: Parameters<typeof import('echarts').init>[2]
  updateOptions?: SetOptionOpts
  group?: string
  /** 只转发指定事件；初始化和错误事件不受此选项影响。 */
  forwardEvents?: 'all' | readonly Exclude<keyof EChartsEvents, 'inited' | 'error' | 'recovering' | 'qualitychange'>[]
  manualUpdate?: boolean
  /** 画布自动重建时最多暂存的追加批次，默认 64；0 表示不暂存。 */
  appendBufferLimit?: number
  /** 默认复制输入。borrow 模式要求业务在图表仍使用数据时不再修改或复用原缓冲区。 */
  appendOwnership?: 'copy' | 'borrow'
  /** 挂载时启用；仅在 series.data 和 dataset.source 始终不可变时复用来源指纹。 */
  immutableSources?: boolean
  /** 按系列滚动保留最近的追加数据，未设置则不裁剪。 */
  appendWindow?: EChartsAppendWindow
  /** 不可见时继续写入、暂停接收、仅保留每个系列最后一批或合并相邻批次。 */
  backgroundAppend?: 'continue' | 'pause' | 'latest' | 'merge'
  /** 挂载时启用按引用更新，只监听配置对象替换，不遍历嵌套数据。 */
  shallowUpdate?: boolean
  lazyInit?: boolean
  initOnVisible?: boolean
  /** 挂载时设置观察区域相对视口的边距（px），正值向外扩展。 */
  viewportMargin?: Partial<Record<'top' | 'right' | 'bottom' | 'left', number>>
  /** 接近视口时只预加载异步引擎，按实际绘制区域创建画布。单位为逻辑像素。 */
  preloadMargin?: Partial<Record<'top' | 'right' | 'bottom' | 'left', number>>
  /** 首次进入观察区域时初始化，完全离开后释放实例和原生画布。 */
  disposeOnExit?: boolean
  /** 离开可视区时暂停动画和交互，保留图表实例与数据，回到视口时恢复。 */
  pauseOnExit?: boolean
  /** 离开观察区域后保留已绘制画布的毫秒数，仅配合 disposeOnExit 使用。 */
  disposeDelay?: number
  /** 微信长页面保留 2D 节点，释放实例时将像素缓冲区缩至 1×1。 */
  keepCanvasNode?: boolean
  /** 页面隐藏或 visible 变为 false 时释放画布，显示时恢复已请求的图表。 */
  disposeOnHide?: boolean
  autoresize?: EChartsAutoResize
  loading?: boolean
  loadingOptions?: EChartsLoadingOptions
  visible?: boolean
  /** preview 优先使用离屏画布和图片预览，缺少离屏能力时使用普通 2D。 */
  canvasType?: '2d' | 'legacy' | 'preview'
  /** 顺时针旋转角度，按容器居中适配。 */
  rotate?: number
  /** 使用微信 catchtouchmove，横向锁定模式保留纵向滚动优先。 */
  catchTouchMove?: boolean
  /** 遇到引擎加载、节点查询或绘制故障时自动重试一次，持续故障不会循环重建。 */
  autoRecover?: boolean
  /** 根据内存告警和持续绘制耗时控制动画帧率与像素比。隐藏实例可被回收。 */
  adaptive?: boolean
  /** 限制 2D 画布的像素比，不改变布局和触摸坐标。 */
  maxPixelRatio?: number
  /** 单图主画布和预估图层的物理像素总量上限，0 表示不限。 */
  maxCanvasPixels?: number
  /** 主画布任一物理边长的像素上限，0 表示不限。 */
  maxCanvasSide?: number
  disableScroll?: boolean
  /** 纵向滚动容器内仅接管横向单指拖动，保留点击、长按和双指缩放。 */
  horizontalLock?: boolean
  supportHover?: boolean
  /** 最后一根手指松开后派发离开事件的延迟（毫秒），默认 1500，0 立即，负数关闭延时离开。 */
  touchLeaveDelay?: number
  /** 单指长按 300 毫秒后滑动只查看读数，不启动图内平移。 */
  longPressInspect?: boolean
  initDelay?: number
  /** 初始化时等待画布尺寸和节点查询的毫秒数，默认 0 表示不限时。 */
  canvasQueryTimeout?: number
  customClass?: string | Record<string, boolean> | (string | Record<string, boolean>)[]
  customStyle?: string | Record<string, string | number>
}

export interface EChartsTooltipEvent {
  seriesIndex?: number
  /** 原始数据索引，缩放或筛选后仍指向源数据。 */
  dataIndex?: number
  dataIndexInside?: number
  x?: number
  y?: number
}

/** 只保留系列数据点的定位字段，避免微信组件事件携带原始数据和渲染对象。 */
export interface EChartsItemClickEvent {
  seriesIndex: number
  seriesType?: string
  dataIndex: number
  dataType?: ECElementEvent['dataType']
  name: string
}

export interface EChartsEvents {
  'click': ECElementEvent
  'itemclick': EChartsItemClickEvent
  /** 未命中任何图元时的画布局部坐标，单位为逻辑像素。 */
  'blankclick': { x: number, y: number }
  'dblclick': ECElementEvent
  'mouseover': ECElementEvent
  'mouseout': ECElementEvent
  'mousemove': ECElementEvent
  'mousedown': ECElementEvent
  'mouseup': ECElementEvent
  'globalout': ECElementEvent
  'contextmenu': ECElementEvent
  'zr:click': ElementEvent
  'zr:dblclick': ElementEvent
  'zr:mousemove': ElementEvent
  'zr:mousedown': ElementEvent
  'zr:mouseup': ElementEvent
  'zr:mousewheel': ElementEvent
  'zr:contextmenu': ElementEvent
  'highlight': unknown
  'downplay': unknown
  'selectchanged': unknown
  'legendselectchanged': unknown
  'legendselected': unknown
  'legendunselected': unknown
  'legendselectall': unknown
  'legendinverseselect': unknown
  'legendscroll': unknown
  'datazoom': unknown
  'datarangeselected': unknown
  'timelinechanged': unknown
  'timelineplaychanged': unknown
  'restore': unknown
  'dataviewchanged': unknown
  'magictypechanged': unknown
  'geoselectchanged': unknown
  'geoselected': unknown
  'geounselected': unknown
  'axisareaselected': unknown
  'axisbreakchanged': echarts.AxisBreakChangedEvent
  'graphroam': unknown
  'georoam': unknown
  'treeroam': unknown
  'brush': unknown
  'brushEnd': unknown
  'brushselected': unknown
  'globalcursortaken': unknown
  'rendered': { elapsedTime: number }
  'finished': undefined
  'inited': undefined
  'recovering': Error
  'qualitychange': 0 | 1 | 2
  'showtip': EChartsTooltipEvent
  'hidetip': undefined
  'error': Error
  'native:tap': unknown
  'native:touchstart': unknown
  'native:touchmove': unknown
  'native:touchend': unknown
  'native:touchcancel': unknown
  'native:longpress': unknown
  'native:longtap': unknown
  'native:click': unknown
  'native:dblclick': unknown
  'native:mousemove': unknown
  'native:wheel': unknown
  'native:mousewheel': unknown
  'native:mousedown': unknown
  'native:mouseup': unknown
  'native:contextmenu': unknown
}

/** 按原始调用批次统计，跨画布自动重建累积，不包含数据内容。 */
export interface EChartsAppendStats {
  received: number
  consumed: number
  dropped: number
  pending: number
  maxWaitMs: number
  /** 已接收的可识别行数，紧凑线路按整条计。 */
  receivedPoints: number
  /** 引擎已接受的行数，不扣除滑动窗口淘汰。 */
  consumedPoints: number
  failedPoints: number
  cancelledPoints: number
  /** 已成功写入部分行、剩余行失败或取消的批数。 */
  partial: number
  /** 队列剩余有效载荷的估算字节数，不含引擎和 JS 对象头。 */
  pendingBytes: number
  /** 当前最早一批已等待的毫秒数。 */
  currentWaitMs: number
}

/** 仅约束 appendData；同时配置时取两种窗口的交集。 */
export interface EChartsAppendWindow {
  /** 每个系列保留的最大数据条数。 */
  maxPoints?: number
  /** 相对最新样本时间的毫秒数，要求首维时间非递减。 */
  maxAgeMs?: number
}

export interface EChartsImageOptions {
  /** 等待本图图片的总时限（毫秒），默认 30000。 */
  imageTimeout?: number
  /** 任一待加载图片失败就拒绝导出，默认尽力导出。 */
  strictImages?: boolean
  /** 图片格式，默认 PNG。 */
  fileType?: 'png' | 'jpg'
  /** JPEG 编码质量，范围 0 到 1。 */
  quality?: number
}

export interface EChartsInstance extends Pick<EChartsType, | 'setOption'
  | 'appendData'
  | 'showLoading'
  | 'hideLoading'
  | 'resize'
  | 'dispatchAction'
  | 'getWidth'
  | 'getHeight'
  | 'getDom'
  | 'getOption'
  | 'convertToPixel'
  | 'convertFromPixel'
  | 'containPixel'
  | 'getDataURL'
  | 'getConnectedDataURL'
  | 'clear'
  | 'dispose'> {
  readonly chart: EChartsType | null
  /** 不触发加载；未初始化或已释放时返回 null。 */
  getZr: () => ZRenderInstance | null
  readonly canvasId: string
  /** 返回实际使用的画布类型，未初始化或已释放时返回 null。 */
  getCanvasType: () => '2d' | 'legacy' | null
  /** 在容器局部坐标和图表逻辑坐标之间转换，不乘像素比。 */
  toChartPoint: (x: number, y: number) => { x: number, y: number }
  toCanvasPoint: (x: number, y: number) => { x: number, y: number }
  /** 当前质量级别：0 正常，1 限制动画，2 同时限制分辨率。 */
  getQualityLevel: () => 0 | 1 | 2
  /** 尚未写入引擎的追加批次数。 */
  getPendingAppendCount: () => number
  /** 获取追加批次及最长等待时间的独立快照。 */
  getAppendStats: () => EChartsAppendStats
  /** 解除降级并按当前预算恢复。 */
  resetQuality: () => void
  /** 重新测量布局。开启 pauseOnExit 时可传入滚动容器的视口矩形，传 null 清除裁剪限制。 */
  refreshLayout: (clip?: { left: number, top: number, width: number, height: number } | null) => Promise<void>
  init: () => Promise<EChartsType | null>
  /** 返回不带 data URI 前缀的图片 Base64，旧版微信画布通过临时文件读取。 */
  toBase64: (options?: EChartsImageOptions) => Promise<string>
  toTempFilePath: (options?: Record<string, unknown> & Pick<EChartsImageOptions, 'imageTimeout' | 'strictImages'>) => Promise<{ tempFilePath: string }>
}
