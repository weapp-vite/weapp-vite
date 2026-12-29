<script setup lang="ts">
import { ref } from 'wevu'

const count = ref(4)
const captured = ref('')
function capture(n: number, index: number) {
  captured.value = `${n}:${index}`
}
function resize(value: number) {
  count.value = value
}
</script>

<template>
  <view id="ranges">
    <view id="count">{{ count }}</view>
    <view
      v-for="(cell, i) in count"
      :id="`cell-${i}`"
      :key="cell"
      class="cell"
      :class="{ gap: cell === 3 }"
      @tap="capture(cell, i)"
    >
      {{ cell }}:{{ i }}:{{ cell <= 2 || cell === 4 ? '█' : '×' }}
    </view>
    <view id="captured">{{ captured }}</view>
    <button id="two" @tap="resize(2)">2</button>
    <button id="zero" @tap="resize(0)">0</button>
    <button id="four" @tap="resize(4)">4</button>
    <view v-for="n in Number(count)" :key="`key-${n}`" class="expression">{{ n }}</view>
    <view v-for="n in 2.5" :key="n" class="invalid">{{ n }}</view>
    <view v-for="n in -1" :key="n" class="invalid">{{ n }}</view>
    <view v-for="n in Number('NaN')" :key="n" class="invalid">{{ n }}</view>
    <view v-for="n in Number('Infinity')" :key="n" class="invalid">{{ n }}</view>
    <view v-for="n in Number('-Infinity')" :key="n" class="invalid">{{ n }}</view>
    <view wx:for="{{4}}" wx:key="*this" class="native">{{ item }}</view>
  </view>
</template>
