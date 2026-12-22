<script setup lang="ts">
import type { Character } from './characters'
import type { Motion } from './motion'
import { computed } from 'wevu'
import { bodyImage } from './characters'
import { useBloub } from './motion'

const props = defineProps<{
  character: Character
  plush?: boolean
  state: Motion
  size: number
  paused?: boolean
}>()

const texture = computed(() => bodyImage(props.character, !!props.plush))
const eyes = useBloub(props)

defineComponentJson({ component: true })
</script>

<template>
  <view
    class="avatar" :class="[props.character, props.state, { paused: props.paused }]"
    :style="{ fontSize: `${props.size}px` }"
    aria-hidden="true"
  >
    <view class="body" :class="[{ textured: texture }]">
      <image v-if="texture" class="coat" :src="texture" />
      <view v-else class="trim" />
      <view v-if="eyes" class="projection">
        <view v-for="(style, index) in eyes" :key="index" class="projected-eye" :style="style" />
      </view>
      <view v-else class="face">
        <view class="eye" />
        <view class="eye" />
      </view>
      <view v-if="props.state === 'replying'" class="mouth" />
    </view>
    <view v-if="props.state === 'notify'" class="badge" />
    <view v-if="props.state === 'thinking'" class="dots">
      <view class="dot" /><view class="dot" /><view class="dot" />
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
</style>
