<script setup lang="ts">
import type { EChartsInstance } from '@wevu/echarts'
import ECharts from '@wevu/echarts/components/echarts'
import { provideEChartsLoader, provideEChartsOption } from '@wevu/echarts/injection'
import { ref, useTemplateRef } from 'wevu'
import { loadEngine } from './engine'

definePageMeta({ layout: false })
definePageJson({ navigationBarTitleText: '异步图表' })

const chart = useTemplateRef<EChartsInstance>('chart')
const state = ref<'idle' | 'loading' | 'ready' | 'failed'>('idle')
const loaded = ref(false)

provideEChartsLoader(async () => {
  const engine = await loadEngine()
  loaded.value = true
  return engine
})
provideEChartsOption(() => ({
  animation: false,
  series: [{
    type: 'pie' as const,
    radius: ['40%', '66%'],
    label: { formatter: '{b}\n{d}%' },
    data: [
      { name: '搜索', value: 48 },
      { name: '推荐', value: 32 },
      { name: '社群', value: 20 },
    ],
  }],
}))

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
  state.value = 'loading'
  void chart.value.init()
}
</script>

<template>
  <view class="page">
    <view class="title">访客来源</view>
    <view class="frame">
      <ECharts ref="chart" lazy-init :forward-events="[]" @inited="state = 'ready'" @error="onError" />
      <view v-if="state !== 'ready'" class="status">
        <text v-if="state === 'failed'">图表加载失败，请重试</text>
        <text v-else-if="state === 'loading'">正在加载图表…</text>
        <text v-else>{{ loaded ? '画布已释放，可复用已加载的引擎' : '点击下方按钮，从分包加载图表引擎' }}</text>
      </view>
    </view>
    <button type="primary" @tap="toggleChart">
      {{ state === 'ready' ? '释放画布' : state === 'loading' ? '取消初始化' : state === 'failed' ? '重新加载' : '加载图表' }}
    </button>
  </view>
</template>

<style scoped>
.page {
  padding: 32rpx;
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
