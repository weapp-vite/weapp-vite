<script setup lang="ts">
import { ref } from 'wevu'

const outer = ref(0)
const actions = ref(0)
const submits = ref(0)
function recordOuter() {
  outer.value += 1
}
function recordAction() {
  actions.value += 1
}
function recordSubmit() {
  submits.value += 1
}
</script>

<template>
  <view>
    <form @submit="recordSubmit">
      <view @click="recordOuter">
        <button id="normal" @click="recordAction">Normal</button>
        <button id="handled" @click.stop="recordAction">Handled</button>
        <button id="silent" form-type="submit" @click.stop>Silent</button>
      </view>
    </form>
    <text id="summary">{{ outer }}:{{ actions }}:{{ submits }}</text>
  </view>
</template>
