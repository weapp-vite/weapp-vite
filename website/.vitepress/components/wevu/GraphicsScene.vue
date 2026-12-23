<script setup lang="ts">
import { useId } from 'vue'

const { compact } = defineProps<{ compact: boolean }>()
const point = defineModel<{ x: number, y: number }>('point', { default: () => ({ x: 154, y: 88 }) })
const id = useId()

function move(x: number, y: number) {
  point.value = {
    x: Math.max(26, Math.min(294, Math.round(x))),
    y: Math.max(34, Math.min(141, Math.round(y))),
  }
}

function drag(event: PointerEvent) {
  if (compact || !event.isPrimary) {
    return
  }
  const svg = event.currentTarget as SVGSVGElement
  if (event.type === 'pointerdown') {
    svg.setPointerCapture(event.pointerId)
  }
  else if (!svg.hasPointerCapture(event.pointerId)) {
    return
  }
  const matrix = svg.getScreenCTM()
  if (matrix) {
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    move(x, y)
  }
}

function onKey(event: KeyboardEvent) {
  const { x, y } = point.value
  switch (event.key) {
    case 'ArrowLeft':
      move(x - 8, y)
      break
    case 'ArrowRight':
      move(x + 8, y)
      break
    case 'ArrowUp':
      move(x, y - 8)
      break
    case 'ArrowDown':
      move(x, y + 8)
      break
    default:
      return
  }
  event.preventDefault()
}
</script>

<template>
  <svg
    viewBox="0 0 320 176" preserveAspectRatio="xMidYMid slice"
    :tabindex="compact ? undefined : 0" :role="compact ? undefined : 'application'"
    aria-label="拖动角色或使用方向键移动" @pointerdown="drag" @pointermove="drag" @keydown="onKey"
  >
    <defs>
      <linearGradient :id="`${id}-sky`" x1="0" x2="0" y1="0" y2="1">
        <stop stop-color="#342575" />
        <stop offset=".62" stop-color="#9579ec" />
        <stop offset="1" stop-color="#f6bbcf" />
      </linearGradient>
      <linearGradient :id="`${id}-sun`" x1="0" x2="0" y1="0" y2="1">
        <stop stop-color="#fff4b2" />
        <stop offset="1" stop-color="#ff9173" />
      </linearGradient>
    </defs>
    <rect width="320" height="176" :fill="`url(#${id}-sky)`" />
    <circle cx="236" cy="79" r="45" :fill="`url(#${id}-sun)`" />
    <path v-for="n in 5" :key="n" :d="`M188 ${72 + n * 8}h97`" stroke="#a987e5" :stroke-width="n" />
    <g fill="#f3e7ff">
      <rect v-for="n in 28" :key="n" :x="n * 97 % 313" :y="n * 17 % 72 + 3" width="1.5" height="1.5" />
      <path d="M48 27h3v5h5v3h-5v5h-3v-5h-5v-3h5zM285 41h2v3h3v2h-3v3h-2v-3h-3v-2h3z" />
    </g>
    <path fill="#6252ae" d="M0 89l42-33 40 36 19-13 65 38 36-16 28 12 40-31 50 20v74H0Z" />
    <path fill="#373078" d="M0 111l49-18 26 23 36-11 45 32 66-18 56-16 42-29v102H0Z" />
    <path fill="#181a48" d="M0 112h42v13h43v18h102v-9h34v-15h46v-13h53v70H0Z" />
    <path d="M0 112h42v13h43v18h102v-9h34v-15h46v-13h53" fill="none" stroke="#c5a8ff" stroke-width="4" />
    <path v-for="n in 3" :key="n" fill="#ffe887" :d="`M${51 + n * 18} ${80 - n * 8}l5-6 5 6-5 6Z`" />
    <g :transform="`translate(${point.x} ${point.y})`">
      <rect x="-22" y="-19" width="44" height="38" rx="9" fill="#222359" />
      <rect x="-22" y="-23" width="44" height="38" rx="9" fill="#80ecff" stroke="#222359" stroke-width="3" />
      <path stroke="#18375e" stroke-linecap="round" stroke-width="4" d="M-7-8v6M7-8v6" />
      <path d="M-4 3q4 4 8 0" fill="none" stroke="#16365b" stroke-width="2" />
      <path d="M-13-17h10" stroke="white" stroke-linecap="round" stroke-width="4" />
    </g>
  </svg>
</template>

<style scoped>
svg {
  width: 100%;
  height: 100%;
}

svg[tabindex] {
  touch-action: none;
  cursor: grab;
}

svg:active {
  cursor: grabbing;
}

svg:focus-visible {
  outline: 3px solid #afffbb;
  outline-offset: -5px;
}
</style>
