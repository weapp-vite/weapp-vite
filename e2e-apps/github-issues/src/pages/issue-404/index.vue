<script setup lang="ts">
import { computed, effect, onMounted, onPageScroll, ref } from 'wevu'

definePageJson({
  navigationBarTitleText: 'issue-404',
})

const scrollLogs = ref<number[]>([])
const hasInstanceOnPageScroll = ref(false)
const fillerItems = Array.from({ length: 48 }, (_, index) => `issue404 filler ${index + 1}`)

const stableComputedInput = ref(0)
const stableComputedValue = computed(() => stableComputedInput.value > 0, { equals: Object.is })
let stableComputedConsumerRuns = 0
effect(() => {
  void stableComputedValue.value
  stableComputedConsumerRuns++
})

const nestedEffectEnabled = ref(true)
const nestedEffectSource = ref(0)
let nestedEffectParentRuns = 0
let nestedEffectChildRuns = 0
effect(() => {
  nestedEffectParentRuns++
  if (nestedEffectEnabled.value) {
    effect(() => {
      void nestedEffectSource.value
      nestedEffectChildRuns++
    })
  }
})

function syncPageHookState() {
  const pages = getCurrentPages()
  const page = pages[pages.length - 1] as { onPageScroll?: unknown } | undefined
  hasInstanceOnPageScroll.value = typeof page?.onPageScroll === 'function'
}

onMounted(() => {
  syncPageHookState()
})

onPageScroll((event) => {
  syncPageHookState()
  scrollLogs.value = [...scrollLogs.value.slice(-5), Number(event?.scrollTop ?? -1)]
})

const latestScrollTop = computed(() => scrollLogs.value[scrollLogs.value.length - 1] ?? -1)

function _runE2E(action?: 'scroll' | 'stable-computed' | 'cleanup-nested') {
  syncPageHookState()
  if (action === 'scroll') {
    const pages = getCurrentPages()
    const page = pages[pages.length - 1] as { onPageScroll?: (event: { scrollTop: number }) => void } | undefined
    page?.onPageScroll?.({ scrollTop: 960 })
  }
  if (action === 'stable-computed') {
    stableComputedInput.value = 1
    stableComputedInput.value = 2
  }
  if (action === 'cleanup-nested') {
    nestedEffectEnabled.value = false
    nestedEffectSource.value++
  }
  return {
    hasInstanceOnPageScroll: hasInstanceOnPageScroll.value,
    latestScrollTop: latestScrollTop.value,
    scrollLogs: [...scrollLogs.value],
    reactivity: {
      stableComputedValue: stableComputedValue.value,
      stableComputedConsumerRuns,
      nestedEffectParentRuns,
      nestedEffectChildRuns,
    },
  }
}

defineExpose({
  _runE2E,
})
</script>

<template>
  <view class="issue404-page">
    <text class="issue404-title">issue-404 onPageScroll bridge</text>
    <text class="issue404-hook-state">has instance onPageScroll: {{ hasInstanceOnPageScroll ? 'yes' : 'no' }}</text>
    <text class="issue404-scroll-top">latest scrollTop: {{ latestScrollTop }}</text>
    <text id="issue404-stable-computed">stable computed: {{ stableComputedValue ? 'true' : 'false' }}</text>
    <text id="issue404-nested-effects">nested effects: parent {{ nestedEffectParentRuns }}, child {{ nestedEffectChildRuns }}</text>
    <view
      v-for="item in fillerItems"
      :key="item"
      class="issue404-filler"
    >
      {{ item }}
    </view>
  </view>
</template>

<style scoped>
.issue404-page {
  padding: 32rpx;
}

.issue404-title,
.issue404-hook-state,
.issue404-scroll-top {
  display: block;
  margin-bottom: 24rpx;
}

.issue404-filler {
  height: 120rpx;
}
</style>
