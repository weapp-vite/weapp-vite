<script setup lang="ts">
import type { EChartsInstance } from '@wevu/echarts'
import { defineEChartsOptions, ECharts } from '@wevu/echarts'
import { ref, shallowRef } from 'wevu'

const values = ref([120, 200, 150, 80, 70, 110, 130])
const chart = shallowRef<EChartsInstance | null>(null)
const lastClicked = ref('')
const option = defineEChartsOptions({
  grid: { left: 18, right: 18, top: 36, bottom: 24, containLabel: true },
  tooltip: { trigger: 'axis' },
  xAxis: { type: 'category', data: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  yAxis: { type: 'value' },
  series: [{ name: 'Visits', type: 'line', smooth: true, data: values.value }],
})

function updateChart() {
  const next = values.value.map(() => Math.round(60 + Math.random() * 180))
  values.value = next
  chart.value?.setOption({ series: [{ data: next }] })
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
      <ECharts ref="chart" :option="option" autoresize @click="handleChartClick" />
    </view>
    <text v-if="lastClicked" class="chart-event">已点击：{{ lastClicked }}</text>
    <button class="refresh" @tap="updateChart">更新数据</button>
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
