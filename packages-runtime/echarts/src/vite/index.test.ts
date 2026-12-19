import type { Plugin } from 'vite'
import { describe, expect, it, vi } from 'vitest'
import { wevuECharts } from './index'

function transform(plugin: Plugin, code: string, id = '/project/src/chart.ts') {
  const handler = plugin.transform
  if (typeof handler !== 'function') {
    throw new TypeError('Expected a transform handler.')
  }
  return handler.call({
    warn: vi.fn(),
    error(message: string) {
      throw new Error(message)
    },
  } as never, code, id, {
    moduleType: id.endsWith('.ts') ? 'ts' : 'js',
    rawId: id,
    attributes: {},
    phase: 'evaluation',
  })
}

describe('wevuECharts Vite plugin', () => {
  it('keeps axis pointers opt-in and respects an explicitly configured full grid', () => {
    const source = `
      import { defineEChartsOptions } from '@wevu/echarts/core'
      defineEChartsOptions({ xAxis: {}, yAxis: {}, series: [{ type: 'bar' }] })
    `
    const basic = transform(wevuECharts(), source)
    expect(basic).toContain('GridSimpleComponent')
    expect(basic).not.toContain('AxisPointerComponent')
    const interactive = source.replace('xAxis: {}', 'xAxis: { axisPointer: { show: true } }')
    expect(transform(wevuECharts(), interactive)).toContain('AxisPointerComponent')
    const full = transform(wevuECharts({ modules: ['GridComponent'] }), interactive)
    expect(full).toContain('GridComponent')
    expect(full).not.toContain('GridSimpleComponent')
    expect(full).not.toContain('AxisPointerComponent')
  })

  it('emits only the modules used by a static option', () => {
    const plugin = wevuECharts()
    const result = transform(plugin, `
      import { defineEChartsOptions } from '@wevu/echarts'
      export const option = defineEChartsOptions({ series: [{ type: 'pie' }], tooltip: {} })
    `)

    expect(result).toContain('from \'@wevu/echarts/modules\'')
    expect(result).toContain('PieChart')
    expect(result).toContain('TooltipComponent')
    expect(result).toContain('CanvasRenderer')
    expect(result).not.toContain('BarChart')
  })

  it('registers only reachable chart types for a conditional type in a typed option', () => {
    const result = transform(wevuECharts(), `
      import { defineEChartsOptions as define } from '@wevu/echarts/core'
      define(({ series: [{ type: bars ? 'bar' : (points ? 'scatter' : 'line' as const) }] } satisfies EChartsOption))
    `)
    expect(result).toContain('BarChart')
    expect(result).toContain('ScatterChart')
    expect(result).toContain('LineChart')
    expect(result).not.toContain('PieChart')
  })

  it('does not let a known branch or tooltip mask an unresolved chart type', () => {
    const source = `
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({ tooltip: {}, series: [{ type: bars ? 'bar' : fromApi }] })
    `
    expect(() => transform(wevuECharts({ modules: ['TooltipComponent'] }), source)).toThrow('dynamic series type')
    const result = transform(wevuECharts({ modules: ['LineChart'] }), source)
    expect(result).toContain('BarChart')
    expect(result).toContain('LineChart')
  })

  it.each([{}, { modules: ['TooltipComponent'] as const }])('requires a chart module for dynamic option data with %j', (options) => {
    const plugin = wevuECharts(options)
    expect(() => transform(plugin, `
      import { defineEChartsOptions } from '@wevu/echarts'
      const option = loadOption()
      defineEChartsOptions(option)
    `)).toThrow('dynamic option data requires an explicit modules list')
  })

  it('keeps configured modules out of the main package when only a subpackage uses charts', () => {
    const plugin = wevuECharts({ modules: ['BarChart'] })
    expect(transform(plugin, 'App({})', '/project/src/app.ts')).toBeNull()
    expect(transform(plugin, `
      <script setup>
      import { defineEChartsOptions } from '@wevu/echarts'
      </script>
      <template><view>Home</view></template>
    `, '/project/src/pages/home.vue')).toBeNull()

    const chart = transform(plugin, `
      import { defineEChartsOptions as options } from '@wevu/echarts'
      export const sales = options(loadSales())
    `, '/project/src/reports/sales.ts')
    expect(chart).toContain('BarChart')
    expect(chart).toContain('CanvasRenderer')
  })

  it('isolates dynamic chart dependencies across mini program subpackages', () => {
    const resolve = vi.fn((filename: string) => filename.endsWith('/sales.vue')
      ? ['BarChart', 'GridComponent'] as const
      : [])
    const plugin = wevuECharts({ modules: resolve })
    const page = `
      <script setup lang="ts">
      import { defineEChartsOptions } from '@wevu/echarts'
      const option = defineEChartsOptions(loadSales())
      </script>
    `
    expect(transform(plugin, 'App({})', '/src/app.ts')).toBeNull()
    const sales = transform(plugin, page, '/src/reports/sales.vue?wevu')
    expect(resolve).toHaveBeenCalledExactlyOnceWith('/src/reports/sales.vue')
    expect(sales).toContain('BarChart')
    expect(sales).toContain('GridComponent')
    const share = transform(plugin, page.replace('loadSales()', '{ series: [{ type: "pie" }] }'), '/src/share/index.vue')
    expect(share).toContain('PieChart')
    expect(share).not.toContain('BarChart')
    expect(share).not.toContain('GridComponent')
    expect(() => transform(plugin, page, '/src/share/index.vue')).toThrow('dynamic option data')
  })

  it('registers declared modules for dynamic data', () => {
    const plugin = wevuECharts({ modules: ['LineChart', 'TooltipComponent'] })
    const result = transform(plugin, `
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions(loadOption())
    `)

    expect(result).toContain('LineChart')
    expect(result).toContain('TooltipComponent')
    expect(result).toContain('CanvasRenderer')
  })

  it('analyzes option helpers inside a Vue script setup block', () => {
    const plugin = wevuECharts()
    const result = transform(plugin, `
      <script setup lang="ts">
      import { defineEChartsOptions } from '@wevu/echarts'
      const option = defineEChartsOptions({ series: [{ type: 'line' }] })
      </script>
      <template><view /></template>
    `, '/project/src/chart.vue')

    expect(result).toContain('from \'@wevu/echarts/modules\'')
    expect(result).toContain('LineChart')
    expect(result).toContain('defineEChartsOptions')
  })

  it('rejects unknown module names when creating the plugin', () => {
    expect(() => wevuECharts({ modules: ['NotAChart' as never] })).toThrow('Unknown ECharts module name')
  })
})
