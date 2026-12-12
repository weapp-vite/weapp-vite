# @wevu/echarts

Wevu 的 Apache ECharts 组件，支持小程序 canvas 2D、legacy canvas 和 Web canvas。

## 安装

```sh
pnpm add @wevu/echarts echarts
```

`@wevu/echarts` 只提供 Wevu 组件、平台适配和模块分析，ECharts 由宿主项目单独安装和提供。小程序构建需要把 ECharts 作为宿主 npm 入口纳入构建，或通过 `provideECharts()` 注入已经注册模块的 ECharts core 实例。

在 `vite.config.ts` 中加入自动模块分析插件。

```ts
import { wevuECharts } from '@wevu/echarts/vite'
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    npm: {
      include: ['echarts'],
    },
  },
  plugins: [wevuECharts()],
})
```

## 使用

```vue
<script setup lang="ts">
import { defineEChartsOptions, ECharts } from '@wevu/echarts'

const option = defineEChartsOptions({
  grid: { containLabel: true },
  tooltip: {},
  xAxis: { type: 'category', data: ['Mon', 'Tue', 'Wed'] },
  yAxis: { type: 'value' },
  series: [{ type: 'line', data: [120, 200, 150] }],
})
</script>

<template>
  <view class="chart-frame">
    <ECharts :option="option" autoresize />
  </view>
</template>

<style>
.chart-frame {
  display: block;
  width: 100%;
  height: 480rpx;
}
</style>
```

`defineEChartsOptions()` 只分析静态对象。接口返回的 option 需要显式注册模块。

```ts
import { registerEChartsModules } from '@wevu/echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

registerEChartsModules([LineChart, GridComponent, TooltipComponent, CanvasRenderer])
```

组件支持 `option`、`theme`、`initOptions`、`updateOptions`、`group`、`manualUpdate`、`autoresize`、`loading`、`visible`、`canvasType`、`disableScroll`、`supportHover` 和 `initDelay`。实例方法通过组件 ref 暴露，包含 `setOption`、`resize`、`dispatchAction`、`getDataURL`、`clear`、`dispose` 和 `toTempFilePath`。

需要完整 ECharts 模块时使用 `@wevu/echarts/auto`。生产小程序建议使用静态 option 分析或显式模块注册，以保持最小产物。
