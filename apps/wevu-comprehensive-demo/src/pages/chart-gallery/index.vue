<script setup lang="ts">
import { canvasEngine, provideECharts, provideEChartsOption } from '@wevu/echarts'
import ECharts from '@wevu/echarts/components/echarts'
import { computed, ref } from 'wevu'
import { chartNames, getExample } from './charts'

definePageMeta({ layout: false })
definePageJson({ navigationBarTitleText: 'ECharts 图表画廊' })

const active = ref(0)
const title = computed(() => getExample(active.value).title)
const failure = ref('')
const updateOptions = { notMerge: true }
provideECharts(canvasEngine)
provideEChartsOption('preview', () => ({
  animation: false,
  ...getExample(active.value).create(),
}))

function select(index: number) {
  failure.value = ''
  active.value = index
}

function onError(error: Error) {
  failure.value = error.message
}
</script>

<template>
  <view class="gallery">
    <view class="preview">
      <view class="heading">
        <text class="title">{{ title }}</text>
        <text class="counter">{{ active + 1 }} / {{ chartNames.length }}</text>
      </view>
      <view class="canvas-frame">
        <ECharts class="gallery-chart" option-key="preview" :update-options="updateOptions" :forward-events="[]" init-on-visible autoresize @error="onError" />
      </view>
      <text v-if="failure" class="failure">{{ failure }}</text>
    </view>
    <view class="choices">
      <button
        v-for="(name, index) in chartNames" :key="name"
        class="choice" :class="{ selected: active === index }" @tap="select(index)"
      >
        {{ name }}
      </button>
    </view>
  </view>
</template>

<style scoped>
.gallery {
  padding: 24rpx;
  color: #1a253c;
  background: #f5f7fa;
}

.preview {
  padding: 24rpx 12rpx 12rpx;
  background: #fff;
  border-radius: 20rpx;
}

.heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16rpx;
}

.title {
  font-size: 32rpx;
  font-weight: 600;
}

.counter {
  font-size: 24rpx;
  color: #526381;
}

.canvas-frame {
  width: 100%;
  height: 490rpx;
}

.choices {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12rpx;
  margin-top: 24rpx;
}

.choices .choice {
  width: 100%;
  padding: 0;
  margin: 0;
  font-size: 26rpx;
  font-weight: 500;
  line-height: 78rpx;
  color: #354360;
  background: #fff;
  border-radius: 12rpx;
}

.choices .selected {
  color: #fff;
  background: #405bc7;
}

.failure {
  color: #b42318;
}
</style>
