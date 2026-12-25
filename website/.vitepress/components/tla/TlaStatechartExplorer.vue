<script setup lang="ts">
import type { TlaModelDataset } from './types'
import { useData } from 'vitepress'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import rawModels from '../../data/tlaStatecharts.json'
import { computeStatechartLayout, getAncestorChain } from './layout'

export interface TlaStatechartExplorerProps {
  /** 初始展示的模型 ID；在 embedded 模式下锁定为该模型（assetSession 支持修复前/后切换）。 */
  model?: string
  /** 单模型内嵌模式：隐藏顶部多模型 Tab 栏并采用紧凑高度。 */
  embedded?: boolean
  /** 默认是否自动开始 BFS 逐层播放；embedded 模式默认进入视口后自动播放。 */
  autoplay?: boolean
  /** 自定义容器高度，默认完整模式 680px、内嵌模式 520px。 */
  height?: string
}

const props = withDefaults(defineProps<TlaStatechartExplorerProps>(), {
  model: undefined,
  embedded: false,
  autoplay: true,
  height: undefined,
})

const SPEEDS = [
  { label: '0.5×', ms: 620 },
  { label: '1×', ms: 340 },
  { label: '2×', ms: 160 },
  { label: '4×', ms: 75 },
] as const

const datasets = rawModels as unknown as TlaModelDataset[]
const { isDark } = useData()

const rootRef = ref<HTMLElement | null>(null)
const stageRef = ref<HTMLElement | null>(null)

function resolveInitialModelId(): string {
  if (props.model && datasets.some(m => m.id === props.model)) {
    return props.model
  }
  return datasets[0].id
}

const activeModelId = ref<string>(resolveInitialModelId())
const shownCount = ref<number>(1)
const justAddedIndex = ref<number>(-1)
const playing = ref<boolean>(false)
const speedIdx = ref<number>(1)
const selectedId = ref<number>(0)
const hoveredId = ref<number | null>(null)

const tx = ref<number>(0)
const ty = ref<number>(0)
const scale = ref<number>(1)
const stageWidth = ref<number>(0)
const stageHeight = ref<number>(0)
const dragging = ref<boolean>(false)
const isFullscreen = ref<boolean>(false)

let lastPointerX = 0
let lastPointerY = 0
let timer: ReturnType<typeof setInterval> | null = null
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null
let prevBodyOverflow = ''

function closeFullscreen() {
  if (!isFullscreen.value) {
    return
  }
  isFullscreen.value = false
}

function toggleFullscreen() {
  isFullscreen.value = !isFullscreen.value
}

function onWindowKeydown(ev: KeyboardEvent) {
  if (ev.key === 'Escape' && isFullscreen.value) {
    closeFullscreen()
  }
}

const currentModel = computed<TlaModelDataset>(() => {
  return datasets.find(m => m.id === activeModelId.value) ?? datasets[0]
})

const layout = computed(() => computeStatechartLayout(currentModel.value))

const visibleStates = computed(() => Math.min(shownCount.value, currentModel.value.states.length))

const visibleLinks = computed(() => {
  const limit = visibleStates.value
  return layout.value.links.filter(l => Math.max(l.from, l.to) < limit)
})

const visibleCells = computed(() => layout.value.cells.slice(0, visibleStates.value))

const bugNodeSet = computed(() => new Set(currentModel.value.bugPathNodes))

const activeChain = computed(() => {
  const focusId = hoveredId.value !== null
    ? hoveredId.value
    : (selectedId.value < visibleStates.value ? selectedId.value : null)
  if (focusId === null) {
    return null
  }
  return getAncestorChain(currentModel.value, focusId)
})

const hasHoverFocus = computed(() => hoveredId.value !== null)

const selectedNode = computed(() => {
  return currentModel.value.states[selectedId.value] ?? currentModel.value.states[0]
})

const selectedParent = computed(() => {
  const p = selectedNode.value.parent
  return p !== null ? currentModel.value.states[p] : null
})

const traceChainIds = computed(() => {
  const ids: number[] = []
  let cur: number | null | undefined = selectedNode.value.id
  while (cur !== null && cur !== undefined) {
    ids.unshift(cur)
    cur = currentModel.value.states[cur]?.parent
  }
  return ids
})

const isAssetComparison = computed(() => {
  return currentModel.value.id === 'asset-session-bug' || currentModel.value.id === 'asset-session-fixed'
})

const hudVerdict = computed(() => {
  const m = currentModel.value
  const hitBug = m.failingId !== null && visibleStates.value > m.failingId
  if (hitBug) {
    return { cls: 'violated', text: '✕ 发现不变量违规' }
  }
  if (visibleStates.value >= m.states.length) {
    return { cls: 'verified', text: '✓ 0 违规 · 穷举通过' }
  }
  return { cls: 'running', text: '● BFS 探索中…' }
})

const currentDepth = computed(() => {
  return currentModel.value.states[visibleStates.value - 1]?.depth ?? 0
})

const playButtonLabel = computed(() => {
  if (playing.value) {
    return '暂停'
  }
  return visibleStates.value >= currentModel.value.states.length ? '重放' : '播放'
})

const containerHeight = computed(() => {
  if (props.height) {
    return props.height
  }
  return props.embedded ? '520px' : '680px'
})

const minimapViewport = computed(() => {
  if (stageWidth.value <= 0 || stageHeight.value <= 0 || scale.value <= 0) {
    return null
  }
  return {
    x: -tx.value / scale.value,
    y: -ty.value / scale.value,
    width: stageWidth.value / scale.value,
    height: stageHeight.value / scale.value,
  }
})

function stopTimer() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

function startTimer() {
  stopTimer()
  playing.value = true
  timer = setInterval(() => {
    const total = currentModel.value.states.length
    if (shownCount.value < total) {
      const added = shownCount.value
      shownCount.value += 1
      justAddedIndex.value = added
      selectedId.value = added
    }
    else {
      playing.value = false
      stopTimer()
    }
  }, SPEEDS[speedIdx.value].ms)
}

function fitView() {
  const el = stageRef.value
  if (!el) {
    return
  }
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) {
    return
  }
  stageWidth.value = rect.width
  stageHeight.value = rect.height
  const padX = 36
  const padTop = 68
  const padBottom = 76
  const availW = Math.max(180, rect.width - padX * 2)
  const availH = Math.max(180, rect.height - padTop - padBottom)
  const nextScale = Math.min(1.1, availW / layout.value.width, availH / layout.value.height)
  scale.value = Math.max(0.35, nextScale)
  tx.value = (rect.width - layout.value.width * scale.value) / 2
  ty.value = padTop + (availH - layout.value.height * scale.value) / 2
}

function selectModel(id: string, autoPlay = true) {
  stopTimer()
  activeModelId.value = id
  shownCount.value = 1
  justAddedIndex.value = 0
  selectedId.value = 0
  hoveredId.value = null
  fitView()
  if (autoPlay) {
    startTimer()
  }
  else {
    playing.value = false
  }
}

function togglePlay() {
  if (playing.value) {
    playing.value = false
    stopTimer()
  }
  else {
    if (shownCount.value >= currentModel.value.states.length) {
      shownCount.value = 1
      justAddedIndex.value = 0
      selectedId.value = 0
    }
    startTimer()
  }
}

function stepPrev() {
  stopTimer()
  playing.value = false
  if (shownCount.value > 1) {
    shownCount.value -= 1
    justAddedIndex.value = -1
    selectedId.value = Math.min(selectedId.value, shownCount.value - 1)
  }
}

function stepNext() {
  stopTimer()
  playing.value = false
  if (shownCount.value < currentModel.value.states.length) {
    const added = shownCount.value
    shownCount.value += 1
    justAddedIndex.value = added
    selectedId.value = added
  }
}

function replay() {
  selectModel(activeModelId.value, true)
}

function cycleSpeed() {
  speedIdx.value = (speedIdx.value + 1) % SPEEDS.length
  if (playing.value) {
    startTimer()
  }
}

function zoomAt(cx: number, cy: number, factor: number) {
  const next = Math.max(0.3, Math.min(2.2, scale.value * factor))
  const ratio = next / scale.value
  tx.value = cx - (cx - tx.value) * ratio
  ty.value = cy - (cy - ty.value) * ratio
  scale.value = next
}

function zoomCenter(factor: number) {
  const el = stageRef.value
  if (!el) {
    return
  }
  const rect = el.getBoundingClientRect()
  zoomAt(rect.width / 2, rect.height / 2, factor)
}

function onPointerDown(ev: PointerEvent) {
  const target = ev.target as HTMLElement | null
  if (target?.closest('.tla-floating-bar') || target?.closest('.tla-hud-banner')) {
    return
  }
  dragging.value = true
  lastPointerX = ev.clientX
  lastPointerY = ev.clientY
  stageRef.value?.setPointerCapture(ev.pointerId)
}

function onPointerMove(ev: PointerEvent) {
  if (!dragging.value) {
    return
  }
  tx.value += ev.clientX - lastPointerX
  ty.value += ev.clientY - lastPointerY
  lastPointerX = ev.clientX
  lastPointerY = ev.clientY
}

function onPointerUp(ev: PointerEvent) {
  dragging.value = false
  if (stageRef.value?.hasPointerCapture(ev.pointerId)) {
    stageRef.value.releasePointerCapture(ev.pointerId)
  }
}

function onWheel(ev: WheelEvent) {
  const el = stageRef.value
  if (!el) {
    return
  }
  const rect = el.getBoundingClientRect()
  const factor = ev.deltaY < 0 ? 1.1 : 1 / 1.1
  zoomAt(ev.clientX - rect.left, ev.clientY - rect.top, factor)
}

function onSelectNode(id: number) {
  selectedId.value = id
  if (shownCount.value <= id) {
    shownCount.value = id + 1
  }
}

function linkEdgeClasses(from: number, to: number, isUp: boolean, isSide: boolean, isOnBugPath: boolean) {
  const edgeKey = `${from}->${to}`
  const isHl = activeChain.value?.edges.has(edgeKey) ?? false
  const isDim = hasHoverFocus.value && !isHl && !isOnBugPath
  return {
    dashed: isUp || isSide,
    bug: isOnBugPath,
    hl: isHl,
    dim: isDim,
  }
}

function nodeClasses(id: number, isFailing: boolean) {
  const isPicked = selectedId.value === id
  const onBug = bugNodeSet.value.has(id)
  const isDim = hasHoverFocus.value && activeChain.value && !activeChain.value.nodes.has(id) && !onBug
  return {
    'failing': isFailing,
    'on-bug': onBug,
    'picked': isPicked,
    'dim': Boolean(isDim),
  }
}

watch(isFullscreen, async (open) => {
  if (typeof document !== 'undefined') {
    if (open) {
      prevBodyOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    else {
      document.body.style.overflow = prevBodyOverflow
    }
  }
  await nextTick()
  if (typeof requestAnimationFrame !== 'undefined') {
    requestAnimationFrame(() => fitView())
  }
  else {
    fitView()
  }
})

watch(() => props.model, (next) => {
  if (next && datasets.some(m => m.id === next) && next !== activeModelId.value) {
    selectModel(next, props.autoplay && !props.embedded)
  }
})

onMounted(() => {
  // 完整模式支持 URL 查询参数 ?model=xxx 深链
  if (!props.embedded && typeof window !== 'undefined') {
    const queryModel = new URLSearchParams(window.location.search).get('model')
    if (queryModel && datasets.some(m => m.id === queryModel)) {
      activeModelId.value = queryModel
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onWindowKeydown)
  }

  fitView()

  if (typeof ResizeObserver !== 'undefined' && stageRef.value) {
    resizeObserver = new ResizeObserver(() => fitView())
    resizeObserver.observe(stageRef.value)
  }

  if (props.embedded && typeof IntersectionObserver !== 'undefined' && rootRef.value) {
    let hasPlayedOnce = false
    intersectionObserver = new IntersectionObserver((entries) => {
      const visible = entries.some(e => e.isIntersecting)
      if (visible) {
        if (props.autoplay && !hasPlayedOnce) {
          hasPlayedOnce = true
          startTimer()
        }
      }
      else if (playing.value) {
        playing.value = false
        stopTimer()
      }
    }, { threshold: 0.25 })
    intersectionObserver.observe(rootRef.value)
  }
  else if (props.autoplay) {
    startTimer()
  }
})

onBeforeUnmount(() => {
  stopTimer()
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onWindowKeydown)
  }
  if (isFullscreen.value && typeof document !== 'undefined') {
    document.body.style.overflow = prevBodyOverflow
  }
})
</script>

<template>
  <div v-if="isFullscreen" class="tla-placeholder" :style="{ height: containerHeight }" />
  <Teleport to="body" :disabled="!isFullscreen">
    <div
      v-if="isFullscreen"
      class="tla-backdrop"
      aria-hidden="true"
      @click="closeFullscreen"
    />
    <div
      ref="rootRef"
      class="tla-explorer"
      :class="{ 'is-dark': isDark, 'is-embedded': embedded, 'is-fullscreen': isFullscreen }"
      :style="{ '--tla-height': containerHeight }"
      :role="isFullscreen ? 'dialog' : undefined"
      :aria-modal="isFullscreen ? 'true' : undefined"
      :aria-label="isFullscreen ? 'TLA-ts Statechart 全屏预览' : undefined"
    >
      <header v-if="!embedded" class="tla-topbar">
        <div class="tla-brand">
          <span class="tla-brand-mark">TLA</span>
          <span class="tla-brand-title">Statechart Explorer</span>
        </div>
        <nav class="tla-model-tabs" role="tablist" aria-label="TLA-ts 模型列表">
          <button
            v-for="m in datasets"
            :key="m.id"
            type="button"
            class="tla-tab-btn"
            role="tab"
            :aria-selected="m.id === activeModelId"
            @click="selectModel(m.id, true)"
          >
            <span class="tla-tab-dot" :class="m.status === 'violated' ? 'bug' : 'ok'" />
            {{ m.name }}
          </button>
        </nav>
        <button
          type="button"
          class="tla-btn tla-fullscreen-top-btn"
          :title="isFullscreen ? '退出全屏 (Esc)' : '全屏查看'"
          @click="toggleFullscreen"
        >
          {{ isFullscreen ? '✕ 退出全屏' : '⤢ 全屏' }}
        </button>
      </header>

      <div class="tla-workspace">
        <section
          ref="stageRef"
          class="tla-stage"
          :class="{ 'is-dragging': dragging }"
          aria-label="状态空间画布"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
          @wheel.prevent="onWheel"
        >
          <div class="tla-hud-banner">
            <span class="tla-verdict-pill" :class="hudVerdict.cls">{{ hudVerdict.text }}</span>
            <div class="tla-hud-metrics">
              <span>状态 <strong>{{ visibleStates }}/{{ currentModel.states.length }}</strong></span>
              <span>迁移 <strong>{{ visibleLinks.length }}</strong></span>
              <span>深度 <strong>{{ currentDepth }}</strong></span>
            </div>
          </div>

          <svg class="tla-chart-svg" xmlns="http://www.w3.org/2000/svg">
            <g :transform="`translate(${tx.toFixed(1)}, ${ty.toFixed(1)}) scale(${scale.toFixed(3)})`">
              <g>
                <g v-for="link in visibleLinks" :key="`link-${link.idx}`">
                  <path
                    :d="link.dPath"
                    class="sc-link-path"
                    :class="linkEdgeClasses(link.from, link.to, link.isUp, link.isSide, link.isOnBugPath)"
                  />
                  <path
                    :d="link.head"
                    class="sc-link-head"
                    :class="linkEdgeClasses(link.from, link.to, link.isUp, link.isSide, link.isOnBugPath)"
                  />
                </g>
              </g>

              <g>
                <text
                  v-for="link in visibleLinks"
                  :key="`label-${link.idx}`"
                  :x="link.labelX"
                  :y="link.labelY + 4"
                  class="sc-label"
                  :class="linkEdgeClasses(link.from, link.to, link.isUp, link.isSide, link.isOnBugPath)"
                >
                  {{ link.label }}
                </text>
              </g>

              <g>
                <g
                  v-for="(c, idx) in visibleCells"
                  :key="`${activeModelId}-${c.id}`"
                  class="sc-node"
                  :class="nodeClasses(c.id, c.isFailing)"
                  :transform="`translate(${(c.x - c.width / 2).toFixed(1)}, ${c.top.toFixed(1)})`"
                  @click.stop="onSelectNode(c.id)"
                  @mouseenter="hoveredId = c.id"
                  @mouseleave="hoveredId = null"
                >
                  <g class="sc-node-inner" :class="{ pouring: idx === justAddedIndex }">
                    <g v-if="c.isStart" class="sc-start-pin">
                      <circle :cx="c.width / 2" cy="-24" r="4" stroke="none" />
                      <path :d="`M ${c.width / 2} -20 V -7`" fill="none" stroke-width="1.5" />
                      <path :d="`M ${c.width / 2 - 4.5} -7 h 9 l -4.5 7 z`" stroke="none" />
                    </g>

                    <rect
                      v-if="c.isFailing"
                      x="-2"
                      y="-2"
                      :width="c.width + 4"
                      :height="c.height + 4"
                      rx="10"
                      class="sc-bug-pulse"
                    />

                    <rect :width="c.width" :height="c.height" rx="8" class="sc-card" />

                    <g
                      v-if="c.isFailing"
                      transform="translate(10, 14)"
                      stroke="var(--tla-danger)"
                      fill="none"
                      stroke-width="1.6"
                      stroke-linecap="round"
                    >
                      <circle cx="6" cy="7" r="4" />
                      <path d="M6 1v2M2 5L0.5 3.5M10 5l1.5-1.5M2 9L0.5 10.5M10 9l1.5 1.5" />
                    </g>
                    <path
                      v-else-if="c.isStart"
                      d="M12 16 L19 20 L12 24 Z"
                      fill="var(--tla-fg-faint)"
                    />
                    <g
                      v-else-if="c.isTerminal"
                      transform="translate(11, 14)"
                      fill="none"
                      stroke="var(--tla-success)"
                      stroke-width="1.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <path d="M2 12V2h8l-2 3 2 3H2" />
                    </g>

                    <text
                      :x="(c.isFailing || c.isStart || c.isTerminal) ? 28 : 12"
                      y="19"
                      class="sc-node-title"
                    >
                      {{ c.label }}
                    </text>
                    <text
                      :x="(c.isFailing || c.isStart || c.isTerminal) ? 28 : 12"
                      y="34"
                      class="sc-node-sub"
                    >
                      {{ c.sub }}
                    </text>
                  </g>
                </g>
              </g>
            </g>
          </svg>

          <div class="tla-floating-bar" role="toolbar" aria-label="播放与画布控制">
            <button class="tla-btn primary" type="button" @click="togglePlay">
              {{ playButtonLabel }}
            </button>
            <button class="tla-btn square" type="button" title="上一步" @click="stepPrev">
              ◀
            </button>
            <span class="tla-step-readout">{{ visibleStates }} / {{ currentModel.states.length }}</span>
            <button class="tla-btn square" type="button" title="下一步" @click="stepNext">
              ▶
            </button>
            <button class="tla-btn square" type="button" title="从初始态重新探索" @click="replay">
              ↻
            </button>
            <button class="tla-btn speed" type="button" title="切换播放倍速" @click="cycleSpeed">
              {{ SPEEDS[speedIdx].label }}
            </button>
            <span class="tla-bar-sep" />
            <button class="tla-btn square" type="button" title="缩小" @click="zoomCenter(1 / 1.2)">
              −
            </button>
            <button class="tla-btn square" type="button" title="放大" @click="zoomCenter(1.2)">
              +
            </button>
            <button class="tla-btn" type="button" title="自适应视图" @click="fitView">
              适配
            </button>
            <span class="tla-bar-sep" />
            <button
              class="tla-btn"
              type="button"
              :title="isFullscreen ? '退出全屏 (Esc)' : '全屏弹窗查看'"
              @click="toggleFullscreen"
            >
              {{ isFullscreen ? '退出全屏' : '全屏' }}
            </button>
          </div>

          <div v-if="!embedded && stageWidth >= 620" class="tla-minimap" aria-hidden="true">
            <svg :viewBox="`0 0 ${layout.width} ${layout.height}`">
              <rect
                v-for="c in visibleCells"
                :key="`mm-${c.id}`"
                :x="c.x - c.width / 2"
                :y="c.top"
                :width="c.width"
                :height="c.height"
                rx="6"
                :fill="c.isFailing ? 'var(--tla-danger)' : (c.id === selectedId ? 'var(--tla-fg)' : 'var(--tla-border-strong)')"
                :opacity="c.isFailing ? 0.9 : 0.55"
              />
              <rect
                v-if="minimapViewport"
                :x="minimapViewport.x"
                :y="minimapViewport.y"
                :width="minimapViewport.width"
                :height="minimapViewport.height"
                fill="var(--tla-accent-soft)"
                stroke="var(--tla-accent)"
                stroke-width="6"
              />
            </svg>
          </div>
        </section>

        <aside class="tla-inspector">
          <div class="tla-insp-section">
            <div class="tla-insp-kicker">
              <span>{{ currentModel.pkg }}</span>
              <span>{{ currentModel.status === 'violated' ? 'COUNTEREXAMPLE' : 'VERIFIED' }}</span>
            </div>
            <div class="tla-insp-title">
              {{ currentModel.name }}
            </div>
            <div class="tla-insp-file">
              {{ currentModel.file }}
            </div>
            <p class="tla-insp-desc">
              {{ currentModel.summary }}
            </p>
            <div v-if="isAssetComparison" class="tla-compare-banner">
              <button
                type="button"
                class="tla-btn"
                :class="{ primary: currentModel.id === 'asset-session-bug' }"
                @click="selectModel('asset-session-bug', true)"
              >
                修复前（触发反例）
              </button>
              <button
                type="button"
                class="tla-btn"
                :class="{ primary: currentModel.id === 'asset-session-fixed' }"
                @click="selectModel('asset-session-fixed', true)"
              >
                修复后（0 违规）
              </button>
            </div>
          </div>

          <div class="tla-insp-section">
            <div class="tla-insp-kicker">
              <span>不变量 / Invariant</span>
            </div>
            <div class="tla-inv-box" :class="{ violated: selectedNode.isFailing }">
              <strong>{{ currentModel.invariantName }}</strong>
              <div class="tla-inv-desc">
                {{ currentModel.invariantDesc }}
              </div>
            </div>
          </div>

          <div class="tla-insp-section">
            <div class="tla-insp-kicker">
              <span>状态变量快照</span>
              <span>S{{ selectedNode.id }} · depth {{ selectedNode.depth }}</span>
            </div>
            <div class="tla-var-table">
              <div
                v-for="(val, key) in selectedNode.vars"
                :key="String(key)"
                class="tla-var-row"
                :class="{
                  changed: selectedParent !== null && selectedParent.vars[key] !== val,
                  bad: selectedNode.isFailing && (key === 'closingFailureRecorded' || key === 'closeReportedFailure'),
                }"
              >
                <span class="tla-var-key">{{ key }}</span>
                <span class="tla-var-val">{{ String(val) }}</span>
              </div>
            </div>
          </div>

          <div class="tla-insp-section is-last">
            <div class="tla-insp-kicker">
              <span>{{ selectedNode.isFailing ? '最短反例链路（Counterexample）' : '因果链路（Init → 当前态）' }}</span>
              <span>{{ traceChainIds.length - 1 }} 步</span>
            </div>
            <div class="tla-trace-list">
              <button
                v-for="(id, stepIdx) in traceChainIds"
                :key="`trace-${id}`"
                type="button"
                class="tla-trace-item"
                :class="{
                  active: id === selectedId,
                  failing: currentModel.states[id].isFailing,
                }"
                @click="onSelectNode(id)"
              >
                <div class="tla-trace-head">
                  <span>Step {{ stepIdx }} · S{{ id }}</span>
                  <span>{{ currentModel.states[id].via || 'Init' }}</span>
                </div>
                <div class="tla-trace-action">
                  {{ currentModel.states[id].label }}
                </div>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.tla-explorer {
  --tla-bg: #fafafa;
  --tla-bg-canvas: #fff;
  --tla-bg-panel: rgb(255 255 255 / 92%);
  --tla-bg-card: #fff;
  --tla-bg-card-hover: #f4f4f5;
  --tla-bg-muted: #f4f4f5;
  --tla-border: #e4e4e7;
  --tla-border-strong: #a1a1aa;
  --tla-fg: #09090b;
  --tla-fg-muted: #52525b;
  --tla-fg-faint: #71717a;
  --tla-edge: #d4d4d8;
  --tla-edge-active: #18181b;
  --tla-danger: #dc2626;
  --tla-danger-soft: rgb(220 38 38 / 11%);
  --tla-danger-border: rgb(220 38 38 / 55%);
  --tla-success: #16a34a;
  --tla-success-soft: rgb(22 163 74 / 10%);
  --tla-accent: #2563eb;
  --tla-accent-soft: rgb(37 99 235 / 10%);
  --tla-grid-dot: rgb(24 24 27 / 8%);
  --tla-shadow-sm: 0 1px 2px rgb(0 0 0 / 5%);
  --tla-shadow-md: 0 6px 20px rgb(0 0 0 / 7%);
  --tla-mono: var(--vp-font-family-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);

  display: grid;
  grid-template-rows: auto 1fr;
  width: 100%;
  height: var(--tla-height, 680px);
  margin: 16px 0;
  overflow: hidden;
  color: var(--tla-fg);
  background: var(--tla-bg);
  border: 1px solid var(--tla-border);
  border-radius: 12px;
}

.tla-placeholder {
  width: 100%;
  margin: 16px 0;
  border: 1px dashed var(--vp-c-divider, #e4e4e7);
  border-radius: 12px;
}

.tla-backdrop {
  position: fixed;
  inset: 0;
  z-index: 190;
  background: rgb(0 0 0 / 58%);
  backdrop-filter: blur(4px);
}

.tla-explorer.is-fullscreen {
  position: fixed;
  inset: 16px;
  z-index: 200;
  width: auto;
  height: auto;
  margin: 0;
  box-shadow: 0 24px 64px rgb(0 0 0 / 45%);
}

.tla-fullscreen-top-btn {
  flex-shrink: 0;
}

.tla-explorer.is-embedded {
  grid-template-rows: 1fr;
}

.tla-explorer.is-dark {
  --tla-bg: #09090b;
  --tla-bg-canvas: #0a0a0c;
  --tla-bg-panel: rgb(18 18 22 / 92%);
  --tla-bg-card: #141418;
  --tla-bg-card-hover: #1c1c22;
  --tla-bg-muted: #18181d;
  --tla-border: #27272a;
  --tla-border-strong: #52525b;
  --tla-fg: #fafafa;
  --tla-fg-muted: #a1a1aa;
  --tla-fg-faint: #71717a;
  --tla-edge: #3f3f46;
  --tla-edge-active: #fafafa;
  --tla-danger: #f87171;
  --tla-danger-soft: rgb(248 113 113 / 14%);
  --tla-danger-border: rgb(248 113 113 / 60%);
  --tla-success: #4ade80;
  --tla-success-soft: rgb(74 222 128 / 12%);
  --tla-accent: #60a5fa;
  --tla-accent-soft: rgb(96 165 250 / 14%);
  --tla-grid-dot: rgb(255 255 255 / 7%);
  --tla-shadow-sm: 0 1px 2px rgb(0 0 0 / 30%);
  --tla-shadow-md: 0 8px 24px rgb(0 0 0 / 45%);
}

.tla-topbar {
  display: flex;
  gap: 12px;
  align-items: center;
  min-width: 0;
  padding: 8px 12px;
  background: var(--tla-bg-panel);
  border-bottom: 1px solid var(--tla-border);
}

.tla-brand {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
  align-items: center;
}

.tla-brand-mark {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  font-family: var(--tla-mono);
  font-size: 10.5px;
  font-weight: 700;
  background: var(--tla-bg-card);
  border: 1px solid var(--tla-border);
  border-radius: 6px;
}

.tla-brand-title {
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}

.tla-model-tabs {
  display: flex;
  flex: 1;
  gap: 3px;
  align-items: center;
  min-width: 0;
  padding: 2px;
  overflow-x: auto;
  scrollbar-width: none;
  background: var(--tla-bg-muted);
  border: 1px solid var(--tla-border);
  border-radius: 8px;
}

.tla-model-tabs::-webkit-scrollbar {
  display: none;
}

.tla-tab-btn {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  padding: 4px 8px;
  font-family: var(--tla-mono);
  font-size: 11.5px;
  color: var(--tla-fg-muted);
  white-space: nowrap;
  appearance: none;
  cursor: pointer;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 6px;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}

.tla-tab-btn:hover {
  color: var(--tla-fg);
}

.tla-tab-btn[aria-selected='true'] {
  color: var(--tla-fg);
  background: var(--tla-bg-card);
  border-color: var(--tla-border);
  box-shadow: var(--tla-shadow-sm);
}

.tla-tab-dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 999px;
}

.tla-tab-dot.bug {
  background: var(--tla-danger);
}

.tla-tab-dot.ok {
  background: var(--tla-success);
}

.tla-workspace {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 316px;
  min-height: 0;
}

.tla-stage {
  position: relative;
  overflow: hidden;
  touch-action: none;
  cursor: grab;
  user-select: none;
  background-color: var(--tla-bg-canvas);
  background-image: radial-gradient(var(--tla-grid-dot) 1px, transparent 1px);
  background-size: 20px 20px;
}

.tla-stage.is-dragging {
  cursor: grabbing;
}

.tla-chart-svg {
  display: block;
  width: 100%;
  height: 100%;
}

.sc-link-path {
  fill: none;
  stroke: var(--tla-edge);
  stroke-width: 1.5;
  stroke-linecap: round;
  transition: stroke 0.18s ease, opacity 0.18s ease, stroke-width 0.18s ease;
}

.sc-link-path.dashed {
  stroke-dasharray: 5 4;
}

.sc-link-path.bug {
  stroke: var(--tla-danger);
  stroke-width: 2;
}

.sc-link-path.hl {
  stroke: var(--tla-edge-active);
  stroke-width: 2;
}

.sc-link-path.bug.hl {
  stroke: var(--tla-danger);
  stroke-width: 2.5;
}

.sc-link-path.dim {
  opacity: 0.18;
}

.sc-link-head {
  fill: var(--tla-edge);
  transition: fill 0.18s ease, opacity 0.18s ease;
}

.sc-link-head.bug {
  fill: var(--tla-danger);
}

.sc-link-head.hl {
  fill: var(--tla-edge-active);
}

.sc-link-head.bug.hl {
  fill: var(--tla-danger);
}

.sc-link-head.dim {
  opacity: 0.18;
}

.sc-label {
  font-family: var(--tla-mono);
  font-size: 11px;
  pointer-events: none;
  text-anchor: middle;
  fill: var(--tla-fg-faint);
  stroke: var(--tla-bg-canvas);
  stroke-width: 6px;
  stroke-linejoin: round;
  paint-order: stroke;
  transition: fill 0.18s ease, opacity 0.18s ease;
}

.sc-label.bug {
  font-weight: 600;
  fill: var(--tla-danger);
}

.sc-label.hl {
  font-weight: 600;
  fill: var(--tla-fg);
}

.sc-label.bug.hl {
  fill: var(--tla-danger);
}

.sc-label.dim {
  opacity: 0.16;
}

@keyframes tla-pour-in {
  0% {
    opacity: 0;
    transform: translateY(-10px) scale(0.94);
  }

  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes tla-bug-pulse {
  0% {
    opacity: 0.7;
    stroke-width: 2;
  }

  100% {
    opacity: 0;
    stroke-width: 8;
  }
}

.sc-node {
  cursor: pointer;
}

.sc-node-inner {
  transform-origin: center top;
  transform-box: fill-box;
}

.sc-node-inner.pouring {
  animation: tla-pour-in 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.sc-card {
  fill: var(--tla-bg-card);
  stroke: var(--tla-border);
  stroke-width: 1.25;
  transition: stroke 0.16s ease, fill 0.16s ease, opacity 0.16s ease;
}

.sc-node:hover .sc-card {
  fill: var(--tla-bg-card-hover);
  stroke: var(--tla-border-strong);
}

.sc-node.picked .sc-card {
  stroke: var(--tla-fg);
  stroke-width: 1.75;
}

.sc-node.failing .sc-card {
  fill: var(--tla-danger-soft);
  stroke: var(--tla-danger);
  stroke-width: 1.75;
}

.sc-node.on-bug .sc-card {
  stroke: var(--tla-danger-border);
}

.sc-node.dim {
  opacity: 0.24;
}

.sc-node-title {
  font-family: var(--tla-mono);
  font-size: 12.5px;
  font-weight: 500;
  pointer-events: none;
  fill: var(--tla-fg);
}

.sc-node.failing .sc-node-title {
  font-weight: 600;
  fill: var(--tla-danger);
}

.sc-node-sub {
  font-family: var(--tla-mono);
  font-size: 10.5px;
  pointer-events: none;
  fill: var(--tla-fg-faint);
}

.sc-start-pin {
  fill: var(--tla-fg-faint);
  stroke: var(--tla-fg-faint);
}

.sc-bug-pulse {
  opacity: 0;
  fill: none;
  stroke: var(--tla-danger);
  stroke-width: 1.5;
  animation: tla-bug-pulse 2.1s ease-out infinite;
}

.tla-hud-banner {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 4;
  display: flex;
  gap: 10px;
  align-items: center;
  max-width: calc(100% - 24px);
  padding: 6px 10px;
  background: var(--tla-bg-panel);
  border: 1px solid var(--tla-border);
  border-radius: 9px;
  box-shadow: var(--tla-shadow-sm);
  backdrop-filter: blur(10px);
}

.tla-verdict-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  font-family: var(--tla-mono);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  border-radius: 999px;
}

.tla-verdict-pill.violated {
  color: var(--tla-danger);
  background: var(--tla-danger-soft);
  border: 1px solid var(--tla-danger-border);
}

.tla-verdict-pill.verified {
  color: var(--tla-success);
  background: var(--tla-success-soft);
  border: 1px solid rgb(22 163 74 / 35%);
}

.tla-verdict-pill.running {
  color: var(--tla-accent);
  background: var(--tla-accent-soft);
  border: 1px solid rgb(37 99 235 / 35%);
}

.tla-hud-metrics {
  display: flex;
  gap: 10px;
  align-items: center;
  font-family: var(--tla-mono);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--tla-fg-muted);
  white-space: nowrap;
}

.tla-hud-metrics strong {
  font-weight: 600;
  color: var(--tla-fg);
}

.tla-floating-bar {
  position: absolute;
  bottom: 12px;
  left: 50%;
  z-index: 4;
  display: flex;
  gap: 5px;
  align-items: center;
  max-width: calc(100% - 16px);
  padding: 5px 7px;
  overflow-x: auto;
  background: var(--tla-bg-panel);
  border: 1px solid var(--tla-border);
  border-radius: 10px;
  box-shadow: var(--tla-shadow-md);
  backdrop-filter: blur(12px);
  transform: translateX(-50%);
}

.tla-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  padding: 0 9px;
  font-size: 11.5px;
  color: var(--tla-fg);
  white-space: nowrap;
  appearance: none;
  cursor: pointer;
  background: var(--tla-bg-card);
  border: 1px solid var(--tla-border);
  border-radius: 6px;
  transition: background 0.15s, border-color 0.15s;
}

.tla-btn:hover {
  background: var(--tla-bg-card-hover);
  border-color: var(--tla-border-strong);
}

.tla-btn.primary {
  color: var(--tla-bg);
  background: var(--tla-fg);
  border-color: var(--tla-fg);
}

.tla-btn.primary:hover {
  opacity: 0.88;
}

.tla-btn.square {
  width: 28px;
  padding: 0;
}

.tla-btn.speed {
  min-width: 38px;
  font-family: var(--tla-mono);
}

.tla-bar-sep {
  width: 1px;
  height: 16px;
  margin: 0 2px;
  background: var(--tla-border);
}

.tla-step-readout {
  min-width: 50px;
  font-family: var(--tla-mono);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--tla-fg-muted);
  text-align: center;
}

.tla-minimap {
  position: absolute;
  right: 12px;
  bottom: 12px;
  z-index: 3;
  width: 140px;
  height: 90px;
  overflow: hidden;
  pointer-events: none;
  background: var(--tla-bg-panel);
  border: 1px solid var(--tla-border);
  border-radius: 8px;
  box-shadow: var(--tla-shadow-sm);
}

.tla-minimap svg {
  display: block;
  width: 100%;
  height: 100%;
}

.tla-inspector {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  background: var(--tla-bg);
  border-left: 1px solid var(--tla-border);
}

.tla-insp-section {
  padding: 12px 14px;
  border-bottom: 1px solid var(--tla-border);
}

.tla-insp-section.is-last {
  border-bottom: none;
}

.tla-insp-kicker {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 5px;
  font-family: var(--tla-mono);
  font-size: 10.5px;
  color: var(--tla-fg-faint);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.tla-insp-title {
  margin-bottom: 3px;
  font-size: 14px;
  font-weight: 600;
}

.tla-insp-file {
  margin-bottom: 6px;
  font-family: var(--tla-mono);
  font-size: 10.5px;
  color: var(--tla-fg-faint);
  word-break: break-all;
}

.tla-insp-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--tla-fg-muted);
}

.tla-compare-banner {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}

.tla-compare-banner .tla-btn {
  flex: 1;
}

.tla-inv-box {
  padding: 7px 9px;
  font-family: var(--tla-mono);
  font-size: 11px;
  color: var(--tla-fg);
  overflow-wrap: anywhere;
  background: var(--tla-bg-card);
  border: 1px solid var(--tla-border);
  border-radius: 7px;
}

.tla-inv-box.violated {
  color: var(--tla-danger);
  background: var(--tla-danger-soft);
  border-color: var(--tla-danger-border);
}

.tla-inv-desc {
  margin-top: 2px;
  opacity: 0.85;
}

.tla-var-table {
  display: grid;
  gap: 4px;
  font-family: var(--tla-mono);
  font-size: 11.5px;
}

.tla-var-row {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px;
  background: var(--tla-bg-card);
  border: 1px solid var(--tla-border);
  border-radius: 6px;
}

.tla-var-row.changed {
  background: var(--tla-accent-soft);
  border-color: var(--tla-accent);
}

.tla-var-row.bad {
  background: var(--tla-danger-soft);
  border-color: var(--tla-danger-border);
}

.tla-var-key {
  color: var(--tla-fg-muted);
}

.tla-var-val {
  font-weight: 600;
  color: var(--tla-fg);
}

.tla-var-row.bad .tla-var-val {
  color: var(--tla-danger);
}

.tla-trace-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.tla-trace-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 6px 8px;
  color: var(--tla-fg);
  text-align: left;
  appearance: none;
  cursor: pointer;
  background: var(--tla-bg-card);
  border: 1px solid var(--tla-border);
  border-radius: 6px;
  transition: border-color 0.15s, background 0.15s;
}

.tla-trace-item:hover {
  background: var(--tla-bg-card-hover);
  border-color: var(--tla-border-strong);
}

.tla-trace-item.active {
  border-color: var(--tla-fg);
}

.tla-trace-item.failing {
  background: var(--tla-danger-soft);
  border-color: var(--tla-danger);
}

.tla-trace-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--tla-mono);
  font-size: 10.5px;
  color: var(--tla-fg-faint);
}

.tla-trace-action {
  font-family: var(--tla-mono);
  font-size: 11.5px;
  font-weight: 600;
  color: var(--tla-fg);
}

.tla-trace-item.failing .tla-trace-action {
  color: var(--tla-danger);
}

@media (max-width: 960px) {
  .tla-brand-title {
    display: none;
  }

  .tla-workspace {
    grid-template-rows: 1fr 240px;
    grid-template-columns: 1fr;
  }

  .tla-inspector {
    border-top: 1px solid var(--tla-border);
    border-left: none;
  }

  .tla-minimap {
    display: none;
  }
}
</style>
