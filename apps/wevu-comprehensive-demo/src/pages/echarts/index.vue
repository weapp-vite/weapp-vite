<script setup lang="ts">
import type { EChartsInstance } from '@wevu/echarts'
import { defineEChartsOptions, provideECharts } from '@wevu/echarts'
import ECharts from '@wevu/echarts/components/echarts'
import * as echarts from 'echarts/core'
import { computed, ref, useTemplateRef } from 'wevu'

definePageMeta({ layout: false })
provideECharts(echarts)

const values = ref([120, 200, 150, 80, 70, 110, 130])
const chart = useTemplateRef<EChartsInstance>('chart')
const ready = ref(false)
const failure = ref('')

function handleError(error: Error) {
  failure.value = error.message
}
const lastClicked = ref('')
const option = computed(() => defineEChartsOptions({
  grid: { left: 18, right: 18, top: 36, bottom: 24, containLabel: true },
  tooltip: { trigger: 'axis' },
  xAxis: { type: 'category', data: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  yAxis: { type: 'value' },
  series: [{ name: 'Visits', type: 'line', smooth: true, data: values.value }],
}))

const barOption = computed(() => defineEChartsOptions({
  grid: { containLabel: true },
  xAxis: { type: 'category', data: ['周一', '周二', '周三'] },
  yAxis: { type: 'value' },
  series: [{ type: 'bar', data: values.value.slice(0, 3) }],
}))

async function toggleBar() {
  if (ready.value) {
    chart.value?.dispose()
    ready.value = false
    return
  }
  failure.value = ''
  await chart.value?.init()
}

function onBarReady() {
  ready.value = true
}

function updateChart() {
  const next = values.value.map(() => Math.round(60 + Math.random() * 180))
  values.value = next
  chart.value?.setOption({ series: [{ data: next.slice(0, 3) }] })
}

function handleChartClick(event: unknown) {
  const payload = event as { name?: string }
  lastClicked.value = payload.name ?? '图表元素'
}
</script>

<template>
  <view class="page">
    <text class="page-title">ECharts</text>
    <view class="chart-frame">
      <ECharts :option="option" autoresize @click="handleChartClick" @error="handleError" />
    </view>
    <text v-if="lastClicked" class="chart-event">已点击：{{ lastClicked }}</text>
    <text v-if="failure">{{ failure }}</text>
    <button class="refresh" @tap="updateChart">更新数据</button>
    <button class="refresh" @tap="toggleBar">{{ ready ? '卸载柱状图' : '加载柱状图' }}</button>
    <view class="chart-frame">
      <ECharts ref="chart" :option="barOption" lazy-init manual-update autoresize @inited="onBarReady" @error="handleError" />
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

.refresh {
  margin-top: 24rpx;
}

.chart-event {
  display: block;
  margin-top: 16rpx;
  color: #516170;
}
</style>
