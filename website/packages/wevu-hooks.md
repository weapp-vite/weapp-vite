---
title: '@wevu/hooks'
description: 面向 Wevu 小程序的响应式组合式函数，直接读取页面可见性、窗口尺寸和网络状态并自动清理宿主监听。
keywords:
  - wevu
  - hooks
  - composables
  - 小程序
---

# @wevu/hooks

`@wevu/hooks` 提供面向 Wevu 小程序的轻量响应式组合式函数，底层复用 `@weapp-core/api`，不依赖浏览器 DOM 或全局插件，在 `setup()` 或 `effectScope()` 中自动释放宿主监听。

## 安装与最小用法

```bash
pnpm add @wevu/hooks wevu
```

```vue
<script setup lang="ts">
import { useNetworkStatus, usePageVisibility, useWindowSize } from '@wevu/hooks'

const visible = usePageVisibility()
const { width } = useWindowSize()
const { isOnline } = useNetworkStatus()
</script>

<template>
  <view v-if="visible">
    <text>{{ width ?? '未知' }}</text>
    <text v-if="isOnline === false">网络已断开</text>
  </view>
</template>
```

## 导出 API 与语义

| API | 返回值与语义 |
| --- | --- |
| `usePageVisibility()` | 只读布尔 `ref`；由当前页面 `onShow` / `onHide` 更新，首次 `onShow` 前为 `false`，不等同于应用级前后台状态。 |
| `useWindowSize()` | 返回只读 `width`、`height`（逻辑像素，宿主无数据时为 `undefined`），以及 `isSupported` 与 `stop()`。 |
| `useNetworkStatus()` | 返回只读 `isOnline`、`networkType`（统一小写，如支付宝 `NOTREACHABLE` 与微信 `none` 均规范为 `none`；未知状态保持 `undefined`，不误报为离线），以及 `isSupported` 与 `stop()`。 |

## 适用边界

- 仅暴露宿主可安全读取与成对解绑的能力；只有快照读取接口时仅读取初始值，不安装无法解绑的监听。
- 不把依赖浏览器 DOM 的 VueUse API 搬入小程序；在作用域外调用时需由调用方手动执行 `stop()`。
