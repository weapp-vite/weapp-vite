import type { EChartsAutoResize, EChartsInstance } from '@wevu/echarts'
import type { Plugin } from 'vite'
import { canvasEngine, defineEChartsOptions, ECharts, provideECharts, provideEChartsOption, useEChartsGroup } from '@wevu/echarts'
import { registerEChartsModules } from '@wevu/echarts/core'
import { wevuECharts } from '@wevu/echarts/vite'
import * as echarts from 'echarts/core'
import { expectAssignable, expectError, expectType } from 'tsd'

const option = defineEChartsOptions({
  series: [{ type: 'line', data: [1, 2, 3] }],
})

expectType<typeof option>(option)
expectAssignable<EChartsAutoResize>({ throttle: 50 })
expectType<typeof ECharts>(ECharts)
expectType<void>(registerEChartsModules([]))
expectType<void>(provideECharts(canvasEngine))
expectType<void>(provideECharts(echarts))
expectError(provideECharts({ init: echarts.init }))
expectType<void>(provideEChartsOption(option))
expectType<string>(useEChartsGroup())
expectType<Plugin>(wevuECharts())
expectType<Plugin>(wevuECharts({
  modules: filename => filename.endsWith('/sales.vue') ? ['BarChart', 'GridComponent'] : [],
}))

declare const chart: EChartsInstance
expectType<void>(chart.showLoading({ text: '加载中' }))
expectType<void>(chart.showLoading('default', { showSpinner: false }))
expectType<void>(chart.hideLoading())
expectType<void>(chart.dispose())
expectAssignable<EChartsInstance['setOption']>(chart.setOption)
