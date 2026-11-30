<script setup lang="ts">
import type { A2uiActionMessage, A2uiInteraction, A2uiSurfaceView } from '@wevu/a2ui'
import { createFixtureSession } from '@fixture/session'
import { computed, onUnload, shallowRef } from 'wevu'
import { CATALOG_ID } from '../../catalog'
import A2uiNode from '../../components/a2ui-node/index.vue'

definePageJson({
  usingComponents: {
    'a2ui-node': '/components/a2ui-node/index',
  },
})

const surfaceId = 'size-smoke'
const surfaces = shallowRef<A2uiSurfaceView[]>([])
const actions = shallowRef<A2uiActionMessage[]>([])
const rejected = shallowRef(false)
const receipt = computed(() => JSON.stringify(actions.value))
const session = createFixtureSession({
  onSurfaces(next) {
    surfaces.value = next
  },
  onAction(message) {
    actions.value = [...actions.value, message]
  },
})

session.receive({
  version: '1.0',
  createSurface: {
    surfaceId,
    catalogId: CATALOG_ID,
    dataModel: { name: 'Initial name' },
    components: [
      { id: 'root', component: 'Column', children: ['name', 'preview', 'save'] },
      { id: 'name', component: 'TextField', label: 'Name', value: { '@path': '/name' } },
      { id: 'preview', component: 'Text', text: { '@path': '/name' } },
      {
        id: 'save',
        component: 'Button',
        child: 'saveLabel',
        action: { event: { name: 'saveName', context: { name: { '@path': '/name' } } } },
      },
      { id: 'saveLabel', component: 'Text', text: 'Save' },
    ],
  },
})

function interact(event: A2uiInteraction) {
  return session.interact(surfaceId, event)
}

function rejectInvalid() {
  try {
    session.receive({
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [{ id: 'broken', component: 'Text', text: 42 }],
      },
    })
  }
  catch {
    rejected.value = true
  }
}

onUnload(() => session.dispose())
</script>

<template>
  <A2uiNode
    v-for="surface in surfaces"
    :key="surface.id"
    :node="surface.root"
    @interaction="interact"
  />
  <button id="reject-invalid" @tap="rejectInvalid">
    Reject invalid
  </button>
  <text id="invalid-result">
    {{ rejected ? 'rejected' : 'pending' }}
  </text>
  <text id="action-receipt">
    {{ receipt }}
  </text>
</template>
