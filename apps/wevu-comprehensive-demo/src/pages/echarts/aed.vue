<script setup lang="ts">
import type { EChartsInstance } from '@wevu/echarts'
import ECharts from '@wevu/echarts/components/echarts'
import { canvasEngine, registerEChartsModules } from '@wevu/echarts/core'
import { provideECharts, provideZRender } from '@wevu/echarts/injection'
import { CanvasRenderer } from 'echarts/renderers'
import { computed, onHide, onUnload, ref, useTemplateRef } from 'wevu'
import { createCompressionMonitor } from './compression'

definePageMeta({ layout: false })
definePageJson({ navigationBarTitleText: 'AED 按压训练' })

registerEChartsModules([CanvasRenderer])
provideECharts(canvasEngine)
const canvas = useTemplateRef<EChartsInstance>('canvas')
const ready = ref(false)
const failed = ref(false)
const running = ref(false)
const started = ref(false)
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
let phase = 0
let lastTick = 0
let cyclePeak = 0
let cycleResidual = 0
let residual = 0

function selectMode(depth: number, partial: boolean) {
  peak.value = depth
  incomplete.value = partial
}

function pause() {
  if (timer !== undefined) {
    clearInterval(timer)
    timer = undefined
  }
  running.value = false
}

function reset() {
  pause()
  started.value = false
  elapsed = 0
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
  timer = setInterval(() => {
    const now = Date.now()
    const delta = Math.max(0, now - lastTick)
    lastTick = now
    elapsed += delta
    phase += delta * rate.value / 60000
    const cycles = Math.floor(phase)
    phase -= cycles
    if (cycles) {
      count.value += cycles
      lastPeak.value = cyclePeak
      lastResidual.value = cycleResidual
      residual = cycleResidual
      cyclePeak = peak.value
      cycleResidual = incomplete.value ? 12 : 0
    }
    seconds.value = Math.floor(elapsed / 1000)
    if (phase >= 0.44) {
      residual = cycleResidual
    }
    const depth = phase < 0.88 ? residual + (cyclePeak - residual) * Math.sin(Math.PI * phase / 0.88) ** 2 : residual
    monitor?.sample(elapsed, depth)
  }, 40)
}

provideZRender((zr, chart) => {
  const drawing = createCompressionMonitor(zr)
  drawing.resize(chart.getWidth(), chart.getHeight())
  monitor = drawing
  ready.value = true
  failed.value = false
  return {
    resize: drawing.resize,
    dispose() {
      pause()
      drawing.dispose()
      monitor = undefined
      ready.value = false
    },
  }
})

function retry() {
  failed.value = false
  void canvas.value?.init()
}

onHide(pause)
onUnload(pause)
</script>

<template>
  <view class="training">
    <view class="heading">
      <text>胸外按压反馈</text>
      <text class="status">模拟 · {{ running ? '运行中' : started ? '已暂停' : '待开始' }}</text>
    </view>
    <view class="monitor">
      <ECharts
        ref="canvas" autoresize init-on-visible :forward-events="[]"
        :canvas-query-timeout="5000" @error="failed = true"
      />
      <view v-if="!ready" class="loading">
        <button v-if="failed" size="mini" @tap="retry">画布加载失败，重试</button>
        <text v-else>正在准备画布…</text>
      </view>
    </view>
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
    <view class="modes">
      <button :class="{ selected: !incomplete && peak < 50 }" @tap="selectMode(35, false)">深度不足</button>
      <button :class="{ selected: !incomplete && peak >= 50 && peak <= 60 }" @tap="selectMode(55, false)">深度达标</button>
      <button :class="{ selected: incomplete }" @tap="selectMode(55, true)">回弹失败</button>
    </view>
    <view class="settings">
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
      <button class="primary" :disabled="!ready" @tap="toggle">{{ running ? '暂停' : started ? '继续模拟' : '开始模拟' }}</button>
      <button class="reset" :disabled="!ready" @tap="reset">重置</button>
    </view>
    <text class="note">仅用于训练演示，未连接传感器。屏幕数据不用于实际急救或除颤判断。</text>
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
