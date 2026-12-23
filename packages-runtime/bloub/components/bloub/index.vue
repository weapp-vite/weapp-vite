<script setup lang="ts">
import type { BloubProps } from '../../index'
import { computed } from 'wevu'
import { resolveAppearance, useTint } from './appearance'
import { bodyImage } from './characters'
import { useBloub } from './motion'

// 原生 String、Number、Boolean 会给未传的属性补空串、0、false，无法区分预设和显式覆盖。
const props: BloubProps = defineProps({
  preset: null,
  color: null,
  eyeColor: null,
  eyeScale: null,
  eyeStyle: null,
  eyeBox: null,
  expression: null,
  follow: null,
  bodySrc: null,
  eyeSrc: null,
  animation: null,
  character: null,
  state: null,
  size: null,
  plush: null,
  paused: null,
})
const config = computed(() => resolveAppearance(props))
const texture = computed(() => config.value.bodySrc || bodyImage(config.value.character, config.value.plush))
const tinted = useTint(() => texture.value, () => config.value.color, () => config.value.plush || !!config.value.bodySrc)
const { eyes, transform, touchStart, touchMove, touchEnd } = useBloub(() => config.value)
const bodyStyle = computed(() => ({
  color: config.value.eyeColor,
  backgroundColor: texture.value ? '' : config.value.color,
}))

defineComponentJson({ component: true })
</script>

<template>
  <view
    class="avatar"
    :class="[config.character, config.state, { paused: config.paused }]"
    :style="{ fontSize: `${config.size}px` }"
    aria-hidden="true"
    @touchstart="touchStart"
    @touchmove="touchMove"
    @touchend="touchEnd"
    @touchcancel="touchEnd"
  >
    <canvas v-if="texture && config.color && !tinted" class="tint-canvas" type="2d" />
    <view class="motion" :style="transform">
      <view class="body" :class="{ textured: texture }" :style="bodyStyle">
        <image v-if="texture" class="coat" :src="tinted || texture" />
        <view v-else class="trim" />
        <view v-if="config.eyeScale" :class="[config.eyeSrc ? 'bitmap' : `${config.eyeStyle}-eye`]">
          <view v-if="eyes" class="projection">
            <view v-for="(style, index) in eyes" :key="index" class="projected-eye" :style="style">
              <image v-if="config.eyeSrc" class="coat" :src="config.eyeSrc" />
            </view>
          </view>
          <view v-else class="face" :style="{ fontSize: `${config.eyeScale}em` }">
            <view class="eye"><image v-if="config.eyeSrc" class="coat" :src="config.eyeSrc" /></view>
            <view class="eye"><image v-if="config.eyeSrc" class="coat" :src="config.eyeSrc" /></view>
          </view>
        </view>
        <view v-if="config.state === 'replying'" class="mouth" />
      </view>
      <view v-if="config.state === 'notify'" class="badge" />
      <view v-if="config.state === 'thinking'" class="dots">
        <view class="dot" /><view class="dot" /><view class="dot" />
      </view>
    </view>
  </view>
</template>

<style>
.avatar {
  position: relative;
  width: 1em;
  height: 1em;
  color: #212938;
}

.body {
  position: absolute;
  inset: 16% 9% 7%;
  background: #899eb9;
  border-radius: 49% 51% 45% 42% / 60% 59% 38% 40%;
  box-shadow: inset 0 -.05em 0 rgb(0 0 0 / 9%);
  transform-origin: center bottom;
  animation: breathe 3.6s ease-in-out infinite;
}

.face {
  position: absolute;
  inset: 35% 9% 31%;
  display: flex;
  align-items: center;
  justify-content: space-around;
}

.eye {
  width: .115em;
  height: .13em;
  background: currentcolor;
  border-radius: 50%;
  animation: blink 4.5s infinite;
}

.glasses .eye {
  border: .045em solid #eef6ff;
  border-radius: 45%;
  box-shadow: 0 0 0 .048em #212938;
}

.glasses .trim {
  position: absolute;
  inset: 49% 42% 45%;
  background: #212938;
}

.hoodie .body {
  color: white;
  background: #d95b8f;
  border-radius: 55% 55% 40% 40% / 70% 70% 35% 35%;
  box-shadow: inset 0 .06em 0 .102em #493553;
}

.hoodie .trim {
  position: absolute;
  bottom: 2%;
  left: 30%;
  width: .073em;
  height: .073em;
  background: white;
  border-radius: 50%;
  box-shadow: .25em 0 white;
}

.mecha .body {
  color: white;
  background: #302842;
  border-radius: 36%;
  box-shadow: inset 0 .13em #bac5da;
}

.mecha .trim {
  position: absolute;
  top: 0;
  left: 41%;
  width: .15em;
  height: .15em;
  background: #ff405d;
  border-radius: 50%;
}

.starlight .body {
  color: #23365c;
  background: #fff9ed;
  box-shadow: inset 0 -.05em #e6dece, 0 0 0 .018em #23365c;
}

.starlight .trim {
  position: absolute;
  top: -.055em;
  left: 39%;
  width: .18em;
  height: .18em;
  background: #ffca44;
  border-radius: 30% 0;
  transform: rotate(45deg);
}

.avatar .textured {
  inset: 0;
  background: transparent;
  box-shadow: none;
}
.coat { position: absolute; inset: 0; width: 100%; height: 100%; }
.textured .face { inset: 37% 25%; }
.textured .eye { width: .085em; height: .175em; }
.glasses .textured .face { inset: 37.5% 16.67% 36.5%; }
.hoodie .textured .face, .mecha .textured .face { top: 42%; bottom: 32%; }
.starlight .textured .face { top: 44.5%; bottom: 29.5%; }

.glasses .textured .eye, .hoodie .textured .eye,
.mecha .textured .eye, .starlight .textured .eye {
  width: .11em;
  height: .11em;
  background: radial-gradient(circle at 32% 30%, white 15%, transparent 18%), currentcolor;
  border: none;
  border-radius: 50%;
  box-shadow: inset -.01em -.015em .02em rgb(0 0 0 / 15%);
}
.hoodie .textured .mouth, .mecha .textured .mouth, .starlight .textured .mouth { top: 68%; }
.thinking .face { transform: translate(.02em, -.018em); }

.dots {
  position: absolute;
  top: 5%;
  right: 0;
  display: flex;
  justify-content: space-between;
  width: 32%;
}

.dot {
  width: .08em;
  height: .08em;
  background: #5950c9;
  border-radius: 50%;
  animation: bounce 1s ease-in-out infinite;
}
.dot:nth-child(2) { animation-delay: .13s; }
.dot:nth-child(3) { animation-delay: .26s; }

.mouth {
  position: absolute;
  top: 65%;
  left: 43%;
  width: 14%;
  height: 12%;
  background: currentcolor;
  border-radius: 30% 30% 70% 70%;
  animation: talk .45s ease-in-out infinite;
}
.textured .mouth { top: 62%; left: 45%; width: 10%; height: 7%; }
.projection { position: absolute; inset: 0; }
.projected-eye { position: absolute; background: currentcolor; border-radius: 1em; }

.badge {
  position: absolute;
  top: 16%;
  right: 19%;
  width: .15em;
  height: .15em;
  background: #fa3856;
  border: .025em solid white;
  border-radius: 50%;
  animation: bounce 1s ease-in-out infinite;
}
.failed .body { animation: shake .8s ease; }
.asleep .body { animation-duration: 5s; }
.paused .body, .paused .eye, .paused .mouth, .paused .dot, .paused .badge { animation-play-state: paused; }

@keyframes shake {
  20%, 60% { transform: translateX(-.045em) rotate(-4deg); }
  40%, 80% { transform: translateX(.045em) rotate(4deg); }
}

@keyframes breathe { 50% { transform: scale(.98, 1.04); } }

@keyframes blink { 0%, 45%, 51%, 100% { transform: scaleY(1); } 48% { transform: scaleY(.1); } }

@keyframes bounce { 50% { transform: translateY(-.055em); } }

@keyframes talk { 50% { transform: scaleY(.28); } }
.tint-canvas { position: absolute; left: -10000px; width: 1px; height: 1px; pointer-events: none; }
.motion { position: absolute; inset: 0; }
.eye { position: relative; }
.avatar .bitmap .eye, .bitmap .projected-eye { background: transparent; }
.avatar .dot-eye .eye { height: .115em; }

.avatar .arc-eye .eye, .arc-eye .projected-eye {
  box-sizing: border-box;
  background: transparent;
  border: none;
  border-top: .028em solid currentcolor;
  border-radius: 50%;
  box-shadow: none;
}
</style>
