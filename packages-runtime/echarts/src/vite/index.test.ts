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
  } as never, code, id)
}

describe('wevuECharts Vite plugin', () => {
  it('emits only the modules used by a static option', () => {
    const plugin = wevuECharts()
    const result = transform(plugin, `
      import { defineEChartsOptions } from '@wevu/echarts'
      export const option = defineEChartsOptions({ series: [{ type: 'pie' }], tooltip: {} })
    `)

    expect(result).toContain('from \'echarts/charts\'')
    expect(result).toContain('PieChart')
    expect(result).toContain('TooltipComponent')
    expect(result).toContain('CanvasRenderer')
    expect(result).not.toContain('BarChart')
  })

  it('requires modules for dynamic option data', () => {
    const plugin = wevuECharts()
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

    expect(result).toContain('from \'echarts/charts\'')
    expect(result).toContain('LineChart')
    expect(result).toContain('defineEChartsOptions')
  })

  it('rejects unknown module names when creating the plugin', () => {
    expect(() => wevuECharts({ modules: ['NotAChart' as never] })).toThrow('Unknown ECharts module name')
  })
})
