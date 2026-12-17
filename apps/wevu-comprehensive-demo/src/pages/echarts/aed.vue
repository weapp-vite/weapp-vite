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
const rate = ref(110)
const count = ref(0)
const seconds = ref(0)
const clock = computed(() => `${String(Math.floor(seconds.value / 60)).padStart(2, '0')}:${String(seconds.value % 60).padStart(2, '0')}`)
let monitor: ReturnType<typeof createCompressionMonitor> | undefined
let timer: ReturnType<typeof setInterval> | undefined
let elapsed = 0
let phase = 0
let lastTick = 0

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
    }
    seconds.value = Math.floor(elapsed / 1000)
    const depth = phase < 0.88 ? peak.value * Math.sin(Math.PI * phase / 0.88) ** 2 : 0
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
    <view class="readings">
      <view>训练时长<text>{{ clock }}</text></view>
      <view>完整按压<text>{{ count }} 次</text></view>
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

.readings {
  padding: 26rpx 0;
  text-align: center;
}
.readings view { flex: 1; }
.readings view + view { border-left: 1px solid #d9e1eb; }

.readings text {
  display: block;
  margin-top: 6rpx;
  font-size: 40rpx;
  font-weight: 600;
  color: #1a253c;
}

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
.training button[disabled] { opacity: 0.45; }
.setting button { width: 88rpx; font-size: 40rpx; }
.actions { gap: 20rpx; margin: 28rpx 0 20rpx; }
.actions .primary { flex: 1; color: white; background: #405bc7; }
.reset { width: 200rpx; }
.note { display: block; line-height: 1.6; }
</style>
