<script setup lang="ts">
import type { BloubCharacter, BloubPreset } from '@wevu/bloub'
import { Bloub } from '@wevu/bloub'
import { computed, onHide, onShow, ref } from 'wevu'
import glasses from './glasses.jpg'
import hoodie from './hoodie.jpg'
import mecha from './mecha.jpg'
import peach from './peach.png'
import star from './star.png'
import starlight from './starlight.jpg'

definePageJson({ navigationBarTitleText: 'Wevu 头像' })

const bots = [
  { id: 'glasses', name: '镜框团' },
  { id: 'hoodie', name: '暮帽团' },
  { id: 'mecha', name: '机核团' },
  { id: 'starlight', name: '星芒团' },
] as const
const basics = [
  { id: 'ghost', name: '幽灵' },
  { id: 'cloud', name: '云朵' },
  { id: 'octopus', name: '章鱼' },
  { id: 'jellyfish', name: '水母' },
  { id: 'triangle', name: '三角' },
  { id: 'droplet', name: '水滴' },
  { id: 'squircle', name: '圆角方' },
  { id: 'capsule', name: '胶囊' },
  { id: 'circle', name: '圆形' },
  { id: 'pebble', name: '卵石' },
  { id: 'hexagon', name: '六边形' },
  { id: 'square', name: '方形' },
  { id: 'diamond', name: '菱形' },
  { id: 'pentagon', name: '五边形' },
] as const satisfies readonly { id: BloubCharacter, name: string }[]
const styles = [
  { id: 'plush', label: '毛绒' },
  { id: 'flat', label: '扁平' },
] as const
const variant = ref<(typeof styles)[number]['id']>('plush')
const basic = ref(true)
const choices = computed(() => basic.value ? basics : bots)
const selectedBot = ref(0)
const selectedShape = ref(0)
const bot = computed(() => basic.value ? basics[selectedShape.value] : bots[selectedBot.value])

function selectBot(index: number) {
  if (basic.value) {
    selectedShape.value = index
  }
  else {
    selectedBot.value = index
  }
}

const states = [
  { id: 'idle', label: '待机' },
  { id: 'thinking', label: '思考中' },
  { id: 'replying', label: '回复中' },
  { id: 'wink', label: '眨眼' },
  { id: 'wide', label: '惊讶' },
  { id: 'notify', label: '通知' },
  { id: 'asleep', label: '困倦' },
  { id: 'failed', label: '失败' },
  { id: 'spin', label: '转身' },
] as const
const state = ref<(typeof states)[number]>(states[0])
const paused = ref(false)
const hidden = ref(false)
onHide(() => {
  hidden.value = true
})
onShow(() => {
  hidden.value = false
})
const sharedStates = states.slice(0, 3)
const availableStates = computed(() => basic.value ? states : sharedStates)
const activeState = computed(() => availableStates.value.find(item => item.id === state.value.id) ?? states[0])
const characters = {
  mint: {
    character: 'ghost',
    color: '#4FD1C5',
    plush: true,
    eyeColor: '#1E3A5F',
    eyeStyle: 'arc',
    eyeScale: 1.2,
    expression: 'happy',
    follow: true,
    animation: { duration: 2400, frames: [{ y: 0 }, { y: -5, rotate: -5 }, { rotate: 4 }] },
  },
  peach: {
    character: 'ghost',
    bodySrc: peach,
    eyeSrc: star,
    eyeBox: { x: 50, y: 54, width: 92 },
    eyeScale: 1.6,
    follow: true,
    animation: { duration: 1500, frames: [{ rotate: -6 }, { rotate: 6, scale: 1.04 }] },
  },
} satisfies Record<string, BloubPreset>
const wink = ref(false)
const members = [
  { name: 'sonofmagic', portrait: glasses },
  { name: 'daguanren21', portrait: hoodie },
  { name: 'Airkro', portrait: mecha },
  { name: 'qirong77', portrait: starlight },
]

const selectedMember = ref<(typeof members)[number]>()
</script>

<template>
  <view class="page avatars">
    <view class="heading">
      <text>Bot 助手</text>
      <button class="motion" @tap="paused = !paused">{{ paused ? '开启动画' : '暂停动画' }}</button>
    </view>
    <view class="stage">
      <view class="controls">
        <button id="basic" :class="{ selected: basic }" @tap="basic = true">Bloub 基础</button>
        <button id="original" :class="{ selected: !basic }" @tap="basic = false">原创团子</button>
      </view>
      <view class="controls material">
        <button v-for="item in styles" :id="item.id" :key="item.id" :class="{ selected: variant === item.id }" @tap="variant = item.id">
          {{ item.label }}
        </button>
      </view>
      <Bloub :character="bot.id" :plush="variant === 'plush'" :state="activeState.id" :size="148" :paused="paused || hidden || !!selectedMember" />
      <text class="status">{{ bot.name }} · {{ activeState.label }}</text>
      <view class="controls motions">
        <button v-for="item in availableStates" :id="item.id" :key="item.id" :class="{ selected: activeState.id === item.id }" @tap="state = item">
          {{ item.label }}
        </button>
      </view>
    </view>
    <view class="choices">
      <button v-for="(item, index) in choices" :id="item.id" :key="item.id" :class="{ chosen: bot.id === item.id }" @tap="selectBot(index)">
        <Bloub :character="item.id" :plush="variant === 'plush'" state="idle" :size="36" paused />
        <text>{{ item.name }}</text>
      </button>
    </view>
    <view class="heading">自定义角色</view>
    <view class="custom">
      <view id="mint" @tap="wink = !wink">
        <Bloub id="mint-avatar" :preset="characters.mint" :state="wink ? 'wink' : 'idle'" :size="112" :paused="paused || hidden || !!selectedMember" />
        <text>薄荷团 · 点击眨眼</text>
      </view>
      <view id="peach">
        <Bloub id="peach-avatar" :preset="characters.peach" :size="112" :paused="paused || hidden || !!selectedMember" />
        <text>蜜桃团 · 触摸跟随</text>
      </view>
    </view>
    <view class="heading">团队与贡献者</view>
    <view class="members">
      <button v-for="member in members" :key="member.name" @tap="selectedMember = member">
        <image class="portrait" :src="member.portrait" mode="aspectFill" />
        <text>{{ member.name }}</text>
      </button>
    </view>
    <button v-if="selectedMember" class="preview" aria-label="关闭头像预览" @tap="selectedMember = undefined">
      <image class="enlarged" :src="selectedMember.portrait" mode="aspectFill" />
      <text>{{ selectedMember.name }}</text>
    </button>
  </view>
</template>

<style>
.avatars { padding: 32rpx 36rpx 64rpx; }
.heading { display: flex; align-items: center; justify-content: space-between; margin-bottom: 24rpx; font-size: 36rpx; font-weight: 600; }
.avatars button { padding: 0; margin: 0; font-size: 26rpx; font-weight: 500; line-height: 1.5; color: inherit; background: transparent; border-radius: 20rpx; }
.avatars button::after { border: 0; }
.avatars .motion { width: auto; padding: 14rpx; color: #5345ad; }
.stage { display: flex; flex-direction: column; align-items: center; padding: 32rpx; background: #f0efff; border-radius: 36rpx; }
.status { margin: 16rpx 0 32rpx; font-size: 30rpx; font-weight: 600; }
.controls, .choices, .members { display: flex; width: 100%; }
.controls { padding: 6rpx; background: #e2dff8; border-radius: 24rpx; }
.controls button { flex: 1; padding: 18rpx 0; }
.controls .selected { color: #49399d; background: #fff; }
.motions { flex-wrap: wrap; }
.motions button { flex: 0 0 33.33%; padding: 12rpx 0; }
.material { width: 62%; margin-top: 18rpx; }
.material button { padding: 10rpx 0; }
.choices { flex-wrap: wrap; column-gap: 2.66%; margin: 24rpx 0 56rpx; }
.choices button, .members button { display: flex; flex-direction: column; gap: 12rpx; align-items: center; padding: 16rpx 0; }
.choices button { width: 23%; }
.choices .chosen { color: #49399d; background: #f0efff; box-shadow: inset 0 0 0 3rpx #7568cb; }
.members { flex-wrap: wrap; }
.members button { flex-direction: row; width: 50%; font-size: 24rpx; }
.portrait { width: 92rpx; height: 92rpx; border-radius: 50%; }
.avatars .preview { position: fixed; inset: 0; z-index: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100%; font-size: 34rpx; color: white; background: rgb(20 19 44 / 88%); border-radius: 0; }
.enlarged { width: 480rpx; height: 480rpx; margin-bottom: 32rpx; border-radius: 50%; }
.custom { display: flex; justify-content: space-around; margin-bottom: 48rpx; font-size: 24rpx; text-align: center; }
.custom > view { display: flex; flex-direction: column; gap: 12rpx; align-items: center; }
</style>
