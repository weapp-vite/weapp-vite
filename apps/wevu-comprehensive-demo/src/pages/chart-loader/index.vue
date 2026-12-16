<script setup lang="ts">
import type { EChartsEvents, EChartsInstance } from '@wevu/echarts'
import type { VisitorChannel } from '../echarts/lazy'
import ECharts from '@wevu/echarts/components/echarts'
import { provideEChartsBundle } from '@wevu/echarts/injection'
import { computed, ref, useTemplateRef } from 'wevu'
import { loadCharts } from './engine'

definePageMeta({ layout: false })
definePageJson({ navigationBarTitleText: '异步图表' })

const chart = useTemplateRef<EChartsInstance>('chart')
const previousChart = useTemplateRef<EChartsInstance>('previousChart')
type ChartState = 'idle' | 'loading' | 'ready' | 'failed'
const state = ref<ChartState>('idle')
const engineState = ref<'idle' | 'loading' | 'ready' | 'failed' | 'timeout'>('idle')
const previousState = ref<ChartState>('idle')
const bars = ref(false)
const selected = ref<VisitorChannel>()
const summary = computed(() => {
  const channel = selected.value
  if (!channel) {
    return '轻触图表查看来源占比，再次点击取消'
  }
  const { name, current, previous } = channel
  if (previousState.value !== 'ready') {
    return `${name} · 本周 ${current}%`
  }
  if (state.value !== 'ready') {
    return `${name} · 上周 ${previous}%`
  }
  const delta = current - previous
  const change = delta === 0 ? '持平' : `${delta > 0 ? '+' : ''}${delta} 个百分点`
  return `${name} · 本周 ${current}% / 上周 ${previous}% · ${change}`
})

function selectChannel(event: EChartsEvents['click']) {
  if (event.componentType !== 'series') {
    return
  }
  const { name, current, previous } = event.data as VisitorChannel
  selected.value = selected.value?.name === name ? undefined : { name, current, previous }
}

const preload = provideEChartsBundle(loadCharts, {
  sources: charts => charts.createVisitorOption(false, 'current', selected.value?.name),
  ranking: charts => charts.createVisitorOption(true, 'current', selected.value?.name),
  previousSources: charts => charts.createVisitorOption(false, 'previous', selected.value?.name),
  previousRanking: charts => charts.createVisitorOption(true, 'previous', selected.value?.name),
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

function onError(previous: boolean) {
  const target = previous ? previousState : state
  if (target.value === 'loading') {
    target.value = 'failed'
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

function toggleComparison() {
  if (previousState.value !== 'idle') {
    previousState.value = 'idle'
    return
  }
  if (state.value === 'idle' || state.value === 'failed') {
    toggleChart()
  }
  previousState.value = 'loading'
}

function retryPrevious() {
  if (previousState.value === 'failed' && previousChart.value) {
    void prepareEngine()
    previousState.value = 'loading'
    void previousChart.value.init()
  }
}
</script>

<template>
  <view class="page">
    <view class="title">本周访客来源</view>
    <view class="frame">
      <ECharts
        ref="chart" :option-key="bars ? 'ranking' : 'sources'" lazy-init shallow-update
        :forward-events="['click']" :canvas-query-timeout="5000"
        @click="selectChannel" @inited="state = 'ready'" @error="onError(false)"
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
    <view v-if="state === 'ready' || previousState === 'ready'" class="summary">
      {{ summary }}
    </view>
    <button type="primary" @tap="toggleChart">
      {{ state === 'ready' ? '释放本周画布' : state === 'loading' ? '取消本周初始化' : state === 'failed' ? '重新加载本周' : '加载本周图表' }}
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
    <button class="preload compare" @tap="toggleComparison">
      {{ previousState === 'idle' ? '对比上周' : '关闭上周图表' }}
    </button>
    <view v-if="previousState !== 'idle'" class="comparison">
      <view class="title">上周访客来源</view>
      <view class="frame">
        <ECharts
          ref="previousChart" class="previous-chart" :option-key="bars ? 'previousRanking' : 'previousSources'"
          shallow-update :forward-events="['click']" :canvas-query-timeout="5000"
          @click="selectChannel" @inited="previousState = 'ready'" @error="onError(true)"
        />
        <view v-if="previousState !== 'ready'" class="status">
          <button v-if="previousState === 'failed'" size="mini" @tap="retryPrevious">上周图表加载失败，点击重试</button>
          <text v-else>正在加载上周图表…</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.page {
  padding: 32rpx;
}

.preload {
  margin-top: 20rpx;
}

.comparison {
  padding-bottom: 24rpx;
  margin-top: 36rpx;
}

.summary {
  margin-bottom: 20rpx;
  font-size: 26rpx;
  line-height: 1.5;
  color: #354360;
  text-align: center;
}

.title {
  font-size: 36rpx;
  font-weight: 600;
}

.frame {
  position: relative;
  height: 400rpx;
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
