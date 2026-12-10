# @wevu/hooks

用 Wevu 的响应式 API 读取小程序状态。无需安装 VueUse 或设置全局插件。

```sh
pnpm add @wevu/hooks wevu
```

在 Wevu 页面的同步 `setup()` 中调用：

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

| API | 返回值与语义 |
| --- | --- |
| `usePageVisibility()` | 只读布尔 ref；由当前页面的 `onShow` / `onHide` 更新，不等同于应用前后台状态。首次 `onShow` 前为 `false`。 |
| `useWindowSize()` | `width`、`height` 为只读 ref，单位为逻辑像素；没有宿主数据时为 `undefined`。 |
| `useNetworkStatus()` | `isOnline`、`networkType` 为只读 ref；查询尚无结果时为 `undefined`，不把未知当离线。只表示宿主网络状态，不探测业务服务器。 |

网络类型统一为小写，支付宝的 `NOTREACHABLE` 与微信的 `none` 都读作 `none`。宿主明确提供连接状态时优先使用该值；未提供时才按网络类型判断，`unknown` 保持未知。

窗口和网络 hooks 还返回 `isSupported` 和 `stop()`。能读取快照，或宿主提供完整的监听和解绑 API，`isSupported` 就为真。只有读取 API 时只读取初始快照；不安装无法解绑的监听。在 Wevu 的 `setup()` 或 `effectScope()` 中使用会自动清理；在作用域外使用时由调用方执行 `stop()`。

宿主能力复用现有 `@weapp-core/api`，不依赖浏览器全局，不注入额外 polyfill。不把 VueUse 中依赖 DOM 的 API 搬入小程序。
