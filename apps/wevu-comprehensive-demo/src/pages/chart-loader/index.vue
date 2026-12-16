<script setup lang="ts">
import type { EChartsInstance } from '@wevu/echarts'
import ECharts from '@wevu/echarts/components/echarts'
import { provideEChartsBundle } from '@wevu/echarts/injection'
import { ref, useTemplateRef } from 'wevu'
import { loadCharts } from './engine'

definePageMeta({ layout: false })
definePageJson({ navigationBarTitleText: '异步图表' })

const chart = useTemplateRef<EChartsInstance>('chart')
const bars = ref(false)
const state = ref<'idle' | 'loading' | 'ready' | 'failed'>('idle')
const engineState = ref<'idle' | 'loading' | 'ready' | 'failed' | 'timeout'>('idle')

const preload = provideEChartsBundle(loadCharts, {
  sources: charts => charts.createVisitorOption(false),
  ranking: charts => charts.createVisitorOption(true),
}, { timeout: 15000 })

async function prepareEngine() {
  if (engineState.value === 'ready' || engineState.value === 'loading') {
    return
  }
  if (state.value === 'failed') {
    state.value = 'idle'
  }
  engineState.value = 'loading'
  try {
    await preload()
    engineState.value = 'ready'
  }
  catch (error) {
    engineState.value = error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'failed'
  }
}

function onError() {
  if (state.value === 'loading') {
    state.value = 'failed'
  }
}

function toggleChart() {
  if (!chart.value) {
    return
  }
  if (state.value === 'ready' || state.value === 'loading') {
    chart.value.dispose()
    state.value = 'idle'
    return
  }
  void prepareEngine()
  state.value = 'loading'
  void chart.value.init()
}
</script>

<template>
  <view class="page">
    <view class="title">访客来源</view>
    <view class="frame">
      <ECharts
        ref="chart" :option-key="bars ? 'ranking' : 'sources'" lazy-init shallow-update
        :forward-events="[]"
        @inited="state = 'ready'" @error="onError"
      />
      <view v-if="state !== 'ready'" class="status">
        <text v-if="engineState === 'loading'">{{ state === 'loading' ? '正在加载分包引擎…' : '正在预加载引擎，不创建画布' }}</text>
        <text v-else-if="engineState === 'timeout'">分包加载超时，请重试</text>
        <text v-else-if="engineState === 'failed'">分包加载失败，请重试</text>
        <text v-else-if="state === 'failed'">画布初始化失败，请重试</text>
        <text v-else-if="state === 'loading'">正在绘制图表…</text>
        <text v-else>{{ engineState === 'ready' ? '引擎已就绪，点击加载图表即可绘制' : '可直接加载图表，也可先预加载引擎' }}</text>
      </view>
    </view>
    <button type="primary" @tap="toggleChart">
      {{ state === 'ready' ? '释放画布' : state === 'loading' ? '取消初始化' : state === 'failed' ? '重新加载' : '加载图表' }}
    </button>
    <button
      v-if="engineState !== 'ready' && state !== 'loading'" class="preload"
      :disabled="engineState === 'loading'" :loading="engineState === 'loading'" @tap="prepareEngine"
    >
      {{ engineState === 'failed' || engineState === 'timeout' ? '重试预加载' : '仅预加载引擎' }}
    </button>
    <button v-if="engineState === 'ready' && state !== 'loading'" class="preload" @tap="bars = !bars">
      {{ bars ? '切换为环形图' : '切换为柱状图' }}
    </button>
  </view>
</template>

<style scoped>
.page {
  padding: 32rpx;
}

.preload {
  margin-top: 20rpx;
}

.title {
  font-size: 36rpx;
  font-weight: 600;
}

.frame {
  position: relative;
  height: 520rpx;
  margin: 24rpx 0;
  background: #fff;
  border-radius: 16rpx;
}

.status {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28rpx;
  color: #526381;
}
</style>
