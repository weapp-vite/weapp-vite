<script setup lang="ts">
import type { A2uiInteraction, A2uiNode } from '@wevu/a2ui'
import { computed } from 'wevu'

const props = defineProps<{ node: A2uiNode }>()
const emit = defineEmits<{ (event: 'interaction', payload: A2uiInteraction): void }>()

defineComponentJson({
  usingComponents: {
    'a2ui-node': './index',
  },
})

const value = computed(() => String(props.node.props.value ?? ''))
const text = computed(() => String(props.node.props.text ?? ''))
const buttonLabel = computed(() => String(props.node.children[0]?.props.text ?? ''))

function input(event: WechatMiniprogram.Input) {
  emit('interaction', { type: 'input', nodeId: props.node.id, bindingName: 'value', value: event.detail.value })
}

function tap() {
  emit('interaction', { type: 'action', nodeId: props.node.id })
}
</script>

<template>
  <view v-if="props.node.type === 'Column'" :data-a2ui-node="props.node.componentId">
    <a2ui-node
      v-for="child in props.node.children"
      :key="child.id"
      :node="child"
      @interaction="emit('interaction', $event)"
    />
  </view>
  <input
    v-else-if="props.node.type === 'TextField'"
    :id="props.node.componentId"
    :value="value"
    @input="input"
  >
  <text v-else-if="props.node.type === 'Text'" :id="props.node.componentId">
    {{ text }}
  </text>
  <button v-else-if="props.node.type === 'Button'" :id="props.node.componentId" @tap="tap">
    {{ buttonLabel }}
  </button>
</template>
