<script setup lang="ts">
import { computed } from 'vue'
import cloud from '../../../../packages-runtime/bloub/components/bloub/bloub/cloud-plush.png'
import ghost from '../../../../packages-runtime/bloub/components/bloub/bloub/ghost-plush.png'
import octopus from '../../../../packages-runtime/bloub/components/bloub/bloub/octopus-plush.png'
import GraphicsScene from './GraphicsScene.vue'
import VisitsChart from './VisitsChart.vue'

const { name, selection, compact } = defineProps<{
  name: 'echarts' | 'pixijs' | 'a2ui' | 'bloub'
  selection?: number
  compact?: boolean
}>()
const point = defineModel<{ x: number, y: number }>('point')
const visits = [
  [46, 84, 63, 129, 105, 157, 182],
  [108, 78, 155, 117, 178, 136, 212],
]
const series = computed(() => visits[selection ? 1 : 0]!)
const status = computed(() => ['等待发货', '运输中', '已签收'][selection ?? 0])
const phase = computed(() => ['idle', 'thinking', 'replying'][selection ?? 0])
</script>

<template>
  <div class="visual" :class="[name, { compact }]" :aria-hidden="compact || undefined">
    <span v-if="!compact" class="label">交互示意</span>
    <VisitsChart v-if="name === 'echarts'" :visits="series" :period="selection ? '上周' : '本周'" />
    <GraphicsScene v-else-if="name === 'pixijs'" v-model:point="point" :compact="compact" />
    <div v-else-if="name === 'a2ui'" class="receipt">
      <svg width="40" height="40" viewBox="0 0 32 32" stroke="#ad5b28" fill="none" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 9l13-6 13 6v14l-13 6-13-6zM3 9l13 6 13-6M16 15v14M10 6l13 6v6" />
      </svg>
      <div>
        <small>订单 · 0042</small>
        <b>{{ status }}</b>
      </div>
      <div class="track">
        <i v-for="n in 3" :key="n" :class="{ lit: n <= (selection ?? 0) + 1 }" />
      </div>
    </div>
    <template v-else>
      <span v-for="image in (compact ? [cloud, octopus, ghost] : [octopus])" :key="image" class="avatar" :class="{ octopus: image === octopus }" :data-phase="phase">
        <img :src="image" alt="" width="150" height="150">
        <i /><i />
      </span>
    </template>
  </div>
  <output v-if="!compact" aria-live="polite">
    <template v-if="name === 'echarts'">data: [{{ series.join(', ') }}]</template>
    <template v-else-if="name === 'pixijs'">x: {{ point?.x }}, y: {{ point?.y }}</template>
    <template v-else-if="name === 'a2ui'">{{ selection === undefined ? 'createSurface' : 'updateDataModel' }} · /status → {{ status }}</template>
    <template v-else>state="{{ phase }}"</template>
  </output>
</template>

<style scoped>
.visual {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 236px;
  overflow: hidden;
  isolation: isolate;
}

.label {
  position: absolute;
  top: 8px;
  right: 12px;
  z-index: 1;
  font-size: 11px;
  color: #475569;
  pointer-events: none;
}

.pixijs .label {
  color: white;
}

.pixijs:not(.compact) {
  height: auto;
  aspect-ratio: 320 / 154;
}

.compact {
  height: clamp(135px, 11vw, 172px);
}

output {
  display: block;
  order: 1;
  padding: 10px 18px;
  font: 13px/1.5 var(--vp-font-family-mono);
  color: var(--vp-c-brand-1);
  overflow-wrap: anywhere;
  background: var(--vp-c-bg-alt);
}

.echarts {
  background: linear-gradient(135deg, #d2f4e9, #f1fff4);
}

.a2ui {
  background: radial-gradient(#cc996454 0.85px, transparent 0.9px) 0 0 / 13px 13px, #fff0db;
}

.receipt {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 14px;
  align-items: center;
  width: min(72%, 240px);
  padding: 15px 18px;
  line-height: 1.3;
  color: #422a1d;
  background: white;
  border-radius: 12px;
  box-shadow: 0 9px 22px #b9692026;
}

.compact .receipt {
  box-shadow: 8px 7px 0 #ffd18a, 16px 14px 0 #ffb167;
  transform: rotate(-4deg);
}

.receipt svg {
  padding: 6px;
  background: #fff0d8;
  border-radius: 10px;
}

.receipt small {
  font: 11px var(--vp-font-family-mono);
  color: #89684d;
}

.receipt b {
  display: block;
  margin-top: 4px;
  font-size: 17px;
}

.track {
  display: flex;
  grid-column: 1 / -1;
  gap: 5px;
  margin-top: 5px;
}

.track i {
  flex: 1;
  height: 5px;
  background: #efebe5;
  border-radius: 4px;
}

.track .lit {
  background: #ef8c31;
}

.bloub {
  background: radial-gradient(ellipse at 50% 85%, #efeaff, transparent 70%), linear-gradient(135deg, #e8ddff, #c6c8ff);
}

.avatar {
  position: relative;
  width: min(30%, 115px);
  filter: drop-shadow(0 8px 5px #504a9730);
}

.avatar img {
  width: 100%;
  height: auto;
}

.avatar i {
  position: absolute;
  top: 43%;
  left: 38%;
  width: 6.3%;
  height: 13%;
  background: #222744;
  border-radius: 50px;
}

.avatar i + i {
  left: 56%;
}

.compact .avatar:first-child {
  transform: rotate(-14deg) translate(15%, 13%);
}

.compact .avatar:last-child {
  transform: rotate(14deg) translate(-15%, 13%);
}

.octopus {
  z-index: 1;
  width: min(53%, 158px);
}

.compact .octopus {
  width: min(39%, 140px);
}

.octopus img {
  filter: hue-rotate(217deg) saturate(0.83);
}

.octopus i {
  top: 39%;
}

[data-phase='thinking']::after {
  position: absolute;
  top: 0;
  left: 80%;
  padding: 3px 12px;
  color: #554c94;
  letter-spacing: 3px;
  content: '•••';
  background: white;
  border-radius: 24px;
}

[data-phase='thinking'] i {
  transform: translate(55%, -30%) scaleY(0.7);
}

[data-phase='replying'] i {
  background: transparent;
  border-top: 4px solid #222744;
  transform: scaleX(1.35);
}

@media (prefers-reduced-motion: no-preference) {
  .bloub:not(.compact) .avatar {
    animation: float 3.4s ease-in-out infinite;
  }

  .bloub:not(.compact) [data-phase='thinking'] {
    animation-duration: 1.4s;
  }

  .bloub:not(.compact) [data-phase='replying'] {
    animation-duration: 0.6s;
  }
}

@keyframes float {
  50% {
    transform: translateY(-7%) rotate(-5deg);
  }
}

@media (max-width: 640px) {
  .compact {
    height: clamp(95px, 28vw, 146px);
  }

  .compact .receipt {
    gap: 4px;
    width: 78%;
    padding: 7px;
    box-shadow: 4px 4px 0 #ffd18a, 8px 8px 0 #ffb167;
  }

  .compact .receipt svg {
    width: 26px;
    height: 26px;
    padding: 3px;
  }

  .compact .receipt small {
    font-size: 9px;
  }

  .compact .receipt b {
    font-size: 12px;
  }
}
</style>
