<script setup lang="ts">
import type { GraphicsSceneAssets, GraphicsTouchBinding } from '@wevu/pixijs'
import type { FlatEffect } from './flatEffects'
import type { SpaceEffect } from './spaceEffects'
import { animateProgress, createAnimationSlot, loopProgress, useGraphicsPage } from '@wevu/pixijs'
import { createRenderer2D } from '@wevu/pixijs/2d'
import { createTapGesture } from '@wevu/pixijs/game'
import { computed, onReady, onUnload, ref } from 'wevu'
import { createFlatEffects } from './flatEffects'
import { slashDuration, slashStill } from './slashEffect'
import { createSpaceEffects } from './spaceEffects'
import { createStudioBackdrop } from './studioBackdrop'

const burstDuration = 1.15

const webgl = import.meta.env.PLATFORM !== 'alipay'
const effects = [
  { id: 'slash', name: '次元斩', type: 'WebGL 3D', description: '点按释放刀光，横向拖动舞台观察刀光与晶片的景深。' },
  { id: 'fountain', name: '粒子喷泉', type: 'WebGL 3D', description: '点按喷泉周围的地面移动发射器，观察重力和阻力下的轨迹。' },
  { id: 'helix', name: '双螺旋', type: 'WebGL 3D', description: '点按舞台，从另一侧观察两股上升的粒子流。' },
  { id: 'campfire', name: '篝火烟雾', type: 'Canvas 2D', description: '火焰重叠处更亮，烟雾散开后淡出。' },
  { id: 'burst', name: '点击爆发', type: 'Canvas 2D', description: '点按舞台，火花从触点向四周扩散。' },
] as const

type Mode = FlatEffect | SpaceEffect
const modes = webgl ? effects : effects.filter(effect => effect.type === 'Canvas 2D')
const active = ref<Mode>(webgl ? 'slash' : 'burst')
const current = computed(() => modes.find(mode => mode.id === active.value)!)
const isSpace = computed(() => current.value.type === 'WebGL 3D')
const isSlash = computed(() => active.value === 'slash')
const paused = ref(import.meta.env.PLATFORM === 'web' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
const density = ref(80)
const gravity = ref(95)
const drag = ref(65)
const guides = ref(true)
const controlsOpen = ref(false)
const native = import.meta.env.PLATFORM === 'weapp'
const chromeInset = ref(0)
onReady(() => {
  if (native) {
    chromeInset.value = wx.getMenuButtonBoundingClientRect().bottom
  }
})
const error3D = ref(false)
const error2D = ref(false)
const graphics = useGraphicsPage()
let backdrop: ReturnType<typeof createStudioBackdrop> | undefined
let space: ReturnType<typeof createSpaceEffects> | undefined
let flat: ReturnType<typeof createFlatEffects> | undefined
let flatAssets: GraphicsSceneAssets | undefined
let spaceAssets: GraphicsSceneAssets | undefined
let fountainTouch: GraphicsTouchBinding | undefined
const playback = createAnimationSlot()
onUnload(playback.stop)
let phase = 1
let resumeOneShot = false
let stageDrag: { identifier: number, startX: number, startY: number, lastX?: number } | undefined
let blockStageTap = false

function loops(mode: Mode) {
  return mode !== 'slash' && mode !== 'burst'
}

function modeDisabled(mode: typeof modes[number]) {
  return mode.type === 'WebGL 3D' ? error3D.value : error2D.value
}

function updateBackdrop() {
  backdrop?.update(isSpace.value && !isSlash.value ? space?.project : undefined, active.value === 'fountain' && guides.value, gravity.value / 10, drag.value / 100)
}

function paint() {
  const effect = active.value
  if (effect === 'slash' || effect === 'fountain' || effect === 'helix') {
    space?.paint(effect, phase, density.value / 100, gravity.value / 10, drag.value / 100)
  }
  else {
    flat?.paint(effect, phase)
  }
}

function paintAt(progress: number) {
  phase = progress
  paint()
}

function runLoop() {
  const assets = isSpace.value ? spaceAssets : flatAssets
  if (!assets) {
    return
  }
  playback.play((finish) => {
    graphics.update(paint)
    return loopProgress(assets, 7.8, paintAt, { startAt: phase, onError: finish })
  })
}

function playOneShot(assets: GraphicsSceneAssets, duration: number, startAt = 0) {
  resumeOneShot = false
  playback.play((finish) => {
    if (startAt === 0) {
      graphics.update(() => paintAt(0))
    }
    return animateProgress(assets, duration, paintAt, { startAt, onComplete: finish, onError: finish })
  })
}

function toggleAnimation() {
  paused.value = !paused.value
  if (paused.value) {
    resumeOneShot = !loops(active.value) && playback.playing
    playback.stop()
    if (isSlash.value && !resumeOneShot) {
      phase = slashStill
      graphics.update(paint)
    }
  }
  else if (loops(active.value)) {
    runLoop()
  }
  else if (resumeOneShot) {
    const assets = isSlash.value ? spaceAssets : flatAssets
    resumeOneShot = false
    if (assets) {
      playOneShot(assets, isSlash.value ? slashDuration : burstDuration, phase)
    }
  }
}

function playSlash() {
  const assets = spaceAssets
  if (!assets) {
    return
  }
  if (paused.value) {
    resumeOneShot = false
    playback.stop()
    phase = slashStill
    graphics.update(paint)
  }
  else {
    playOneShot(assets, slashDuration)
  }
}

function fire(x?: number, y?: number) {
  const assets = flatAssets
  if (!flat || !assets) {
    return
  }
  if (x !== undefined && y !== undefined) {
    flat.aim(x, y)
  }
  else {
    flat.resetAim()
  }
  if (paused.value) {
    resumeOneShot = false
    playback.stop()
    phase = 0.34
    graphics.update(paint)
  }
  else {
    playOneShot(assets, burstDuration)
  }
}

function renderLayer(isActive: () => boolean, draw: (active: boolean) => void) {
  let presented = false
  return () => {
    const active = isActive()
    // 微信画布可能仍合成上一帧；切出时先提交一次透明帧。
    if (active || presented) {
      draw(active)
      presented = active
    }
  }
}

graphics.mount('#studio-surface', (canvas) => {
  const layer = createStudioBackdrop(canvas)
  return { ...layer, render: renderLayer(() => !isSlash.value, layer.render) }
}, (layer) => {
  backdrop = layer
  updateBackdrop()
}, () => {
  backdrop = undefined
})

const flatSurface = graphics.mount('#flat-surface', (canvas) => {
  const renderer = createRenderer2D(canvas)
  return {
    ...renderer,
    render: renderLayer(() => !isSpace.value, (active) => {
      renderer.stage.visible = active
      renderer.render()
    }),
  }
}, ({ stage }, assets) => {
  const layer = flat = createFlatEffects(stage)
  flatAssets = assets
  if (!paused.value && !isSpace.value && loops(active.value) && !playback.playing) {
    runLoop()
  }
  return (size) => {
    layer.resize(size)
    paint()
  }
}, () => {
  flat = undefined
  flatAssets = undefined
  error2D.value = true
  if (!isSpace.value) {
    playback.stop()
  }
})

const flatTouch = flatSurface.bindTouch({
  input(kind, x, y) {
    if (kind === 'end' && active.value === 'burst') {
      fire(x, y)
    }
  },
})

function changeMode(mode: Mode) {
  if (active.value === mode || modeDisabled(modes.find(entry => entry.id === mode)!)) {
    return
  }
  flatTouch.reset()
  fountainTouch?.reset()
  playback.stop()
  resumeOneShot = false
  stageDrag = undefined
  blockStageTap = false
  active.value = mode
  phase = loops(mode) ? 0.24 : 1
  controlsOpen.value = false
  updateBackdrop()
  if (loops(mode) && !paused.value) {
    runLoop()
  }
  else {
    graphics.update(paint)
  }
}

if (webgl) {
  const surface = graphics.mount('#space-surface', (canvas) => {
    const scene = createSpaceEffects(canvas)
    return { scene, resize: scene.resize, dispose: scene.dispose, render: renderLayer(() => isSpace.value, scene.render) }
  }, ({ scene }, assets) => {
    space = scene
    spaceAssets = assets
    if (!paused.value && isSpace.value && loops(active.value) && !playback.playing) {
      runLoop()
    }
    return () => graphics.update(() => {
      updateBackdrop()
      paint()
    })
  }, () => {
    space = undefined
    spaceAssets = undefined
    error3D.value = true
    if (isSpace.value) {
      playback.stop()
    }
    updateBackdrop()
    if (isSpace.value && !error2D.value) {
      changeMode('campfire')
    }
  })
  fountainTouch = surface.bindTouch({
    input: createTapGesture({
      pick: () => active.value === 'fountain' ? true : undefined,
      onTap(_, x, y) {
        if (space?.placeFountain(x, y)) {
          graphics.update(() => {
            paint()
            updateBackdrop()
          })
        }
      },
    }),
  })
}

function orbit(delta = Math.PI / 5) {
  graphics.update(() => {
    space?.orbit(delta)
    updateBackdrop()
    paint()
  })
}

function startDrag(event: WechatMiniprogram.TouchEvent) {
  if (active.value === 'fountain') {
    fountainTouch?.start(event)
    return
  }
  if (!isSlash.value) {
    return
  }
  if (stageDrag) {
    blockStageTap = true
    return
  }
  const point = event.changedTouches[0]
  if (point) {
    blockStageTap = event.touches.length > 1
    stageDrag = { identifier: point.identifier, startX: point.clientX, startY: point.clientY }
  }
}

function moveDrag(event: WechatMiniprogram.TouchEvent) {
  if (active.value === 'fountain') {
    fountainTouch?.move(event)
    return
  }
  const currentDrag = stageDrag
  if (!currentDrag) {
    return
  }
  const point = event.changedTouches.find(point => point.identifier === currentDrag.identifier)
  if (!point) {
    return
  }
  const dx = Math.abs(point.clientX - currentDrag.startX)
  blockStageTap ||= dx >= 8 || Math.abs(point.clientY - currentDrag.startY) >= 8
  if (currentDrag.lastX === undefined && dx < 8) {
    return
  }
  orbit(((currentDrag.lastX ?? currentDrag.startX) - point.clientX) * 0.014)
  currentDrag.lastX = point.clientX
}

function endDrag(event: WechatMiniprogram.TouchEvent) {
  if (active.value === 'fountain') {
    if (event.type === 'touchcancel') {
      fountainTouch?.cancel(event)
    }
    else {
      fountainTouch?.end(event)
    }
    return
  }
  const currentDrag = stageDrag
  if (!currentDrag) {
    return
  }
  const point = event.changedTouches.find(point => point.identifier === currentDrag.identifier)
  if (!point) {
    return
  }
  stageDrag = undefined
  blockStageTap ||= event.type === 'touchcancel'
    || Math.abs(point.clientX - currentDrag.startX) >= 8
    || Math.abs(point.clientY - currentDrag.startY) >= 8
}

function tapSpaceStage() {
  if (active.value === 'helix') {
    orbit()
  }
  else if (isSlash.value && !stageDrag && !blockStageTap) {
    // 宿主 tap 按实际命中派发；H5 合成的 touchend 可能来自画布外。
    playSlash()
  }
}

function changeDensity(event: { detail: { value: number } }) {
  density.value = event.detail.value
  graphics.update(paint)
}

function changeGravity(event: { detail: { value: number } }) {
  gravity.value = event.detail.value
  graphics.update(() => {
    updateBackdrop()
    paint()
  })
}

function changeDrag(event: { detail: { value: number } }) {
  drag.value = event.detail.value
  graphics.update(() => {
    updateBackdrop()
    paint()
  })
}

function toggleGuides() {
  guides.value = !guides.value
  graphics.update(updateBackdrop)
}
</script>

<template>
  <view class="lab" :class="{ native, 'slash-mode': isSlash }" :style="{ '--chrome-inset': `${chromeInset}px` }">
    <view class="stage" :class="{ 'slash-stage': isSlash }">
      <canvas id="studio-surface" type="2d" class="surface backdrop" aria-hidden="true" />
      <canvas
        id="flat-surface"
        type="2d"
        class="surface"
        :class="{ hidden: isSpace }"
        @touchstart="flatTouch.start"
        @touchmove="flatTouch.move"
        @touchend="flatTouch.end"
        @touchcancel="flatTouch.cancel"
      />
      <canvas
        v-if="webgl"
        id="space-surface"
        type="webgl"
        class="surface"
        :class="{ hidden: !isSpace }"
        @touchstart="startDrag"
        @touchmove="moveDrag"
        @touchend="endDrag"
        @touchcancel="endDrag"
        @tap="tapSpaceStage"
      />
    </view>

    <view class="chrome">
      <view class="masthead">
        <view>
          <text class="wordmark">WEVU / MOTION STUDIES</text>
          <text class="title">粒子实验台</text>
        </view>
        <view class="stage-label">
          <text class="badge">{{ current.type }}</text>
          <text v-if="paused" class="paused">静帧</text>
        </view>
      </view>
      <view class="tabs">
        <button
          v-for="mode in modes"
          :key="mode.id"
          class="tab"
          :class="{ selected: active === mode.id, unavailable: modeDisabled(mode) }"
          :disabled="modeDisabled(mode)"
          :aria-pressed="active === mode.id"
          @tap="changeMode(mode.id)"
        >
          {{ mode.name }}
        </button>
      </view>
    </view>

    <view class="panel">
      <view class="panel-head">
        <view class="panel-name">
          <text class="effect-title">{{ current.name }}</text>
          <text class="description">{{ current.description }}</text>
        </view>
        <button v-if="active === 'fountain'" class="control primary settings" :aria-expanded="controlsOpen" @tap="controlsOpen = !controlsOpen">
          {{ controlsOpen ? '收起参数' : '调节参数' }}
        </button>
      </view>
      <view v-if="active === 'fountain' && controlsOpen" class="sliders">
        <view class="field">
          <view class="field-label"><text>发射密度</text><text>{{ density }}%</text></view>
          <slider class="range" :value="density" :min="20" :max="100" :step="5" active-color="#8263b1" background-color="#ebe3f3" block-color="#fff" :block-size="16" aria-label="发射密度" @change="changeDensity" />
        </view>
        <view class="field">
          <view class="field-label"><text>重力</text><text>{{ gravity }}%</text></view>
          <slider class="range" :value="gravity" :min="70" :max="145" :step="5" active-color="#8263b1" background-color="#ebe3f3" block-color="#fff" :block-size="16" aria-label="重力" @change="changeGravity" />
        </view>
        <view class="field">
          <view class="field-label"><text>阻力</text><text>{{ drag }}%</text></view>
          <slider class="range" :value="drag" :min="0" :max="100" :step="5" active-color="#8263b1" background-color="#ebe3f3" block-color="#fff" :block-size="16" aria-label="阻力" @change="changeDrag" />
        </view>
      </view>
      <text v-if="error3D || error2D" class="notice">
        {{ error3D ? '此设备未能启动 WebGL，仍可体验可用的 2D 效果。' : '此设备未能启动 Canvas 2D。' }}
      </text>
      <view class="actions">
        <button v-if="active === 'burst'" class="control primary" @tap="fire()">中央发射</button>
        <button v-else-if="isSlash" class="control primary" @tap="playSlash">释放斩击</button>
        <button v-else class="control" @tap="toggleAnimation">{{ paused ? '播放动画' : '暂停动画' }}</button>
        <button v-if="isSlash || active === 'helix'" class="control" @tap="orbit()">旋转视角</button>
        <button v-if="active === 'fountain'" class="control" :aria-pressed="guides" @tap="toggleGuides">{{ guides ? '隐藏标注' : '显示标注' }}</button>
        <button v-if="isSlash || active === 'burst'" class="control" @tap="toggleAnimation">{{ paused ? '启用动画' : '暂停动画' }}</button>
      </view>
    </view>
  </view>
</template>

<style src="./lab.css"></style>
