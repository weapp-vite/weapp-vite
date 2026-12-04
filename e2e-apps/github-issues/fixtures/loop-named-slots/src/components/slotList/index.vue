<script setup lang="ts">
import { ref } from 'wevu'

defineOptions({ options: { multipleSlots: true } })
const list = ref(['a1', 'a2', 'a3', 'a4'])
</script>

<template>
  <view>
    <view v-for="item in list" :id="`outlet-${item}`" :key="item" :data-outlet="item">
      <slot :name="item" />
    </view>
  </view>
</template>
