<script setup lang="ts">
import { computed, onHide, onReady, onUnload, ref } from 'wevu'
import { createCutEffects } from './cutEffects'
import { readCanvasSurface } from './surface'
import { mountTicket } from './ticket'

definePageJson({ navigationBarTitleText: '砍价小铺' })

function yuan(cents: number) {
  return (cents / 100).toFixed(2)
}

let total = 0
const schedule = [2800, 2400, 2000, 1600, 1100].map((cents, index) => {
  total += cents
  return { number: index + 1, amount: yuan(cents), saved: total }
})
const step = ref(0)
const finished = computed(() => step.value === schedule.length)
const lastCut = computed(() => schedule[step.value - 1])
const saved = computed(() => lastCut.value?.saved ?? 0)
const balance = computed(() => yuan(total - saved.value))
const nextCut = computed(() => schedule[step.value]?.amount)
const progress = computed(() => Math.round(saved.value * 100 / total))
const meterStyle = computed(() => ({ transform: `scaleX(${progress.value / 100})` }))
const status = computed(() => {
  if (finished.value) {
    return '已砍到零，本轮结算完成。'
  }
  return lastCut.value ? `上一刀减了 ${lastCut.value.amount} 虚拟元` : '不用登录，一个人也能完成。'
})
const sceneUnavailable = ref(false)
const effectsUnavailable = ref(false)
const replayLocked = ref(false)
let ticket: ReturnType<typeof mountTicket> | undefined
let effects: ReturnType<typeof createCutEffects> | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let unloaded = false
let reduceMotion = false

function paint(phase: number) {
  ticket?.draw(step.value, phase)
  effects?.(phase, finished.value, step.value)
}

function stopMotion() {
  if (timer !== undefined) {
    clearTimeout(timer)
    timer = undefined
  }
  replayLocked.value = false
}

function animateCut() {
  stopMotion()
  if (reduceMotion || (!ticket && !effects)) {
    paint(1)
    return
  }
  const start = Date.now()
  const duration = finished.value ? 770 : 390
  replayLocked.value = finished.value
  function frame() {
    const phase = Math.min(1, (Date.now() - start) / duration)
    paint(phase)
    if (phase < 1) {
      timer = setTimeout(frame, 16)
    }
    else {
      timer = undefined
      replayLocked.value = false
    }
  }
  frame()
}

function cut() {
  if (!finished.value) {
    step.value++
    animateCut()
  }
}

function restart() {
  if (finished.value && !replayLocked.value) {
    step.value = 0
    paint(1)
  }
}

onReady(() => {
  if (import.meta.env.PLATFORM === 'web') {
    reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  const pixelRatio = Math.min(2, wx.getWindowInfo().pixelRatio)
  void readCanvasSurface(wx.createSelectorQuery(), '#ticket-3d', pixelRatio).then((surface) => {
    if (!unloaded) {
      ticket = mountTicket(surface)
      ticket.draw(step.value, 1)
    }
  }).catch(() => {
    if (!unloaded) {
      sceneUnavailable.value = true
    }
  })
  void readCanvasSurface(wx.createSelectorQuery(), '#cut-2d', pixelRatio).then((surface) => {
    if (!unloaded) {
      effects = createCutEffects(surface)
      effects(1, finished.value, step.value)
    }
  }).catch(() => {
    if (!unloaded) {
      effectsUnavailable.value = true
    }
  })
})

onHide(() => {
  stopMotion()
  paint(1)
})

onUnload(() => {
  unloaded = true
  stopMotion()
  ticket?.dispose()
  ticket = undefined
  effects = undefined
})
</script>

<template>
  <view class="activity">
    <view class="heading">
      <text class="eyebrow">五刀挑战 / 01</text>
      <text class="guest">游客试玩</text>
    </view>
    <text class="title">砍价小铺</text>
    <text class="intro">把一张虚拟价签砍到零。</text>

    <view class="ticket" :class="{ settled: finished }">
      <view class="ticket-head">
        <view class="ticket-number" aria-live="polite">
          <text class="ticket-label">{{ finished ? '本轮达标' : '还剩多少' }}</text>
          <text class="balance">{{ balance }}</text>
          <text class="ticket-unit">虚拟元</text>
        </view>
        <text class="ticket-kicker">每一刀都算数</text>
      </view>
      <view class="scene" aria-hidden="true">
        <view class="scene-grid" />
        <canvas v-if="!sceneUnavailable" id="ticket-3d" class="layer" type="webgl" />
        <text v-else class="scene-message">{{ finished ? '挑战完成' : '此环境不支持 3D 渲染' }}</text>
        <canvas v-if="!effectsUnavailable" id="cut-2d" class="layer" type="2d" />
      </view>
      <text v-if="effectsUnavailable" class="effects-note">当前环境无法显示切痕，砍价不受影响。</text>
      <view class="divider" />
      <view class="meter" aria-hidden="true">
        <view class="fill" :style="meterStyle" />
      </view>
      <view class="meter-labels">
        <text>砍价进度 {{ progress }}%</text>
        <text>已砍 {{ step }} / {{ schedule.length }} 刀</text>
      </view>
    </view>

    <view class="action-area">
      <text class="status" aria-live="polite">
        {{ status }}
      </text>
      <button v-if="finished" key="restart" class="action" :disabled="replayLocked" @tap="restart">
        再玩一局
      </button>
      <button v-else key="cut" class="action" @tap="cut">
        砍一刀 · 减 {{ nextCut }}
      </button>
    </view>

    <view class="rules">
      <text class="rules-title">五刀规则</text>
      <view class="cuts">
        <view v-for="cutItem in schedule" :key="cutItem.number" class="cut" :class="{ done: cutItem.number <= step }">
          <text class="cut-index">第 {{ cutItem.number }} 刀</text>
          <text class="cut-amount">−{{ cutItem.amount }}</text>
          <text class="cut-state">{{ cutItem.number <= step ? '已砍' : '待砍' }}</text>
        </view>
      </view>
      <text class="note">虚拟金额不兑换、不能提现。没有分享任务或额外砍价门槛。</text>
    </view>
  </view>
</template>

<style>
page {
  min-height: 100%;
  background-color: #f5f2e9;
}

.activity {
  --ink: #18382b;
  --muted: #496354;
  --paper: #f5f2e9;
  --line: #cbd4c5;
  --accent: #ccf579;

  box-sizing: border-box;
  width: 100%;
  max-width: 500px;
  min-height: 100vh;
  padding: 40rpx 36rpx 56rpx;
  margin: 0 auto;
  color: var(--ink);
  background: var(--paper);
}

.heading,
.ticket-head,
.meter-labels {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.eyebrow,
.guest,
.ticket-label,
.ticket-unit,
.meter-labels,
.status,
.cut-index,
.cut-state,
.note {
  font-size: 24rpx;
  line-height: 1.5;
}

.eyebrow {
  font-weight: 700;
  letter-spacing: 2rpx;
}

.guest {
  padding: 6rpx 18rpx;
  color: var(--muted);
  border: 1px solid var(--line);
  border-radius: 999rpx;
}

.title,
.intro,
.balance,
.status,
.rules-title,
.note {
  display: block;
}

.title {
  margin-top: 20rpx;
  font-size: 72rpx;
  font-weight: 800;
  line-height: 1.07;
}

.intro {
  margin-top: 12rpx;
  font-size: 30rpx;
  line-height: 1.5;
  color: var(--muted);
}

.ticket {
  padding: 30rpx;
  margin-top: 36rpx;
  overflow: hidden;
  color: #f3faea;
  background-color: #143428;
  border-radius: 24rpx;
}

.ticket-number {
  min-width: 0;
}

.ticket-label,
.ticket-unit,
.meter-labels {
  color: #c4d9be;
}

.balance {
  font-size: 84rpx;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: var(--accent);
}

.ticket-kicker {
  max-width: 38%;
  font-size: 24rpx;
  line-height: 1.5;
  color: #c4d9be;
  text-align: right;
}

.scene {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 272rpx;
  margin-top: 8rpx;
  overflow: hidden;
  isolation: isolate;
}

.scene-grid,
.layer {
  position: absolute;
  top: 0;
  left: 0;
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.scene-grid {
  background-image: linear-gradient(#ffffff14 1px, transparent 1px), linear-gradient(90deg, #ffffff14 1px, transparent 1px);
  background-size: 36rpx 36rpx;
  mask-image: radial-gradient(ellipse, #000 20%, transparent 72%);
}

.scene-message {
  font-size: 24rpx;
  color: #c4d9be;
}

.effects-note {
  display: block;
  font-size: 22rpx;
  color: #c4d9be;
  text-align: center;
}

.divider {
  margin: 24rpx 0;
  border-top: 1px dashed #749180;
}

.meter {
  height: 12rpx;
  overflow: hidden;
  background-color: #35634c;
  border-radius: 999rpx;
}

.fill {
  width: 100%;
  height: 100%;
  background-color: var(--accent);
  transform-origin: left center;
  transition: transform 160ms ease-out;
}

.meter-labels {
  margin-top: 12rpx;
}

.action-area {
  margin-top: 24rpx;
}

.status {
  min-height: 36rpx;
  color: var(--muted);
  text-align: center;
}

.action {
  width: 100%;
  min-height: 92rpx;
  padding: 14rpx 20rpx;
  margin-top: 12rpx;
  font-size: 32rpx;
  font-weight: 800;
  line-height: 1.45;
  color: var(--ink);
  background-color: var(--accent);
  border: 0;
  border-radius: 18rpx;
}

.action::after {
  border: 0;
}

.action:active {
  background-color: #bae062;
}

.action:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 3px;
}

.rules {
  padding-top: 26rpx;
  margin-top: 34rpx;
  border-top: 1px solid var(--line);
}

.rules-title {
  font-size: 30rpx;
  font-weight: 800;
}

.cuts {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8rpx;
  margin-top: 16rpx;
}

.cut {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12rpx 2rpx;
  color: var(--muted);
  text-align: center;
  border: 1px solid var(--line);
  border-radius: 12rpx;
}

.cut.done {
  color: var(--ink);
  background-color: #dfeccd;
  border-color: #afbda5;
}

.cut-amount {
  font-size: 24rpx;
  font-weight: 700;
  line-height: 1.5;
  color: var(--ink);
}

.note {
  margin-top: 20rpx;
  color: var(--muted);
}

.settled {
  outline: 2px solid #738c61;
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  .fill {
    transition: none;
  }
}
</style>
