<script setup lang="ts">
import type { Container2D } from '@wevu/graphics/2d'
import type { Mesh3D, Scene3D } from '@wevu/graphics/3d'
import { createGraphicsPage } from '@wevu/graphics'
import { createRenderer2D } from '@wevu/graphics/2d'
import { createScene3D } from '@wevu/graphics/3d'
import { onHide, onReady, onResize, onShow, onUnload, ref } from 'wevu'

definePageJson({ navigationBarTitleText: 'Wevu 2D / 3D' })

const status2D = ref('正在读取画布')
const status3D = ref('正在读取画布')
const ready2D = ref(false)
const ready3D = ref(false)
const graphics = createGraphicsPage({ onReady, onShow, onHide, onUnload, onResize })
let group: Container2D | undefined
let stage: Container2D | undefined
let space: Scene3D | undefined
let cube: Mesh3D | undefined
let cancel2D: (() => void) | undefined
let cancel3D: (() => void) | undefined

const flat = graphics.mount('#scene-2d', createRenderer2D, (scene) => {
  const shapes = group = scene.stage.group()
  shapes.rect({ x: -56, y: -36, width: 112, height: 72, color: '#4655cc' })
  shapes.rect({ x: 29, y: -47, width: 42, height: 42, color: '#ffb350', alpha: 0.8 })
  stage = scene.stage
  ready2D.value = true
  status2D.value = '已绘制两个矩形'
  return ({ width, height }) => {
    shapes.x = width / 2
    shapes.y = height / 2
  }
}, (error) => {
  ready2D.value = false
  status2D.value = String(error)
})

const solid = graphics.mount('#scene-3d', createScene3D, (scene) => {
  space = scene
  cube = scene.box({ size: [1.8, 1.8, 1.8], rotation: [0.35, 0.55, 0] })
  ready3D.value = true
  status3D.value = '已绘制彩色立方体'
}, (error) => {
  ready3D.value = false
  status3D.value = String(error)
})

function rotate2D() {
  const shapes = group
  if (shapes) {
    cancel2D?.()
    const rotation = shapes.rotation
    cancel2D = graphics.animate(220, (progress) => {
      shapes.rotation = rotation + progress * Math.PI / 8
    })
  }
}

function rotate3D() {
  const mesh = cube
  if (mesh) {
    cancel3D?.()
    const rotation = mesh.rotation[1]
    cancel3D = graphics.animate(220, (progress) => {
      mesh.rotation[1] = rotation + progress * Math.PI / 8
    })
  }
}

function tap2D(event: WechatMiniprogram.TouchEvent) {
  const point = flat.point(event)
  if (point && stage?.hitTest(point.x, point.y)) {
    rotate2D()
  }
}

function tap3D(event: WechatMiniprogram.TouchEvent) {
  const point = solid.point(event)
  if (point && cube && space?.pick(point.x, point.y) === cube) {
    rotate3D()
  }
}
</script>

<template>
  <view class="page">
    <view class="header">
      <text class="title">
        Wevu 2D / 3D
      </text>
      <text class="subtitle">
        两个独立的微信画布，分别使用 Canvas 2D 和 WebGL。
      </text>
    </view>
    <view class="cards">
      <view class="card">
        <text class="card-title">2D 场景树</text>
        <canvas id="scene-2d" class="surface" type="2d" @touchend="tap2D" />
        <view class="status" :class="{ success: ready2D }">
          {{ status2D }}
        </view>
        <view class="card-actions">
          <button class="btn" :disabled="!ready2D" @tap="rotate2D">
            旋转矩形组
          </button>
        </view>
      </view>
      <view class="card">
        <text class="card-title">3D 透视渲染</text>
        <canvas id="scene-3d" class="surface" type="webgl" @touchend="tap3D" />
        <view class="status" :class="{ success: ready3D }">
          {{ status3D }}
        </view>
        <view class="card-actions">
          <button class="btn" :disabled="!ready3D" @tap="rotate3D">
            旋转立方体
          </button>
        </view>
      </view>
    </view>
  </view>
</template>

<style>
@import '../shared/page.css';

.surface {
  display: block;
  width: 100%;
  height: 176px;
  margin-top: 16rpx;
  background: #eef1ff;
  border-radius: 12rpx;
}
</style>
