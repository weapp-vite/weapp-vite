import type { EChartsAutoResize, EChartsInstance } from '@wevu/echarts'
import type { Plugin } from 'vite'
import { defineEChartsOptions, ECharts, provideEChartsOption } from '@wevu/echarts'
import { registerEChartsModules } from '@wevu/echarts/core'
import { wevuECharts } from '@wevu/echarts/vite'
import { expectAssignable, expectType } from 'tsd'

const option = defineEChartsOptions({
  series: [{ type: 'line', data: [1, 2, 3] }],
})

expectType<typeof option>(option)
expectAssignable<EChartsAutoResize>({ throttle: 50 })
expectType<typeof ECharts>(ECharts)
expectType<void>(registerEChartsModules([]))
expectType<void>(provideEChartsOption(option))
expectType<Plugin>(wevuECharts())
expectType<Plugin>(wevuECharts({
  modules: filename => filename.endsWith('/sales.vue') ? ['BarChart', 'GridComponent'] : [],
}))

declare const chart: EChartsInstance
expectType<void>(chart.dispose())
expectAssignable<EChartsInstance['setOption']>(chart.setOption)
