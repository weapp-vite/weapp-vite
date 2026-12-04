<script setup lang="ts">
import type { Mesh3D } from '@wevu/graphics/3d'
import { getWeappCanvas } from '@wevu/graphics'
import { Container2D, createRenderer2D, Rect2D } from '@wevu/graphics/2d'
import { createBoxGeometry, createRenderer3D } from '@wevu/graphics/3d'
import { onReady, onUnload, ref } from 'wevu'

definePageJson({ navigationBarTitleText: 'Wevu 2D / 3D' })

const status2D = ref('正在读取画布')
const status3D = ref('正在读取画布')
const ready2D = ref(false)
const ready3D = ref(false)
let unloaded = false
let renderer2D: ReturnType<typeof createRenderer2D> | undefined
let renderer3D: ReturnType<typeof createRenderer3D> | undefined
let group: Container2D | undefined
let cube: Mesh3D | undefined

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

async function mount2D(pixelRatio: number) {
  try {
    const { node, width, height } = await getWeappCanvas(wx.createSelectorQuery(), '#scene-2d')
    if (unloaded) {
      return
    }
    const renderer = createRenderer2D(node)
    renderer.resize(width, height, pixelRatio)
    const scene = new Container2D()
    scene.x = width / 2
    scene.y = height / 2
    const rect = new Rect2D(112, 72, '#4655cc')
    rect.x = -56
    rect.y = -36
    scene.addChild(rect)
    const accent = new Rect2D(42, 42, '#ffb350')
    accent.x = 29
    accent.y = -47
    accent.alpha = 0.8
    scene.addChild(accent)
    renderer.stage.addChild(scene)
    renderer.render()
    renderer2D = renderer
    group = scene
    ready2D.value = true
    status2D.value = '已绘制两个矩形'
  }
  catch (error) {
    if (!unloaded) {
      status2D.value = errorMessage(error)
    }
  }
}

async function mount3D(pixelRatio: number) {
  try {
    const { node, width, height } = await getWeappCanvas(wx.createSelectorQuery(), '#scene-3d')
    if (unloaded) {
      return
    }
    renderer3D = createRenderer3D(node)
    renderer3D.resize(width, height, pixelRatio)
    cube = renderer3D.createMesh(createBoxGeometry(1.8))
    cube.rotation = [0.35, 0.55, 0]
    renderer3D.render([cube])
    ready3D.value = true
    status3D.value = '已绘制彩色立方体'
  }
  catch (error) {
    if (!unloaded) {
      renderer3D?.dispose()
      renderer3D = undefined
      cube = undefined
      status3D.value = errorMessage(error)
    }
  }
}

function rotate2D() {
  if (group && renderer2D) {
    group.rotation += Math.PI / 8
    renderer2D.render()
  }
}

function rotate3D() {
  if (cube && renderer3D) {
    cube.rotation[1] += Math.PI / 8
    renderer3D.render([cube])
  }
}

onReady(() => {
  if (typeof wx === 'undefined') {
    status2D.value = status3D.value = '此示例需要微信小程序 Canvas'
    return
  }
  const pixelRatio = wx.getWindowInfo?.().pixelRatio ?? 1
  void mount2D(pixelRatio)
  void mount3D(pixelRatio)
})

onUnload(() => {
  unloaded = true
  renderer3D?.dispose()
  renderer3D = undefined
  cube = undefined
  renderer2D = undefined
  group = undefined
})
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
        <canvas id="scene-2d" class="surface" type="2d" />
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
        <canvas id="scene-3d" class="surface" type="webgl" />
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
