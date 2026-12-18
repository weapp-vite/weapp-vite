<script setup lang="ts">
import type { EChartsPerformanceReport } from '@wevu/echarts/diagnostics'
import { computed } from 'wevu'

const props = defineProps<{ report?: EChartsPerformanceReport }>()
const readings = computed(() => {
  const r = props.report
  return [
    { label: '绘制 FPS', value: r ? r.fps.toFixed(1) : '—' },
    { label: '帧间隔 P95', value: r?.frameP95Ms == null ? '—' : `${r.frameP95Ms.toFixed(0)} ms` },
    { label: '平均绘制', value: r?.averageRenderMs == null ? '—' : `${r.averageRenderMs.toFixed(1)} ms` },
  ]
})
const memory = computed(() => {
  const r = props.report
  return r ? `${r.width} × ${r.height} · DPR ${r.pixelRatio.toFixed(2)} · 缓冲约 ${(r.estimatedBytes / 1048576).toFixed(2)} MiB` : '正在采样…'
})
const group = computed(() => {
  const b = props.report?.budget
  return b ? `共享预算 · ${b.activeCount} 个实例 · 预留 ${(b.usedPixels / 10000).toFixed(1)} 万像素` : ''
})
</script>

<template>
  <view class="performance">
    <view class="header">
      <text>主图诊断</text>
      <text v-if="report && report.slowRenders" class="slow">慢绘制 {{ report.slowRenders }} 次</text>
      <text v-else>{{ report && !report.frames ? '静止' : '每秒更新' }}</text>
    </view>
    <view class="metrics">
      <view v-for="item in readings" :key="item.label">
        <text>{{ item.value }}</text>
        {{ item.label }}
      </view>
    </view>
    <text class="detail">{{ memory }}</text>
    <text v-if="group" class="detail">{{ group }}</text>
  </view>
</template>

<style scoped>
.performance {
  padding: 20rpx 24rpx;
  margin: 20rpx 0;
  font-size: 24rpx;
  font-variant-numeric: tabular-nums;
  line-height: 1.55;
  color: #526381;
  background: #fff;
  border-radius: 16rpx;
}

.header,
.metrics {
  display: flex;
  justify-content: space-between;
}

.header text:first-child {
  font-weight: 600;
  color: #1a253c;
}

.slow {
  color: #aa460c;
}

.metrics {
  margin: 12rpx 0;
}

.metrics text {
  display: block;
  font-size: 32rpx;
  font-weight: 600;
  color: #334eb4;
}

.detail {
  display: block;
}
</style>
