<script setup lang="ts">
import type { EChartsEvents, EChartsInstance } from '@wevu/echarts'
import { canvasEngine, provideECharts, provideEChartsOption } from '@wevu/echarts'
import ECharts from '@wevu/echarts/components/echarts'
import { computed, onAddToFavorites, onLoad, onShareAppMessage, onShareTimeline, ref, useTemplateRef } from 'wevu'
import { batchSize, chartNames, days, getExample, resolveChartIndex, trafficBreak, trafficWindow } from './charts'

definePageMeta({ layout: false })
definePageJson({ navigationBarTitleText: 'ECharts 图表画廊' })

const active = ref(0)
const preview = useTemplateRef<EChartsInstance>('preview')
const ready = ref(false)
const count = ref(batchSize)
const maxPoints = batchSize * 8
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
const title = computed(() => {
  if (overview.value) {
    return '小时客流 · 全周概览'
  }
  return detailDay.value < 0 ? getExample(active.value).title : `${days[detailDay.value]} · 小时客流`
})
const isAxisBreak = computed(() => getExample(active.value).id === 'axis-break')
const expanded = ref(false)
let initialExpanded = false
const forwardEvents = computed(() => {
  if (isAxisBreak.value) {
    return ['axisbreakchanged'] as const
  }
  return getExample(active.value).detail && detailDay.value < 0 ? ['itemclick'] as const : [] as const
})
const disableScroll = computed(() => !overview.value && getExample(active.value).disableScroll === true)
const failure = ref('')
const updateOptions = { notMerge: true }

onLoad((query) => {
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
  if (!batch || !ready.value || !preview.value || count.value >= maxPoints) {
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

function onError(error: Error) {
  if (ready.value) {
    failure.value = error.message || '图表更新失败'
    return
  }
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
          ref="preview" class="gallery-chart" option-key="preview" shallow-update :update-options="updateOptions"
          :theme="dark ? 'dark' : 'default'" :forward-events="forwardEvents" :disable-scroll="disableScroll" init-on-visible autoresize
          :canvas-query-timeout="5000" @itemclick="openDay" @axisbreakchanged="onBreakChange" @inited="ready = true" @error="onError"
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
      <view v-if="ready && (themeHint || isPriceVolume)" class="batch-actions">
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
      <view v-if="ready && canAppend" class="batch-actions">
        <text>{{ count }} 个点</text>
        <button size="mini" :disabled="count >= maxPoints" @tap="appendBatch">追加 {{ batchSize }} 个</button>
        <button size="mini" :disabled="count === batchSize" @tap="resetBatch">重置</button>
      </view>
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
