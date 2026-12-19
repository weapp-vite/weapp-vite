---
title: '@wevu/echarts'
description: 在 Wevu 页面使用 Apache ECharts，配置 Vite 插件按需注册图表模块，绘制折线图并控制微信小程序的分包体积。
keywords:
  - Wevu
  - Apache ECharts
  - 小程序图表
  - 按需加载
  - Canvas
---

# @wevu/echarts

`@wevu/echarts` 适合在 Wevu 页面中展示趋势、排行和数据分布。组件负责画布、触摸事件和图表生命周期。需要自己组织精灵、场景或游戏循环时，参见 [@wevu/pixijs](/packages/wevu-pixijs)。

## 安装与最小用法

在已有的 Wevu 项目里，安装组件时会自动安装 Apache ECharts，无需单独添加 `echarts`：

```sh
pnpm add @wevu/echarts
```

::: details 版本尚未发布？在仓库里运行综合示例
```sh
pnpm install --frozen-lockfile
pnpm exec turbo run build --filter=@wevu/echarts...
pnpm --filter wevu-comprehensive-demo dev
```
:::

### 配置 Vite 插件

在 `vite.config.ts` 的 `plugins` 中加入 `wevuECharts()`。插件分析 `defineEChartsOptions()` 的参数，按图表类型和配置项注册模块。

```ts
import { wevuECharts } from '@wevu/echarts/vite'
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  plugins: [wevuECharts()],
})
```

### 绘制访问量折线图

从包根入口导入组件和配置函数。插件按需注册模块，组件默认使用 Canvas 引擎，小程序编译器自动生成 `usingComponents`。给父容器设置明确的高度，否则画布可能一直等不到有效尺寸。

```vue
<script setup lang="ts">
import { defineEChartsOptions, ECharts } from '@wevu/echarts'

const option = defineEChartsOptions({
  tooltip: { trigger: 'axis' },
  xAxis: { type: 'category', data: ['周一', '周二', '周三'] },
  yAxis: { type: 'value' },
  series: [{ id: 'visits', name: '访问量', type: 'line', data: [120, 200, 150] }],
})
</script>

<template>
  <view style="width: 100%; height: 480rpx;">
    <ECharts :option="option" autoresize />
  </view>
</template>
```

`autoresize` 让图表跟随容器尺寸变化。数据更新时，可用 `computed()` 生成新的 `option`。如果启用了 `manual-update`，组件只自动应用初始配置，后续更新需通过组件实例调用 `setOption()`。

## 动态配置与分包

如果只有数据来自接口，保留示例中的 `type: 'line'`，插件仍能识别折线图。如果整个配置都来自接口，构建时无法确定图表类型，需要在插件中列出可能用到的模块。例如，接口只返回带直角坐标系和提示框的柱状图时，将上面的插件调用改为：

```ts
wevuECharts({ modules: ['BarChart', 'GridComponent', 'TooltipComponent'] })
```

页面中仍需调用 `defineEChartsOptions(data)`。多个分包使用不同图表时，可将 `modules` 设为按源文件路径返回模块列表的函数。

- **微信分包**：把图表页与 `defineEChartsOptions()` 放在同一分包。主包页面需要展示分包图表时，可在页面中用 `provideEChartsBundle()` 异步加载，避免把引擎打进主包。
- **自定义引擎**：页面提供的 `provideECharts()` 或 `provideEChartsLoader()` 优先于默认引擎，普通页面无需调用。
- **长列表**：用 `init-on-visible` 延迟到图表首次可见时再创建画布。需要滚出后释放实例时，使用 `dispose-on-exit`。
- **完整引擎**：`@wevu/echarts/auto` 提供完整 ECharts 入口。对包体积敏感的小程序优先使用按需注册。

画布兼容性、图片导出和大数据更新见[包 README](https://github.com/weapp-vite/weapp-vite/tree/main/packages-runtime/echarts)。可运行代码见[综合示例的图表页](https://github.com/weapp-vite/weapp-vite/tree/main/apps/wevu-comprehensive-demo/src/pages/echarts)和[图表画廊](https://github.com/weapp-vite/weapp-vite/tree/main/apps/wevu-comprehensive-demo/src/pages/chart-gallery)。
