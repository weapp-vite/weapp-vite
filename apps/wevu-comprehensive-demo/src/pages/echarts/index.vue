<script setup lang="ts">
import type { EChartsInstance, EChartsItemClickEvent, EChartsTooltipEvent, EChartsTouchEvent } from '@wevu/echarts'
import { canvasEngine, createEChartsInspector, createEChartsTooltip, defineEChartsOptions, provideECharts, provideEChartsCanvasBudget, provideEChartsOption, provideEChartsTheme, useEChartsGroup } from '@wevu/echarts'
import ECharts from '@wevu/echarts/components/echarts'
import { graphic } from '@wevu/echarts/core'
import { computed, onHide, onResize, onUnload, ref, useTemplateRef, watch } from 'wevu'
import ChartPerformance from './ChartPerformance.vue'
import previousWeekMarker from './previous-week.png?inline'
import { useChartDiagnostics } from './useChartDiagnostics'

definePageMeta({ layout: false })
definePageJson({ pageOrientation: 'auto' })
provideECharts(canvasEngine)
const { enabled: diagnostics, report, summary, attach, detach, recordError, copyReport } = useChartDiagnostics(
  provideEChartsCanvasBudget({ maxPixels: 2400000, maxInstances: 4 }),
)
const dark = ref(false)
provideEChartsTheme(() => dark.value ? 'dark' : 'default')

const values = ref([120, 200, 150, 80, 70, 110, 130])
const trend = useTemplateRef<EChartsInstance>('trend')
const trendEvents = ['itemclick', 'legendselectchanged', 'showtip', 'hidetip', 'datazoom'] as const
const group = useEChartsGroup()
const linked = ref(false)
const dates = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const trendState = ref<'loading' | 'ready' | 'failed'>('loading')
const expanded = ref(false)
const collapsed = ref(false)
const loading = ref(false)
const loadingOptions = { text: '正在加载访问数据', color: '#516bd8', maskColor: 'rgba(255,255,255,0.85)' }
const chart = useTemplateRef<EChartsInstance>('chart')
const ready = ref(false)
const legacy = ref(false)
const barMode = ref('')
const initializing = ref(false)
const finished = ref(false)
const exporting = ref(false)
const snapshot = ref('')
const failure = ref('')

function toggleTheme() {
  snapshot.value = ''
  dark.value = !dark.value
}

function handleError(error: Error) {
  recordError(error)
  failure.value = error.message || '图表更新失败'
}

function onTrendRecovering(error: Error) {
  recordError(error)
  detach()
  trendState.value = 'loading'
}

function onTrendError(error: Error) {
  if (trend.value?.chart) {
    handleError(error)
    return
  }
  recordError(error)
  detach()
  trendState.value = 'failed'
}

function retryTrend() {
  if (trendState.value === 'failed' && trend.value) {
    trendState.value = 'loading'
    void trend.value.init()
  }
}

const lastClicked = ref('')
const tipIndex = ref(-1)
const compare = ref(false)
const selection = ref({ 本周: true, 上周: true })
const legendEmpty = computed(() => !selection.value.本周 && !selection.value.上周)
const showBars = ref(false)
const previousWeek = [80, 160, 110, 130, 120, 90, 170]
const option = computed(() => defineEChartsOptions({
  grid: { left: 18, right: 18, top: compare.value ? 48 : 36, bottom: 24, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
  legend: {
    show: compare.value,
    top: 6,
    itemGap: 28,
    selected: selection.value,
  },
  tooltip: {
    trigger: 'axis',
    showContent: false,
    axisPointer: { type: 'cross', animation: false, label: { show: false }, crossStyle: { color: '#7087bb' } },
  },
  dataZoom: [{ type: 'inside', xAxisIndex: 0, minValueSpan: 1 }],
  media: [
    {
      query: { maxAspectRatio: 1.1 },
      option: { series: [{ id: 'current', label: { show: true, position: 'top' } }] },
    },
    {
      option: { series: [{ id: 'current', label: { show: false } }] },
    },
  ],
  xAxis: { type: 'category', data: dates },
  yAxis: { type: 'value' },
  series: [
    { id: 'current', name: '本周', type: showBars.value ? 'bar' : 'line', smooth: true, data: values.value },
    ...(compare.value
      ? [{
          id: 'previous',
          name: '上周',
          type: 'line' as const,
          smooth: true,
          symbol: `image://${previousWeekMarker}`,
          symbolSize: 14,
          data: previousWeek,
        }]
      : []),
  ],
}))

const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const showCurrent = computed(() => selection.value.本周)
const showPrevious = computed(() => compare.value && selection.value.上周)
const trendTip = computed(() => {
  const index = tipIndex.value
  if (collapsed.value || loading.value || legendEmpty.value || !weekdays[index]) {
    return ''
  }
  const current = showCurrent.value ? ` · 本周 ${values.value[index]}` : ''
  const previous = showPrevious.value ? ` · 上周 ${previousWeek[index]}` : ''
  return `${weekdays[index]}${current}${previous}`
})

const tipStyle = ref('')
const tipRows = computed(() => weekdays.map((day, index) => ({
  day,
  current: values.value[index],
  previous: previousWeek[index],
})))

const tooltip = createEChartsTooltip(graphic.Rect, 10)
const playing = ref(false)
const selecting = ref(false)
let inspector: ReturnType<typeof createEChartsInspector> | undefined

function hideTip() {
  tipIndex.value = -1
  tooltip.hide()
}

function closeTip() {
  inspector?.stop()
  tipIndex.value = -1
  tooltip.close()
}

function stopInspection() {
  selecting.value = false
  inspector?.cancel()
  closeTip()
}

function onTrendReady() {
  inspector?.dispose()
  selecting.value = false
  hideTip()
  failure.value = ''
  const instance = trend.value?.chart
  attach(instance)
  if (instance) {
    inspector = createEChartsInspector(instance, graphic.Rect, {
      onPlayingChange(value) {
        playing.value = value
      },
    })
  }
  trendState.value = 'ready'
}

function togglePlay() {
  if (playing.value) {
    closeTip()
    return
  }
  stopInspection()
  inspector?.play()
}

function toggleSelect() {
  const enable = !selecting.value
  stopInspection()
  selecting.value = enable
  if (enable) {
    void trend.value?.refreshLayout()
  }
}

function beginSelection(event: EChartsTouchEvent) {
  inspector?.begin(event)
}

function moveSelection(event: EChartsTouchEvent) {
  inspector?.move(event)
}

function finishSelection(event: EChartsTouchEvent) {
  if (inspector?.end(event)) {
    selecting.value = false
  }
}

watch([collapsed, loading, expanded, compare, showBars, dark, values, selection], stopInspection)
onHide(stopInspection)
onResize(stopInspection)
onUnload(() => {
  inspector?.dispose()
  tooltip.dispose()
})

function onShowTip(event: EChartsTooltipEvent) {
  const { dataIndex } = event
  if (dataIndex == null || !weekdays[dataIndex] || selecting.value || collapsed.value || loading.value || legendEmpty.value) {
    hideTip()
    return
  }
  const box = tooltip.show(trend.value?.chart, event, compare.value ? 222 : 170, 174)
  if (!box) {
    tipIndex.value = -1
    return
  }
  tipIndex.value = dataIndex
  tipStyle.value = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`
}

provideEChartsOption('orders', () => {
  // connect 不重放历史操作，后挂载的图表从当前窗口开始。
  const zoom = trend.value?.getOption()?.dataZoom as { start: number, end: number }[] | undefined
  const range = zoom?.[0]
  return defineEChartsOptions({
    grid: { left: 18, right: 18, top: 24, bottom: 24, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
    xAxis: { type: 'category', data: dates },
    yAxis: { type: 'value' },
    dataZoom: [{ type: 'inside', minValueSpan: 1, start: range?.start, end: range?.end }],
    tooltip: { trigger: 'axis', confine: true },
    series: [{ type: 'bar', name: '订单量', barMaxWidth: 32, itemStyle: { color: '#208574' }, data: [18, 23, 15, 32, 29, 51, 44] }],
  })
})

provideEChartsOption('first-three-days', () => defineEChartsOptions({
  grid: { outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
  xAxis: { type: 'category', data: weekdays.slice(0, 3) },
  yAxis: { type: 'value' },
  series: [{ type: 'bar', data: values.value.slice(0, 3) }],
}))

const ranked = ref(false)
const weeklyBars = ref(false)
provideEChartsOption('weekly-share', () => defineEChartsOptions({
  animationDurationUpdate: 650,
  tooltip: { trigger: 'item', confine: true },
  grid: { left: 42, right: 16, top: 32, bottom: 36 },
  xAxis: { type: 'category', show: weeklyBars.value },
  yAxis: { type: 'value', show: weeklyBars.value },
  dataset: [
    {
      dimensions: ['day', 'visits'],
      source: values.value.map((value, index) => [weekdays[index], value]),
    },
    {
      transform: { type: 'sort', config: { dimension: 'visits', order: 'desc' } },
    },
  ],
  series: weeklyBars.value
    ? [{
        id: 'weekly',
        type: 'bar',
        universalTransition: true,
        datasetIndex: ranked.value ? 1 : 0,
        encode: { itemId: 'day', itemName: 'day', x: 'day', y: 'visits' },
        barMaxWidth: 32,
        colorBy: 'data',
        label: { show: true, position: 'top' },
      }]
    : [{
        id: 'weekly',
        type: 'pie',
        universalTransition: true,
        datasetIndex: ranked.value ? 1 : 0,
        encode: { itemId: 'day', itemName: 'day', value: 'visits' },
        radius: ['32%', '54%'],
        label: {
          formatter: ({ name, percent }) => `${name}\n${percent}%`,
        },
      }],
}))

function releaseBar() {
  chart.value?.dispose()
  ready.value = false
  finished.value = false
}

async function toggleBar() {
  if (ready.value) {
    releaseBar()
    return
  }
  failure.value = ''
  initializing.value = true
  try {
    await chart.value?.init()
  }
  finally {
    initializing.value = false
  }
}

function onBarError(error: Error) {
  if (!chart.value?.chart) {
    ready.value = false
    finished.value = false
  }
  handleError(error)
}

function onBarReady() {
  barMode.value = chart.value?.getCanvasType() === 'legacy'
    ? legacy.value ? '旧版画布' : '已回退到旧版画布'
    : 'Canvas 2D'
  snapshot.value = ''
  ready.value = true
}

async function captureBar() {
  if (!chart.value || !finished.value || exporting.value) {
    return
  }
  exporting.value = true
  failure.value = ''
  try {
    const result = await chart.value.toTempFilePath({ fileType: 'png' })
    snapshot.value = result.tempFilePath
  }
  catch (error) {
    recordError(error)
    exporting.value = false
    failure.value = error instanceof Error ? error.message : '柱状图导出失败，请重试'
  }
}

function onSnapshotLoad() {
  if (exporting.value) {
    releaseBar()
    exporting.value = false
  }
}

function onSnapshotError() {
  snapshot.value = ''
  exporting.value = false
  failure.value = '快照加载失败，请重试'
}

function updateChart() {
  loading.value = false
  snapshot.value = ''
  finished.value = false
  const next = values.value.map(() => Math.round(60 + Math.random() * 180))
  values.value = next
  if (ready.value) {
    chart.value?.setOption({ series: [{ data: next.slice(0, 3) }] })
  }
}

function toggleHeight() {
  expanded.value = !expanded.value
}

function showRecentDays() {
  trend.value?.dispatchAction({ type: 'dataZoom', startValue: 4, endValue: 6 })
}

function resetRange() {
  trend.value?.dispatchAction({ type: 'dataZoom', start: 0, end: 100 })
}

function handleLegendChange(event: unknown) {
  const { selected } = event as { selected: { 本周: boolean, 上周: boolean } }
  selection.value = selected
}

function toggleComparison() {
  compare.value = !compare.value
  if (!compare.value) {
    selection.value = { 本周: true, 上周: true }
  }
}

function handleChartClick(event: EChartsItemClickEvent) {
  lastClicked.value = event.name || weekdays[event.dataIndex] || '图表元素'
}
</script>

<template>
  <view class="page">
    <view class="chart-heading">
      <text class="page-title">每周访问趋势</text>
      <button size="mini" :disabled="exporting || initializing" @tap="toggleTheme">{{ dark ? '浅色图表' : '深色图表' }}</button>
    </view>
    <view class="chart-links">
      <navigator class="gallery-link" url="/pages/chart-gallery/index">图表画廊 · 66 个示例 ›</navigator>
      <button class="linked-toggle" :disabled="trendState !== 'ready' || collapsed" @tap="linked = !linked">
        {{ linked ? '关闭联动' : '联动订单图' }}
      </button>
    </view>
    <view class="chart-mode">
      <text>{{ selecting ? '在绘图区横拖选择日期，松手放大' : '长按十字读数 · 双指缩放 · 双击复位' }}</text>
    </view>
    <view v-show="!collapsed" class="chart-frame" :class="{ expanded }">
      <ECharts
        ref="trend" :option="option" :group="group" :visible="!collapsed" :forward-events="trendEvents" autoresize
        auto-recover adaptive :canvas-query-timeout="5000"
        long-press-inspect horizontal-lock :touch-leave-delay="-1" :loading="loading" :loading-options="loadingOptions"
        @recovering="onTrendRecovering"
        @inited="onTrendReady" @itemclick="handleChartClick" @legendselectchanged="handleLegendChange" @error="onTrendError"
        @showtip="onShowTip" @hidetip="hideTip" @datazoom="stopInspection"
      >
        <view
          v-if="selecting" class="range-input"
          @touchstart="beginSelection" @touchmove.stop="moveSelection"
          @touchend="finishSelection" @touchcancel="stopInspection"
        />
        <view v-if="trendTip" class="trend-tooltip" :style="tipStyle">
          <view class="tip-head">
            <text>{{ trendTip }}</text>
            <button class="tip-close" aria-label="关闭提示" @tap="closeTip">×</button>
          </view>
          <scroll-view class="tip-scroll" scroll-y>
            <view class="tip-row tip-columns">
              <text>日期</text>
              <text v-if="showCurrent">本周</text>
              <text v-if="showPrevious">上周</text>
            </view>
            <view v-for="(row, index) in tipRows" :key="row.day" class="tip-row" :class="{ 'tip-active': index === tipIndex }">
              <text>{{ row.day }}</text>
              <text v-if="showCurrent">{{ row.current }}</text>
              <text v-if="showPrevious">{{ row.previous }}</text>
            </view>
          </scroll-view>
        </view>
      </ECharts>
      <view v-if="trendState !== 'ready'" class="trend-status">
        <text v-if="trendState === 'loading'">正在加载趋势图…</text>
        <button v-else size="mini" @tap="retryTrend">趋势图加载失败，点击重试</button>
      </view>
    </view>
    <view v-if="!collapsed && trendState === 'ready'" class="actions inspection">
      <button :disabled="loading || legendEmpty" :class="{ active: playing }" @tap="togglePlay">{{ playing ? '停止轮播' : '自动轮播' }}</button>
      <button :disabled="loading || legendEmpty" :class="{ active: selecting }" @tap="toggleSelect">{{ selecting ? '取消框选' : '框选缩放' }}</button>
      <button :disabled="loading" @tap="resetRange">查看全周</button>
    </view>
    <ChartPerformance v-if="diagnostics" :report="report" :summary="summary" @copy="copyReport" />
    <view v-if="linked" v-show="!collapsed">
      <text class="chart-mode">订单量 · 缩放任一图表同步日期范围</text>
      <view class="orders-frame">
        <ECharts
          class="orders" option-key="orders" :group="group" :visible="!collapsed" :forward-events="[]"
          long-press-inspect horizontal-lock dispose-on-hide autoresize auto-recover adaptive @recovering="recordError" @error="handleError"
        />
      </view>
    </view>
    <text v-if="legendEmpty" class="chart-event">已隐藏全部系列，点击图例重新显示</text>
    <text v-else-if="lastClicked && !trendTip" class="chart-event">已点击：{{ lastClicked }}</text>
    <text v-if="failure">{{ failure }}</text>
    <view class="actions">
      <button :disabled="exporting || initializing" @tap="updateChart">更新数据</button>
      <button @tap="toggleComparison">{{ compare ? '结束对比' : '对比上周' }}</button>
    </view>
    <view class="actions">
      <button @tap="showBars = !showBars">{{ showBars ? '切换折线' : '切换柱状' }}</button>
      <button @tap="showRecentDays">最近三天</button>
    </view>
    <view class="actions">
      <button :disabled="collapsed" @tap="toggleHeight">{{ expanded ? '标准高度' : '放大图表' }}</button>
      <button @tap="collapsed = !collapsed">{{ collapsed ? '显示趋势' : '收起趋势' }}</button>
      <button @tap="loading = !loading">{{ loading ? '关闭遮罩' : '加载遮罩' }}</button>
    </view>
    <text class="chart-mode">前三天访问量 · {{ ready ? barMode : snapshot ? '静态快照' : '手动加载与释放画布' }}</text>
    <view class="actions">
      <button :disabled="initializing || exporting" @tap="toggleBar">{{ ready ? '卸载柱状图' : snapshot ? '恢复交互' : '加载柱状图' }}</button>
      <button v-if="ready" :disabled="!finished || exporting" :loading="exporting" @tap="captureBar">转为静态图</button>
      <button v-else :disabled="initializing" @tap="legacy = !legacy">{{ legacy ? '旧版画布' : 'Canvas 2D' }}</button>
    </view>
    <view class="chart-frame">
      <ECharts
        ref="chart" option-key="first-three-days" :canvas-type="legacy ? 'legacy' : '2d'"
        :forward-events="['finished']" lazy-init manual-update autoresize adaptive auto-recover
        @inited="onBarReady" @finished="finished = true" @recovering="recordError" @error="onBarError"
      />
      <image
        v-if="snapshot" class="snapshot" :src="snapshot" mode="aspectFit"
        @load="onSnapshotLoad" @error="onSnapshotError"
      />
    </view>
    <text class="chart-mode">每周访问量 · 距屏幕 96px 预加载，滚远后释放</text>
    <view class="actions">
      <button @tap="ranked = !ranked">{{ ranked ? '恢复周序' : '按访问量降序' }}</button>
      <button @tap="weeklyBars = !weeklyBars">{{ weeklyBars ? '查看占比' : '查看数量' }}</button>
    </view>
    <view class="chart-frame">
      <ECharts
        class="weekly-share" option-key="weekly-share" :forward-events="[]"
        :viewport-margin="{ top: 96, bottom: 96 }" :max-pixel-ratio="2" :max-canvas-pixels="320000"
        dispose-on-exit autoresize adaptive auto-recover @recovering="recordError" @error="handleError"
      />
    </view>
  </view>
</template>

<style scoped>
.page {
  padding: 32rpx;
}

.chart-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24rpx;
}

.chart-links {
  display: flex;
  justify-content: space-between;
  font-size: 28rpx;
  color: #405bc7;
}

.chart-links .linked-toggle {
  padding: 0;
  margin: 0;
  font-size: 28rpx;
  font-weight: 500;
  line-height: 1.5;
  color: #405bc7;
  background: transparent;
}

.orders-frame {
  height: 360rpx;
  background: #fff;
  border-radius: 8rpx;
}

.chart-heading button {
  margin: 0;
}

.page-title {
  display: block;
  font-size: 36rpx;
  font-weight: 600;
}

.range-input {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.trend-tooltip {
  position: absolute;
  z-index: 2;
  overflow: hidden;
  font-size: 13px;
  color: #233751;
  background: #fff;
  border-radius: 10px;
  box-shadow: 0 2px 12px rgb(21 42 80 / 18%);
}

.tip-head,
.tip-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
}

.tip-head {
  height: 38px;
  padding-right: 0;
  font-size: 12px;
  font-weight: 600;
}

.tip-close {
  width: 40px;
  padding: 0;
  margin: 0;
  font-size: 20px;
  line-height: 38px;
  color: #526684;
  text-align: center;
  background: transparent;
}

.tip-close::after {
  border: none;
}

.tip-scroll {
  height: calc(100% - 38px);
  word-break: break-all;
}

.tip-row {
  min-height: 29px;
  font-variant-numeric: tabular-nums;
}

.tip-columns {
  font-size: 12px;
  color: #596c84;
}

.tip-active {
  font-weight: 600;
  color: #294db8;
  background: #edf2ff;
}

.trend-status {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28rpx;
  color: #516170;
}

.snapshot {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
}

.chart-frame {
  position: relative;
  width: 100%;
  height: 520rpx;
  background: #fff;
  border-radius: 8rpx;
}

.chart-frame.expanded {
  height: 760rpx;
}

.actions {
  display: flex;
  gap: 16rpx;
  margin-top: 24rpx;
}

.actions button {
  flex: 1;
  padding: 0 8rpx;
  font-size: 28rpx;
  line-height: 80rpx;
}

.inspection button {
  color: #405bc7;
  background: #e7edff;
}

.inspection .active {
  color: #fff;
  background: #405bc7;
}

.chart-mode {
  display: block;
  margin: 32rpx 0 16rpx;
  font-size: 28rpx;
  color: #516170;
}

.chart-event {
  display: block;
  margin-top: 16rpx;
  color: #516170;
}
</style>
