<script setup lang="ts">
import { ref } from 'wevu'
import SlotList from '../../components/slotList/index.vue'

const list = ref(['a1', 'a2', 'a3', 'a4'])

function reorder() {
  list.value = ['a4', 'a2', 'a1']
}

function clear() {
  list.value = []
}
</script>

<template>
  <SlotList id="slot-outlets">
    <template v-for="item1 in list" :key="item1" #[item1]>
      <view :data-slot="item1">{{ item1 }}</view>
    </template>
  </SlotList>
  <button id="reorder" @tap="reorder">Reorder and remove</button>
  <button id="clear" @tap="clear">Clear</button>
</template>
