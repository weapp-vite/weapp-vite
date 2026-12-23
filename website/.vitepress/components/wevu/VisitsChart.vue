<script setup lang="ts">
import { computed, useId } from 'vue'

const { visits, period } = defineProps<{ visits: number[], period: string }>()
const fill = useId()
const points = computed(() => visits.map((value, index) => ({ x: 22 + index * 43, y: 143 - value * 0.43 })))
const line = computed(() => points.value.map(({ x, y }, index, all) => index
  ? `C${x - 25} ${all[index - 1]!.y},${x - 19} ${y},${x} ${y}`
  : `M${x} ${y}`).join(' '))
</script>

<template>
  <svg viewBox="0 0 302 160" role="img" :aria-label="`${period}访问量：${visits.join('、')}`">
    <defs>
      <linearGradient :id="fill" x1="0" x2="0" y1="0" y2="1">
        <stop stop-color="#25b88e" stop-opacity=".45" />
        <stop offset="1" stop-color="#25b88e" stop-opacity="0" />
      </linearGradient>
    </defs>
    <g fill="#16574b">
      <text x="21" y="28" font-size="11">{{ period }}访问量</text>
      <text x="20" y="57" font-size="27" font-weight="700">{{ visits.reduce((a, b) => a + b, 0) }}</text>
    </g>
    <path d="M22 78h258M22 109h258M22 141h258" stroke="#b7ded0" stroke-dasharray="3 4" />
    <path :d="`${line} V142H22Z`" :fill="`url(#${fill})`" />
    <path :d="line" fill="none" stroke="#088468" stroke-width="2.8" />
    <g v-for="({ x, y }, index) in points" :key="x">
      <circle :cx="x" :cy="y" r="3.7" fill="white" stroke="#088468" stroke-width="2" />
      <text :x="x" y="154" font-size="9" fill="#386e60" text-anchor="middle">{{ '一二三四五六日'[index] }}</text>
    </g>
    <g :transform="`translate(257 ${points[6]!.y - 30})`">
      <rect rx="6" width="43" height="20" fill="#075844" />
      <text x="21" y="14" fill="white" font-size="11" text-anchor="middle">{{ visits[6] }}</text>
    </g>
  </svg>
</template>

<style scoped>
svg {
  width: 100%;
  height: 94%;
  font-variant-numeric: tabular-nums;
}
</style>
