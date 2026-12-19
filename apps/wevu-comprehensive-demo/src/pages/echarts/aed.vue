<script setup lang="ts">
import type { EChartsInstance } from '@wevu/echarts'
import ECharts from '@wevu/echarts/components/echarts'
import { canvasEngine, registerEChartsModules } from '@wevu/echarts/core'
import { provideECharts, provideZRender } from '@wevu/echarts/injection'
import { CanvasRenderer } from 'echarts/renderers'
import { computed, onHide, onLoad, onUnload, ref, useTemplateRef } from 'wevu'
import ChartPerformance from './ChartPerformance.vue'
import { createCompressionMonitor, windowMs } from './compression'
import { useChartDiagnostics } from './useChartDiagnostics'

definePageMeta({ layout: false })
definePageJson({ navigationBarTitleText: 'AED 按压训练' })

registerEChartsModules([CanvasRenderer])
provideECharts(canvasEngine)
const canvas = useTemplateRef<EChartsInstance>('canvas')
const { enabled: diagnostics, report, summary, attach, detach, recordError, copyReport } = useChartDiagnostics()
const ready = ref(false)
const failed = ref(false)
const running = ref(false)
let resumeDemo = false
const started = ref(false)
const manual = ref(false)
const cadence = ref(0)
const peak = ref(55)
const incomplete = ref(false)
const lastPeak = ref(0)
const lastResidual = ref(0)
const count = ref(0)
const feedback = computed(() => {
  if (!count.value) {
    return '等待按压'
  }
  if (lastPeak.value < 50) {
    return '深度不足'
  }
  return lastPeak.value > 60 ? '深度过大' : '深度达标'
})
const rate = ref(110)
const seconds = ref(0)
const clock = computed(() => `${String(Math.floor(seconds.value / 60)).padStart(2, '0')}:${String(seconds.value % 60).padStart(2, '0')}`)
let monitor: ReturnType<typeof createCompressionMonitor> | undefined
let timer: ReturnType<typeof setInterval> | undefined
let elapsed = 0
const sampleHz = ref(250)
const inputLabel = computed(() => manual.value ? '手动节奏' : `模拟 ${sampleHz.value} Hz`)
onLoad((query) => {
  if (query?.hz === '1000') {
    sampleHz.value = 1000
  }
})
let sampleTime = 0
let phase = 0
let lastTick = 0
let cyclePeak = 0
let cycleResidual = 0
let residual = 0
let finger: number | undefined
let origin = 0
let depthMm = 0
let maximum = 0
let trough = 0
let previousPress: number | undefined

interface FingerEvent {
  touches: { identifier: number, clientY: number }[]
  changedTouches: { identifier: number, clientY: number }[]
}

function finishPress(remaining: number) {
  if (maximum < 5) {
    return
  }
  lastPeak.value = maximum
  lastResidual.value = remaining
  count.value++
  if (previousPress !== undefined && elapsed > previousPress) {
    cadence.value = Math.round(60000 / (elapsed - previousPress))
  }
  previousPress = elapsed
  maximum = 0
  trough = 0
}

function cancelPress() {
  finger = undefined
  depthMm = 0
  maximum = 0
  trough = 0
}

function selectMode(depth: number, partial: boolean) {
  peak.value = depth
  incomplete.value = partial
}

function pause() {
  if (timer !== undefined) {
    clearInterval(timer)
    timer = undefined
  }
  if (manual.value) {
    cancelPress()
    previousPress = undefined
    cadence.value = 0
    if (running.value) {
      elapsed += Math.max(1, Date.now() - lastTick)
      monitor?.sample(elapsed, 0)
    }
  }
  monitor?.flush()
  running.value = false
}

function reset() {
  pause()
  resumeDemo = false
  started.value = false
  elapsed = 0
  sampleTime = 0
  phase = 0
  residual = 0
  cyclePeak = 0
  cycleResidual = 0
  lastPeak.value = 0
  lastResidual.value = 0
  count.value = 0
  seconds.value = 0
  monitor?.reset()
}

function switchInput() {
  reset()
  manual.value = !manual.value
}

function advanceSimulation(delta: number, phaseStep: number) {
  sampleTime += delta
  phase += delta * phaseStep
  const cycles = Math.floor(phase)
  phase -= cycles
  if (cycles) {
    count.value += cycles
    lastPeak.value = cycles > 1 ? peak.value : cyclePeak
    lastResidual.value = cycles > 1 ? (incomplete.value ? 12 : 0) : cycleResidual
    residual = lastResidual.value
    cyclePeak = peak.value
    cycleResidual = incomplete.value ? 12 : 0
  }
  if (phase >= 0.44) {
    residual = cycleResidual
  }
  const depth = phase < 0.88 ? residual + (cyclePeak - residual) * Math.sin(Math.PI * phase / 0.88) ** 2 : residual
  monitor?.sample(sampleTime, depth)
}

function toggle() {
  if (running.value) {
    pause()
    return
  }
  if (!monitor) {
    return
  }
  running.value = true
  if (!started.value) {
    cyclePeak = peak.value
    cycleResidual = incomplete.value ? 12 : 0
  }
  started.value = true
  lastTick = Date.now()
  timer = setInterval(tick, 16)
}

// 独立时钟按训练时间批量补齐采样，避免在微信 Canvas 绘制回调中执行采集循环。
function tick() {
  const now = Date.now()
  const delta = Math.max(0, now - lastTick)
  lastTick = now
  elapsed += delta
  const second = Math.floor(elapsed / 1000)
  if (second !== seconds.value) {
    seconds.value = second
  }
  if (manual.value) {
    if (finger === undefined && depthMm > 0) {
      depthMm = Math.max(0, depthMm - delta * 0.5)
      if (!depthMm) {
        finishPress(0)
      }
    }
    if (previousPress !== undefined && elapsed - previousPress > 2000) {
      previousPress = undefined
      cadence.value = 0
    }
    monitor?.sample(elapsed, depthMm)
    return
  }
  // 按固定时钟批量采集，长时间阻塞只补当前窗口。
  const samplePeriod = 1000 / sampleHz.value
  const phaseStep = rate.value / 60000
  const skip = elapsed - sampleTime - windowMs
  if (skip >= samplePeriod) {
    advanceSimulation(Math.floor(skip / samplePeriod) * samplePeriod, phaseStep)
  }
  while (sampleTime + samplePeriod <= elapsed) {
    advanceSimulation(samplePeriod, phaseStep)
  }
}

function beginPress(event: FingerEvent) {
  const touch = event.touches[0]
  if (!manual.value || !ready.value || !touch || finger !== undefined || (started.value && !running.value)) {
    return
  }
  if (!running.value) {
    toggle()
  }
  finishPress(depthMm)
  maximum = depthMm
  trough = depthMm
  finger = touch.identifier
  origin = touch.clientY - depthMm
}

function movePress(event: FingerEvent) {
  if (finger === undefined) {
    return
  }
  const touch = event.touches.find(item => item.identifier === finger)
  if (!touch) {
    return
  }
  depthMm = Math.min(80, Math.max(0, Math.round(touch.clientY - origin)))
  const now = Date.now()
  elapsed += Math.max(0, now - lastTick)
  lastTick = now
  monitor?.sample(elapsed, depthMm)
  // 反向移动至少 4 像素再判定下一次下压，避免手指抖动重复计数。
  if (maximum - trough >= 4 && depthMm - trough >= 4) {
    finishPress(trough)
  }
  if (depthMm >= maximum) {
    maximum = depthMm
    trough = depthMm
  }
  else {
    trough = Math.min(trough, depthMm)
  }
  if (!depthMm) {
    finishPress(0)
    maximum = 0
  }
}

function endPress(event: FingerEvent) {
  if (event.changedTouches.some(touch => touch.identifier === finger)) {
    finger = undefined
    if (maximum < 5) {
      cancelPress()
    }
  }
}

provideZRender((zr, chart, snapshot) => {
  attach(chart)
  const drawing = createCompressionMonitor(zr, started.value && snapshot instanceof Float64Array ? snapshot : undefined)
  drawing.resize(chart.getWidth(), chart.getHeight())
  monitor = drawing
  ready.value = true
  failed.value = false
  if (resumeDemo) {
    resumeDemo = false
    toggle()
  }
  return {
    resize: drawing.resize,
    setReducedDetail: drawing.setReducedDetail,
    snapshot() {
      if (started.value) {
        drawing.flush()
        return drawing.snapshot()
      }
    },
    dispose() {
      detach()
      // 只在同页更换渲染器后续播模拟。手动训练必须等用户重新按压。
      resumeDemo = running.value && !manual.value
      pause()
      drawing.dispose()
      monitor = undefined
      ready.value = false
    },
  }
})

function onCanvasError(error: Error) {
  recordError(error)
  failed.value = !canvas.value?.chart
  if (failed.value) {
    resumeDemo = false
  }
}

function retry() {
  failed.value = false
  void canvas.value?.init()
}

onHide(() => {
  resumeDemo = false
  pause()
})
onUnload(pause)
</script>

<template>
  <view class="training">
    <view class="heading">
      <text>胸外按压反馈</text>
      <text class="status">{{ manual ? '手动' : '模拟' }} · {{ running ? '运行中' : started ? '已暂停' : '待开始' }}</text>
    </view>
    <view class="monitor">
      <ECharts
        ref="canvas" autoresize init-on-visible :forward-events="[]"
        auto-recover adaptive :canvas-query-timeout="5000" @recovering="recordError" @error="onCanvasError"
      />
      <view
        v-if="manual && ready" class="press-zone" aria-label="按住胸廓向下拖动，松手回弹"
        @touchstart="beginPress" @touchmove.stop="movePress" @touchend="endPress" @touchcancel="cancelPress"
      />
      <view v-if="!ready" class="loading">
        <button v-if="failed" size="mini" @tap="retry">画布加载失败，重试</button>
        <text v-else>正在准备画布…</text>
      </view>
    </view>
    <ChartPerformance v-if="diagnostics" :report="report" :summary="summary" @copy="copyReport" />
    <view class="feedback">
      <view :class="{ warning: count && feedback !== '深度达标' }">
        <text>{{ feedback }}</text>峰值 {{ lastPeak }} mm
      </view>
      <view :class="{ warning: lastResidual > 0 }">
        <text>{{ !count ? '等待回弹' : lastResidual ? '回弹失败' : '完全回弹' }}</text>残留 {{ lastResidual }} mm
      </view>
    </view>
    <view class="readings">
      <text>成人模拟 · 目标 50–60 mm</text>
      <text>{{ clock }} · {{ count }} 次</text>
    </view>
    <view class="input-mode">
      <text>{{ inputLabel }} · {{ manual ? cadence || '—' : rate }} 次/分</text>
      <button @tap="switchInput">{{ manual ? '切回演示' : '手动练习' }}</button>
    </view>
    <view v-if="manual" class="guide">
      <text>按住左侧胸廓向下拖，松手自动回弹。</text>
      <text>回弹未完成就再次下压，可观察残留深度。切换模式会重置本轮。</text>
    </view>
    <view v-if="!manual" class="modes">
      <button :class="{ selected: !incomplete && peak < 50 }" @tap="selectMode(35, false)">深度不足</button>
      <button :class="{ selected: !incomplete && peak >= 50 && peak <= 60 }" @tap="selectMode(55, false)">深度达标</button>
      <button :class="{ selected: incomplete }" @tap="selectMode(55, true)">回弹失败</button>
    </view>
    <view v-if="!manual" class="settings">
      <view class="setting">
        <text>模拟深度</text>
        <button :disabled="peak <= 20" aria-label="减小模拟深度" @tap="peak -= 5">−</button>
        <text class="value">{{ peak }} mm</text>
        <button :disabled="peak >= 80" aria-label="增大模拟深度" @tap="peak += 5">+</button>
      </view>
      <view class="setting">
        <text>模拟频率</text>
        <button :disabled="rate <= 60" aria-label="降低模拟频率" @tap="rate -= 5">−</button>
        <text class="value">{{ rate }} 次/分</text>
        <button :disabled="rate >= 150" aria-label="提高模拟频率" @tap="rate += 5">+</button>
      </view>
    </view>
    <view class="actions">
      <button class="primary" :disabled="!ready" @tap="toggle">{{ running ? '暂停' : started ? '继续' : manual ? '开始练习' : '开始模拟' }}</button>
      <button class="reset" :disabled="!ready" @tap="reset">重置</button>
    </view>
    <text class="note">仅供模拟训练，手势位移不代表实际按压深度或力度。未连接传感器，不用于急救判断。</text>
  </view>
</template>

<style scoped>
.training {
  box-sizing: border-box;
  min-height: 100vh;
  padding: 28rpx;
  font-size: 28rpx;
  color: #1a253c;
  background: #f5f7fa;
}

.heading, .readings, .setting, .actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.heading {
  margin-bottom: 24rpx;
  font-size: 36rpx;
  font-weight: 600;
}

.status, .note, .readings {
  font-size: 24rpx;
  color: #526381;
}

.monitor {
  position: relative;
  height: 530rpx;
  min-height: 230px;
  max-height: 360px;
  overflow: hidden;
  background: #102638;
  border-radius: 20rpx;
}

.press-zone {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 39%;
}

.input-mode {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 12rpx;
}

.input-mode button {
  width: 190rpx;
  font-size: 26rpx;
  line-height: 76rpx;
}

.guide {
  padding: 24rpx;
  margin-top: 18rpx;
  line-height: 1.7;
  background: white;
  border-radius: 20rpx;
}

.guide text { display: block; }

.loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
}

.feedback, .modes {
  display: flex;
  gap: 12rpx;
  margin-top: 16rpx;
}

.feedback view {
  flex: 1;
  padding: 14rpx 0;
  font-size: 24rpx;
  color: #126854;
  text-align: center;
  background: #def5ed;
  border-radius: 16rpx;
}

.feedback .warning {
  color: #9a3412;
  background: #ffead9;
}

.feedback text {
  display: block;
  margin-bottom: 4rpx;
  font-size: 32rpx;
  font-weight: 600;
}

.readings { padding: 16rpx 0 0; }

.modes { margin-bottom: 16rpx; }

.settings {
  padding: 12rpx 24rpx;
  background: white;
  border-radius: 20rpx;
}
.setting { padding: 12rpx 0; }
.setting > text:first-child { flex: 1; }
.value { width: 190rpx; text-align: center; }

.training button {
  padding: 0;
  margin: 0;
  font-size: 32rpx;
  line-height: 88rpx;
  color: #354360;
  background: #edf1fa;
  border-radius: 16rpx;
}
.training button::after { border: none; }
.modes button { flex: 1; font-size: 26rpx; line-height: 80rpx; }
.modes .selected { color: white; background: #354360; }
.training button[disabled] { opacity: 0.45; }
.setting button { width: 88rpx; font-size: 40rpx; }
.actions { gap: 20rpx; margin: 28rpx 0 20rpx; }
.actions .primary { flex: 1; color: white; background: #405bc7; }
.reset { width: 200rpx; }
.note { display: block; line-height: 1.6; }
</style>
