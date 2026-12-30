import type { ObjectDirective } from '@vue/runtime-core'
import type { HostNode } from './host'
import { setVisible } from './host'

export const vShow: ObjectDirective<HostNode> = {
  beforeMount: (node, binding) => setVisible(node, Boolean(binding.value)),
  updated: (node, binding) => setVisible(node, Boolean(binding.value)),
}
