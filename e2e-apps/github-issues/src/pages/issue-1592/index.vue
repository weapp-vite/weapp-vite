<script setup lang="ts">
</script>

<template>
  <view v-for="n in 4" :key="n" :class="n === 3 ? 'gap' : ''">{{ n }}</view>
</template>
