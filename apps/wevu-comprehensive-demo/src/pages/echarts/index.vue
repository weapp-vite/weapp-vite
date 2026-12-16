<script setup lang="ts">
import type { EChartsInstance } from '@wevu/echarts'
import { defineEChartsOptions, provideECharts, provideEChartsOption } from '@wevu/echarts'
import ECharts from '@wevu/echarts/components/echarts'
import * as echarts from 'echarts/core'
import { computed, ref, useTemplateRef } from 'wevu'

definePageMeta({ layout: false })
provideECharts(echarts)

const values = ref([120, 200, 150, 80, 70, 110, 130])
const chart = useTemplateRef<EChartsInstance>('chart')
const ready = ref(false)
const legacy = ref(false)
const initializing = ref(false)
const failure = ref('')

function handleError(error: Error) {
  failure.value = error.message
}
const lastClicked = ref('')
const compare = ref(false)
const previousWeek = [80, 160, 110, 130, 120, 90, 170]
const option = computed(() => defineEChartsOptions({
  grid: { left: 18, right: 18, top: 36, bottom: 24, containLabel: true },
  tooltip: { trigger: 'axis' },
  xAxis: { type: 'category', data: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  yAxis: { type: 'value' },
  series: [
    { id: 'current', name: '本周', type: 'line', smooth: true, data: values.value },
    ...(compare.value
      ? [{ id: 'previous', name: '上周', type: 'line' as const, smooth: true, data: previousWeek }]
      : []),
  ],
}))

const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
provideEChartsOption('first-three-days', () => defineEChartsOptions({
  grid: { containLabel: true },
  xAxis: { type: 'category', data: weekdays.slice(0, 3) },
  yAxis: { type: 'value' },
  series: [{ type: 'bar', data: values.value.slice(0, 3) }],
}))

provideEChartsOption('weekly-share', () => defineEChartsOptions({
  tooltip: { trigger: 'item' },
  series: [{
    type: 'pie',
    radius: ['32%', '54%'],
    label: {
      formatter: ({ name, percent }) => `${name}\n${percent}%`,
    },
    data: values.value.map((value, index) => ({
      name: weekdays[index],
      value,
    })),
  }],
}))

async function toggleBar() {
  if (ready.value) {
    chart.value?.dispose()
    ready.value = false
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

function onBarReady() {
  ready.value = true
}

function updateChart() {
  const next = values.value.map(() => Math.round(60 + Math.random() * 180))
  values.value = next
  if (ready.value) {
    chart.value?.setOption({ series: [{ data: next.slice(0, 3) }] })
  }
}

function handleChartClick(event: unknown) {
  const payload = event as { name?: string }
  lastClicked.value = payload.name ?? '图表元素'
}
</script>

<template>
  <view class="page">
    <text class="page-title">每周访问趋势</text>
    <text class="chart-mode">折线图 · 随数据自动更新</text>
    <view class="chart-frame">
      <ECharts :option="option" autoresize @click="handleChartClick" @error="handleError" />
    </view>
    <text v-if="lastClicked" class="chart-event">已点击：{{ lastClicked }}</text>
    <text v-if="failure">{{ failure }}</text>
    <view class="actions">
      <button @tap="updateChart">更新数据</button>
      <button @tap="compare = !compare">{{ compare ? '隐藏上周' : '对比上周' }}</button>
    </view>
    <text class="chart-mode">前三天访问量 · 手动加载与释放画布</text>
    <view class="actions">
      <button :disabled="initializing" @tap="toggleBar">{{ ready ? '卸载柱状图' : '加载柱状图' }}</button>
      <button :disabled="ready || initializing" @tap="legacy = !legacy">{{ legacy ? '旧版画布' : 'Canvas 2D' }}</button>
    </view>
    <view class="chart-frame">
      <ECharts
        ref="chart" option-key="first-three-days" :canvas-type="legacy ? 'legacy' : '2d'"
        lazy-init manual-update autoresize @inited="onBarReady" @error="handleError"
      />
    </view>
    <text class="chart-mode">每周访问占比 · 首次进入可视区时加载</text>
    <view class="chart-frame">
      <ECharts class="weekly-share" option-key="weekly-share" init-on-visible autoresize @error="handleError" />
    </view>
  </view>
</template>

<style scoped>
.page {
  padding: 32rpx;
}

.page-title {
  display: block;
  margin-bottom: 24rpx;
  font-size: 36rpx;
  font-weight: 600;
}

.chart-frame {
  width: 100%;
  height: 520rpx;
  background: #fff;
  border-radius: 8rpx;
}

.actions {
  display: flex;
  gap: 16rpx;
  margin-top: 24rpx;
}

.actions button {
  flex: 1;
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
