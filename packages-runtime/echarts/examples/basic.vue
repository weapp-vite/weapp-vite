<script setup lang="ts">
import { defineEChartsOptions, provideECharts } from '@wevu/echarts'
import ECharts from '@wevu/echarts/components/echarts'
import * as echarts from 'echarts/core'

provideECharts(echarts)

const option = defineEChartsOptions({
  grid: { containLabel: true },
  tooltip: {},
  xAxis: { type: 'category', data: ['Mon', 'Tue', 'Wed'] },
  yAxis: { type: 'value' },
  series: [{ type: 'line', data: [120, 200, 150] }],
})
</script>

<template>
  <view class="chart-frame">
    <ECharts :option="option" autoresize />
  </view>
</template>

<style scoped>
.chart-frame {
  display: block;
  width: 100%;
  height: 480rpx;
}
</style>
