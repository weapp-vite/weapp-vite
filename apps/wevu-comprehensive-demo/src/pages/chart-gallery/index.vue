<script setup lang="ts">
import type { EChartsEvents, EChartsInstance } from '@wevu/echarts'
import { canvasEngine, createHeatmapIndex, createScatterIndex, defineEChartsOptions, provideECharts, provideEChartsOption } from '@wevu/echarts'
import ECharts from '@wevu/echarts/components/echarts'
import { createEChartsDiagnostics } from '@wevu/echarts/diagnostics'
import { computed, onAddToFavorites, onHide, onLoad, onShareAppMessage, onShareTimeline, onShow, onUnload, ref, useTemplateRef } from 'wevu'
import { batchSize, chartNames, days, getExample, resolveChartIndex, trafficBreak, trafficWindow } from './charts'

definePageMeta({ layout: false })
definePageJson({ navigationBarTitleText: 'ECharts 图表画廊', pageOrientation: 'auto' })

const active = ref(0)
const preview = useTemplateRef<EChartsInstance>('preview')
const ready = ref(false)
const count = ref(batchSize)
const appendWindow = { maxPoints: batchSize * 8 }
const canAppend = computed(() => Boolean(getExample(active.value).batch))
const detailDay = ref(-1)
const themeHint = computed(() => getExample(active.value).themeHint ?? '')
const dark = ref(false)
const isSlider = computed(() => getExample(active.value).id === 'slider')
const isPriceVolume = computed(() => getExample(active.value).id === 'price-volume')
interface ChartRange {
  startValue: number
  endValue: number
}
let initialRange: ChartRange | undefined
let initialTraffic: [number, number] | undefined
let initialBands: string | undefined
let initialSeries: string | undefined
let initialMonth = 0
let initialLegendDay = 0
const overview = ref(false)
const densePage = ref(-1)
const denseMode = computed(() => densePage.value >= 0)
const title = computed(() => {
  if (denseMode.value) {
    return `${getExample(active.value).name} · 30,000 点`
  }
  if (overview.value) {
    return '小时客流 · 全周概览'
  }
  return detailDay.value < 0 ? getExample(active.value).title : `${days[detailDay.value]} · 小时客流`
})
const isAxisBreak = computed(() => getExample(active.value).id === 'axis-break')
const expanded = ref(false)
let initialExpanded = false
const denseTip = ref('')
const supportsDense = computed(() => ['scatter', 'heatmap'].includes(getExample(active.value).id))

// 只把当前窗口和读数交给组件。索引保留在逻辑层，退出大数据模式后即可回收。
function createWindowReader() {
  function build(heat: boolean) {
    const rows = Array.from({ length: 30000 }, (_, i) => {
      const x = i % 300
      const y = Math.floor(i / 300)
      return heat ? [x, y, (x * 37 + y * 19) % 101] : [x + (i * 17 % 97) / 100, y + (i * 13 % 89) / 100]
    })
    return { rows, index: heat ? createHeatmapIndex(rows) : createScatterIndex(rows) }
  }
  let source: ReturnType<typeof build> | undefined
  const view = computed(() => {
    const page = densePage.value
    if (page < 0) {
      source = undefined
      return
    }
    source ??= build(getExample(active.value).id === 'heatmap')
    const x = page % 10 * 30
    const y = Math.floor(page / 10) * 20
    const bounds = { xMin: x, xMax: x + 29.99, yMin: y, yMax: y + 19.99 }
    return { x, y, bounds, source, ...source.index.window(bounds) }
  })
  return () => view.value
}
const readWindow = createWindowReader()

function setWindow(page: number) {
  denseTip.value = ''
  count.value = batchSize
  densePage.value = page
  if (page < 0) {
    readWindow()
  }
}

function showPoint(index: number) {
  const point = readWindow()?.source.rows[index]
  denseTip.value = point ? `#${index + 1} · ${point.map(n => Number(n.toFixed(2))).join(' / ')}` : ''
}

function readPoint({ x, y }: EChartsEvents['blankclick']) {
  const chart = preview.value
  const view = readWindow()
  if (!chart || !view || !chart.containPixel({ gridIndex: 0 }, [x, y])) {
    denseTip.value = ''
    return
  }
  const { source } = view
  const finder = { seriesIndex: 0 }
  const [a, b] = chart.convertFromPixel(finder, [x, y])
  let index: number
  if ('hit' in source.index) {
    index = source.index.hit(view.x + a, view.y + b, view.bounds)
  }
  else {
    const [u, v] = chart.convertToPixel(finder, [a + 1, b + 1])
    index = source.index.nearest(a, b, 9, { bounds: view.bounds, xScale: Math.abs(u - x), yScale: Math.abs(v - y) })
  }
  showPoint(index)
}

const forwardEvents = computed(() => {
  if (densePage.value >= 0) {
    return ['itemclick', 'blankclick'] as const
  }
  if (isAxisBreak.value) {
    return ['axisbreakchanged'] as const
  }
  return getExample(active.value).detail && detailDay.value < 0 ? ['itemclick'] as const : [] as const
})
const disableScroll = computed(() => !overview.value && getExample(active.value).disableScroll === true)
const failure = ref('')
const updateOptions = { notMerge: true }
const rotation = ref(0)
const previewMode = ref(false)
const interceptMove = ref(false)

let diagnostics = false
let meter: ReturnType<typeof createEChartsDiagnostics> | undefined
const throughput = ref('')
onHide(() => meter?.pause())
onShow(() => meter?.resume())
onUnload(() => meter?.dispose())

onLoad((query) => {
  diagnostics = query?.diagnostics === '1'
  const angle = Number(query?.rotate)
  rotation.value = Number.isFinite(angle) ? angle : 0
  previewMode.value = query?.canvas === 'preview'
  interceptMove.value = query?.catchMove === '1'
  active.value = resolveChartIndex(query?.chart)
  const example = getExample(active.value)
  const legendSize = Array.isArray(example.sharedLegend) ? example.sharedLegend.length : example.sharedLegend
  if (query?.series && query.series.length === legendSize && /^[01]+$/.test(query.series)) {
    initialSeries = query.series
  }
  if (example.id === 'heatmap' && query?.bands && /^[01]{3}$/.test(query.bands)) {
    initialBands = query.bands
  }
  if (example.id === 'bubble' && query?.traffic) {
    const match = /^(\d{2,3}(?:\.\d+)?)-(\d{2,3}(?:\.\d+)?)$/.exec(query.traffic)
    if (match) {
      const low = Number(match[1])
      const high = Number(match[2])
      if (low >= 10 && low <= high && high <= 100) {
        initialTraffic = [low, high]
      }
    }
  }
  if (isAxisBreak.value && query?.expanded === '1') {
    initialExpanded = true
    expanded.value = true
  }
  if (example.id === 'timeline' && query?.month && /^[1-4]$/.test(query.month)) {
    initialMonth = Number(query.month) - 1
  }
  if (isSlider.value && query?.range === 'all') {
    overview.value = true
  }
  else if ((isPriceVolume.value || isSlider.value) && query?.range) {
    const match = /^([1-9]\d{0,2})-([1-9]\d{0,2})$/.exec(query.range)
    if (match) {
      const startValue = Number(match[1]) - 1
      const endValue = Number(match[2]) - 1
      const max = isSlider.value ? days.length * 24 : days.length
      const minSpan = isSlider.value ? 11 : 2
      if (endValue < max && endValue - startValue >= minSpan) {
        initialRange = { startValue, endValue }
      }
    }
  }
  if (query?.day && /^[1-7]$/.test(query.day)) {
    if (example.detail) {
      detailDay.value = Number(query.day) - 1
    }
    else if (example.id === 'scroll-legend') {
      initialLegendDay = Number(query.day) - 1
    }
  }
})

function shareRange() {
  if (overview.value) {
    return '&range=all'
  }
  if (!isPriceVolume.value && !isSlider.value) {
    return ''
  }
  const zoom = preview.value?.getOption()?.dataZoom as ChartRange[] | undefined
  const range = zoom?.[0] ?? initialRange
  if (!range) {
    return ''
  }
  const defaults = isSlider.value
    ? range.startValue === 120 && range.endValue === 167
    : range.startValue === 0 && range.endValue === days.length - 1
  return defaults ? '' : `&range=${range.startValue + 1}-${range.endValue + 1}`
}

function shareChart() {
  const { id, name, sharedLegend } = getExample(active.value)
  if (sharedLegend) {
    const option = preview.value?.getOption() as {
      legend: { selected?: Record<string, boolean> }[]
      series: { name: string }[]
    } | undefined
    const selected = option?.legend[0]?.selected
    const items = Array.isArray(sharedLegend) ? sharedLegend : option?.series
    const series = option && items
      ? items.map(item => selected?.[typeof item === 'string' ? item : item.name] === false ? '0' : '1').join('')
      : initialSeries
    if (series?.includes('0')) {
      return { title: `${name} · ${title.value}`, query: `chart=${id}&series=${series}` }
    }
  }
  if (id === 'heatmap') {
    const maps = preview.value?.getOption()?.visualMap as { selected?: Record<number, boolean> }[] | undefined
    const selected = maps?.[0]?.selected
    const bands = selected ? [0, 1, 2].map(i => selected[i] === false ? '0' : '1').join('') : initialBands
    if (bands && bands !== '111') {
      return { title: `${name} · 访问量筛选`, query: `chart=${id}&bands=${bands}` }
    }
  }
  if (id === 'bubble') {
    const maps = preview.value?.getOption()?.visualMap as { range?: [number, number] }[] | undefined
    const range = maps?.[0]?.range ?? initialTraffic
    if (range && (range[0] > 10 || range[1] < 100)) {
      return { title: `${name} · 客流筛选`, query: `chart=${id}&traffic=${range[0]}-${range[1]}` }
    }
  }
  if (isAxisBreak.value && expanded.value) {
    return { title: `${name} · 活动日流量完整刻度`, query: `chart=${id}&expanded=1` }
  }
  if (id === 'timeline') {
    const timeline = preview.value?.getOption()?.timeline as { currentIndex: number }[] | undefined
    const month = (timeline?.[0]?.currentIndex ?? initialMonth) + 1
    return { title: `${name} · ${month} 月销量`, query: `chart=${id}${month === 1 ? '' : `&month=${month}`}` }
  }
  if (id === 'scroll-legend') {
    const legend = preview.value?.getOption()?.legend as { selected: Record<string, boolean> }[] | undefined
    const selected = legend?.[0]?.selected
    const index = selected ? days.findIndex(day => selected[day]) : -1
    const day = index < 0 ? initialLegendDay : index
    return { title: `${name} · ${days[day]}小时客流`, query: `chart=${id}${day ? `&day=${day + 1}` : ''}` }
  }
  const day = detailDay.value < 0 ? '' : `&day=${detailDay.value + 1}`
  const shareTitle = title.value.startsWith(`${name} · `) ? title.value : `${name} · ${title.value}`
  return { title: shareTitle, query: `chart=${id}${day}${shareRange()}` }
}

onShareAppMessage(() => {
  const { title, query } = shareChart()
  return { title, path: `/pages/chart-gallery/index?${query}` }
})
onShareTimeline(shareChart)
onAddToFavorites(shareChart)

provideECharts(canvasEngine)
function previewOption() {
  const example = getExample(active.value)
  const view = readWindow()
  if (view) {
    const { x, y, data } = view
    const grid = { left: 36, top: 12, right: 18, bottom: 30 }
    if (example.id === 'heatmap') {
      return defineEChartsOptions({
        animation: false,
        grid,
        xAxis: { type: 'category', data: Array.from({ length: 30 }, (_, i) => String(x + i)) },
        yAxis: { type: 'category', data: Array.from({ length: 20 }, (_, i) => String(y + i)) },
        visualMap: { show: false, min: 0, max: 100, inRange: { color: ['#dbeafe', '#3456c9'] } },
        series: [{ type: 'heatmap', data: data.map(([a, b, value]) => [a - x, b - y, value]) }],
      })
    }
    return defineEChartsOptions({
      animation: false,
      grid,
      xAxis: { min: x, max: x + 30 },
      yAxis: { min: y, max: y + 20 },
      series: [{ type: 'scatter', symbolSize: 5, data }],
    })
  }
  const option = example.detail && detailDay.value >= 0 ? example.detail(detailDay.value) : example.create()
  if (initialExpanded && option.yAxis && !Array.isArray(option.yAxis) && 'breaks' in option.yAxis) {
    const axisBreak = option.yAxis.breaks?.[0]
    if (axisBreak) {
      Object.assign(axisBreak, { isExpanded: true })
    }
  }
  const bits = initialSeries
  if (bits && option.legend && Array.isArray(option.series)) {
    const items = Array.isArray(example.sharedLegend) ? example.sharedLegend : option.series
    const selected = Object.fromEntries(items.map((item, i) => [typeof item === 'string' ? item : item.name, bits[i] === '1']))
    Object.assign(option.legend, { selected })
  }
  if (initialBands && option.visualMap) {
    Object.assign(option.visualMap, {
      selected: { 0: initialBands[0] === '1', 1: initialBands[1] === '1', 2: initialBands[2] === '1' },
    })
  }
  if (initialTraffic && option.visualMap) {
    Object.assign(option.visualMap, { range: initialTraffic })
  }
  if (initialLegendDay && option.legend) {
    Object.assign(option.legend, {
      selected: Object.fromEntries(days.map((day, i) => [day, i === initialLegendDay])),
      scrollDataIndex: initialLegendDay,
    })
  }
  if (initialMonth && option.baseOption?.timeline) {
    Object.assign(option.baseOption.timeline, { currentIndex: initialMonth })
  }
  if (overview.value) {
    Object.assign(option, trafficWindow(true))
  }
  else if (initialRange && option.dataZoom) {
    const zoom = Array.isArray(option.dataZoom) ? option.dataZoom[0] : option.dataZoom
    if (zoom) {
      Object.assign(zoom, initialRange)
    }
  }
  return { animation: false, ...option }
}

provideEChartsOption('preview', previewOption)

function openDay({ seriesType, dataIndex }: EChartsEvents['itemclick']) {
  const view = readWindow()
  if (view) {
    showPoint(view.sourceIndices[dataIndex] ?? -1)
    return
  }
  if (getExample(active.value).detail && detailDay.value < 0 && seriesType === 'bar' && days[dataIndex]) {
    detailDay.value = dataIndex
  }
}

function onBreakChange(event: EChartsEvents['axisbreakchanged']) {
  const change = event.breaks.find(item => item.yAxisIndex === 0)
  if (isAxisBreak.value && change) {
    expanded.value = change.isExpanded
  }
}

function toggleBreak() {
  preview.value?.dispatchAction({ type: 'toggleAxisBreak', yAxisIndex: 0, breaks: [trafficBreak] })
}

function showQuoteDays(count: number) {
  preview.value?.dispatchAction({
    type: 'dataZoom',
    startValue: days.length - count,
    endValue: days.length - 1,
  })
}

function toggleWindow() {
  if (!preview.value || !isSlider.value) {
    return
  }
  initialRange = undefined
  preview.value.setOption(trafficWindow(!overview.value), { replaceMerge: 'dataZoom' })
  overview.value = !overview.value
}

function appendBatch() {
  const batch = getExample(active.value).batch
  if (!batch || !ready.value || !preview.value) {
    return
  }
  const data = batch(count.value)
  preview.value.appendData({ seriesIndex: 0, data })
  count.value += data.length
}

function resetBatch() {
  preview.value?.setOption(previewOption(), true, false)
  count.value = batchSize
}

function retryPreview() {
  if (!ready.value && failure.value && preview.value) {
    failure.value = ''
    void preview.value.init()
  }
}

function select(index: number) {
  if (active.value === index) {
    return
  }
  setWindow(-1)
  count.value = batchSize
  detailDay.value = -1
  dark.value = false
  initialRange = undefined
  initialTraffic = undefined
  initialBands = undefined
  initialSeries = undefined
  initialMonth = 0
  initialLegendDay = 0
  overview.value = false
  initialExpanded = false
  expanded.value = false
  active.value = index
  if (ready.value) {
    failure.value = ''
  }
  else {
    retryPreview()
  }
}

function onReady() {
  failure.value = ''
  ready.value = true
  meter?.dispose()
  const component = preview.value
  if (diagnostics && component?.chart) {
    meter = createEChartsDiagnostics(component.chart, {
      getAppendStats: () => component.getAppendStats(),
      onReport({ append }) {
        if (append) {
          throughput.value = [
            `输入 ${append.receivedPerSecond.toFixed(1)} · 消费 ${append.consumedPerSecond.toFixed(1)} · 丢弃 ${append.droppedPerSecond.toFixed(1)} 批/秒`,
            `接收 ${append.receivedPointsPerSecond?.toFixed(0)} · 写入 ${append.consumedPointsPerSecond?.toFixed(0)} 点/秒`,
            `待处理 ${append.pending} 批 · ${((append.pendingBytes ?? 0) / 1024).toFixed(1)} KiB · 已等 ${append.currentWaitMs} ms`,
            `最长 ${append.maxWaitMs} ms · 部分成功 ${append.partial} 批`,
            `失败 ${append.failedPoints} 点 · 取消 ${append.cancelledPoints} 点`,
          ].join('\n')
        }
      },
    })
  }
}

function onError(error: Error) {
  if (ready.value && preview.value?.chart) {
    failure.value = error.message || '图表更新失败'
    return
  }
  ready.value = false
  failure.value = error.name === 'TimeoutError' ? '画布查询超时' : '图表加载失败'
}
</script>

<template>
  <view class="gallery">
    <view class="preview">
      <view class="heading">
        <text class="title">{{ title }}</text>
        <text class="counter">{{ active + 1 }} / {{ chartNames.length }}</text>
      </view>
      <view class="canvas-frame">
        <ECharts
          ref="preview" class="gallery-chart" option-key="preview" shallow-update :update-options="updateOptions" auto-recover adaptive
          :append-window="appendWindow" background-append="merge"
          :rotate="rotation" :canvas-type="previewMode ? 'preview' : '2d'" :catch-touch-move="interceptMove" support-hover
          :theme="dark ? 'dark' : 'default'" :forward-events="forwardEvents" :disable-scroll="disableScroll" init-on-visible pause-on-exit autoresize
          :canvas-query-timeout="5000" @itemclick="openDay" @blankclick="readPoint"
          @axisbreakchanged="onBreakChange" @inited="onReady" @recovering="ready = false" @error="onError"
        />
        <view v-if="!ready" class="preview-status">
          <button v-if="failure" size="mini" @tap="retryPreview">{{ failure }}，点击重试</button>
          <text v-else>正在加载图表…</text>
        </view>
      </view>
      <view v-if="ready && isAxisBreak" class="batch-actions">
        <text>{{ expanded ? '完整刻度' : `已压缩 ${trafficBreak.start}–${trafficBreak.end}` }}</text>
        <button size="mini" @tap="toggleBreak">{{ expanded ? '收起断轴' : '展开断轴' }}</button>
      </view>
      <view v-if="ready && isSlider" class="batch-actions">
        <text>{{ overview ? '全部 168 小时' : '拖动手柄调整范围' }}</text>
        <button size="mini" @tap="toggleWindow">{{ overview ? '周末滑块' : '全周概览' }}</button>
      </view>
      <view v-if="ready && supportsDense" class="batch-actions">
        <button v-if="densePage < 0" size="mini" @tap="setWindow(0)">查看 3 万点</button>
        <template v-else>
          <button size="mini" :disabled="densePage === 0" @tap="setWindow(densePage - 1)">上一窗</button>
          <text>{{ densePage + 1 }} / 50</text>
          <button size="mini" :disabled="densePage === 49" @tap="setWindow(densePage + 1)">下一窗</button>
          <button size="mini" @tap="setWindow(-1)">返回</button>
        </template>
      </view>
      <view v-if="ready && densePage >= 0" class="batch-actions">
        <text>{{ denseTip || '每窗 600 点 · 点击查看原始编号和坐标' }}</text>
      </view>
      <view v-if="ready && densePage < 0 && (themeHint || isPriceVolume)" class="batch-actions">
        <template v-if="isPriceVolume">
          <button size="mini" @tap="showQuoteDays(3)">近三日</button>
          <button size="mini" @tap="showQuoteDays(days.length)">全周</button>
        </template>
        <text v-else>{{ themeHint }}</text>
        <button size="mini" @tap="dark = !dark">{{ dark ? '浅色图表' : '深色图表' }}</button>
      </view>
      <view v-if="ready && detailDay >= 0" class="batch-actions">
        <text>全天 24 小时</text>
        <button size="mini" @tap="detailDay = -1">返回周汇总</button>
      </view>
      <view v-if="ready && canAppend && densePage < 0" class="batch-actions">
        <text>{{ count > appendWindow.maxPoints ? `最近 ${appendWindow.maxPoints}` : count }} 个点</text>
        <button size="mini" @tap="appendBatch">追加 {{ batchSize }} 个</button>
        <button size="mini" :disabled="count === batchSize" @tap="resetBatch">重置</button>
      </view>
      <text v-if="ready && canAppend && densePage < 0 && throughput" class="counter">{{ throughput }}</text>
      <text v-if="ready && failure" class="failure">{{ failure }}</text>
    </view>
    <view class="choices">
      <button
        v-for="(name, index) in chartNames" :key="name"
        class="choice" :class="{ selected: active === index }" @tap="select(index)"
      >
        {{ name }}
      </button>
    </view>
  </view>
</template>

<style scoped>
.gallery {
  padding: 24rpx;
  color: #1a253c;
  background: #f5f7fa;
}

.preview {
  padding: 24rpx 12rpx 12rpx;
  background: #fff;
  border-radius: 20rpx;
}

.heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16rpx;
}

.title {
  font-size: 32rpx;
  font-weight: 600;
}

.counter {
  font-size: 24rpx;
  color: #526381;
}

.canvas-frame {
  position: relative;
  width: 100%;
  height: 490rpx;
}

.preview-status {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28rpx;
  color: #526381;
}

.batch-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16rpx 12rpx;
  font-size: 26rpx;
}

.batch-actions button {
  margin: 0;
}

.choices {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12rpx;
  margin-top: 24rpx;
}

.choices .choice {
  width: 100%;
  padding: 0;
  margin: 0;
  font-size: 26rpx;
  font-weight: 500;
  line-height: 78rpx;
  color: #354360;
  background: #fff;
  border-radius: 12rpx;
}

.choices .selected {
  color: #fff;
  background: #405bc7;
}

.failure {
  color: #b42318;
}
</style>
