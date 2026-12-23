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

在 Wevu 页面用 Apache ECharts 绘制趋势、排行和分布。组件管理画布、触摸和图表生命周期。需要自己绘制图形、处理拖动时，选 [@wevu/pixijs](/packages/wevu-pixijs)。

<WevuExtensions demo="echarts" />

## 安装与最小用法

在已有的 Wevu 项目里，安装组件时会自动安装 Apache ECharts，无需单独添加 `echarts`：

```sh
pnpm add @wevu/echarts
```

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

用 `ref` 保存选中的时间段，`computed` 生成新的图表配置。点击按钮切换两周数据，无需销毁重建图表。

```vue
<script setup lang="ts">
import { defineEChartsOptions, ECharts } from '@wevu/echarts'
import { computed, ref } from 'wevu'

const lastWeek = ref(false)
const option = computed(() => defineEChartsOptions({
  tooltip: { trigger: 'axis', renderMode: 'richText', confine: true },
  xAxis: { type: 'category', data: ['一', '二', '三', '四', '五', '六', '日'] },
  yAxis: { type: 'value' },
  series: [{
    id: 'visits',
    type: 'line',
    smooth: true,
    lineStyle: { color: '#088468' },
    areaStyle: { color: '#b7eddb' },
    data: lastWeek.value
      ? [108, 78, 155, 117, 178, 136, 212]
      : [46, 84, 63, 129, 105, 157, 182],
  }],
}))

function switchWeek() {
  lastWeek.value = !lastWeek.value
}
</script>

<template>
  <view>
    <button @tap="switchWeek">{{ lastWeek ? '上周' : '本周' }}</button>
    <view style="width: 100%; height: 480rpx;">
      <ECharts :option="option" autoresize />
    </view>
  </view>
</template>
```

## 更新与注意事项

| 场景 | 做法 |
| --- | --- |
| 首屏图表空白 | 给父容器明确的宽高。`autoresize` 跟随尺寸变化，但不会替你撑开容器。 |
| 数据量大 | 开启 `shallow-update` 并替换整个 `option` 引用，不要只修改数组元素。 |
| 手动控制刷新 | 开启 `manual-update` 后只自动应用初始配置，后续用组件实例的 `setOption()`。 |
| 配置包含函数 | 用 `provideEChartsOption('visits', getter)` 提供配置，模板传 `option-key="visits"`，不要通过小程序属性传递函数。 |

## 动态配置与分包

如果只有数据来自接口，保留示例中的 `type: 'line'`，插件仍能识别折线图。如果整个配置都来自接口，构建时无法确定图表类型，需要在插件中列出可能用到的模块。例如，接口只返回带直角坐标系和提示框的柱状图时，将上面的插件调用改为：

```ts
wevuECharts({ modules: ['BarChart', 'GridComponent', 'TooltipComponent'] })
```

页面中仍需调用 `defineEChartsOptions(data)`。多个分包使用不同图表时，可将 `modules` 设为按源文件路径返回模块列表的函数。

- **微信分包**：把图表页与 `defineEChartsOptions()` 放在同一[普通分包](/guide/subpackage)。主包需要展示图表时，可用 `provideEChartsBundle()` 异步加载，见[分包加载示例](https://github.com/weapp-vite/weapp-vite/tree/main/apps/wevu-comprehensive-demo/src/pages/chart-loader)。
- **自定义引擎**：页面提供的 `provideECharts()` 或 `provideEChartsLoader()` 优先于默认引擎，普通页面无需调用。
- **长列表**：用 `init-on-visible` 延迟到图表首次可见时再创建画布。需要滚出后释放实例时，使用 `dispose-on-exit`。
- **完整引擎**：`@wevu/echarts/auto` 提供完整 ECharts 入口。对包体积敏感的小程序优先使用按需注册。

画布兼容性、图片导出和大数据更新见[包 README](https://github.com/weapp-vite/weapp-vite/tree/main/packages-runtime/echarts)。可运行代码见[综合示例的图表页](https://github.com/weapp-vite/weapp-vite/tree/main/apps/wevu-comprehensive-demo/src/pages/echarts)和[图表画廊](https://github.com/weapp-vite/weapp-vite/tree/main/apps/wevu-comprehensive-demo/src/pages/chart-gallery)。
