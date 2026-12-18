<script setup lang="ts">
import type { EChartsPerformanceReport } from '@wevu/echarts/diagnostics'
import type { ChartDiagnosticsSummary } from './useChartDiagnostics'
import { computed } from 'wevu'

const props = defineProps<{ report?: EChartsPerformanceReport, summary?: ChartDiagnosticsSummary }>()
const emit = defineEmits<{ copy: [] }>()
const readings = computed(() => {
  const r = props.report
  return [
    { label: '绘制 FPS', value: r ? r.fps.toFixed(1) : '—' },
    { label: '帧间隔 P95', value: r?.frameP95Ms == null ? '—' : `${r.frameP95Ms.toFixed(0)} ms` },
    { label: '平均绘制', value: r?.averageRenderMs == null ? '—' : `${r.averageRenderMs.toFixed(1)} ms` },
  ]
})
const gaps = computed(() => {
  const r = props.report
  if (r?.maxFrameGapMs == null) {
    return ''
  }
  return `长帧 ${r.longFrames} 次 · 最大间隔 ${r.maxFrameGapMs.toFixed(0)} ms`
})
const memory = computed(() => {
  const r = props.report
  return r ? `${r.width} × ${r.height} · DPR ${r.pixelRatio.toFixed(2)} · 缓冲约 ${(r.estimatedBytes / 1048576).toFixed(2)} MiB` : '暂无绘制样本'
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
      <text v-else-if="report">{{ report.frames ? '每秒更新' : '静止' }}</text>
    </view>
    <view class="metrics">
      <view v-for="item in readings" :key="item.label">
        <text>{{ item.value }}</text>
        {{ item.label }}
      </view>
    </view>
    <text v-if="summary && summary.trend" class="detail">FPS 趋势 · {{ summary.trend }}</text>
    <text v-if="gaps" class="detail" :class="{ slow: report && report.longFrames }">{{ gaps }}</text>
    <text class="detail">{{ memory }}</text>
    <text v-if="group" class="detail">{{ group }}</text>
    <text v-if="summary && summary.errors" class="detail slow">异常记录 {{ summary.errors }} 条 · 最近一次 {{ summary.lastError }}</text>
    <view class="export">
      <text>不含图表数据和错误原文</text>
      <button size="mini" :disabled="!summary" @tap="emit('copy')">复制报告</button>
    </view>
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
.metrics,
.export {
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

.export {
  flex-wrap: wrap;
  align-items: center;
  margin-top: 12rpx;
}

.export button {
  margin: 0;
  color: #334eb4;
}
</style>
