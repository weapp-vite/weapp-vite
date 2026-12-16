import { parseSync } from 'oxc-parser'
import { describe, expect, it } from 'vitest'
import { findOptionCalls, getHelperNames, resolveOptionModules, validateEChartsModules } from './analyzer'

function analyze(source: string) {
  const program = parseSync('option.ts', source, { lang: 'ts', sourceType: 'module' }).program as never
  const helpers = getHelperNames(program)
  const calls = findOptionCalls(program, helpers)
  return calls.map(option => resolveOptionModules(option))
}

describe('ECharts option module analysis', () => {
  it('resolves chart series and option components from a static option', () => {
    const [result] = analyze(`
      import { defineEChartsOptions as chartOptions } from '@wevu/echarts'
      export const option = chartOptions({
        title: { text: 'Traffic' },
        tooltip: {},
        xAxis: { type: 'category' },
        yAxis: { type: 'value' },
        series: [{ type: 'line', data: [2, 4, 6] }],
      })
    `)

    expect(result?.modules).toEqual(['CanvasRenderer', 'GridComponent', 'LineChart', 'TitleComponent', 'TooltipComponent'])
    expect(result?.unknownSeries).toEqual([])
  })

  it('registers both conditional series branches without treating data as charts', () => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({
        series: [
          { type: 'line', data: [{ type: 'pie', value: 2 }] },
          ...(compare ? [{ type: 'bar' as const }] : [{ type: 'scatter' }]),
        ],
      })
    `)
    expect(result?.modules).toEqual(['BarChart', 'CanvasRenderer', 'LineChart', 'ScatterChart'])
  })

  it.each([
    ['{ type: "inside" }', 'DataZoomInsideComponent'],
    ['[{ type: "slider" }, { type: "slider" }]', 'DataZoomSliderComponent'],
    ['[{ type: "inside" }, { type: "slider" }]', 'DataZoomComponent'],
    ['{ type: "inside", ...settings }', 'DataZoomComponent'],
    ['settings', 'DataZoomComponent'],
  ])('selects the zoom implementation for %s', (dataZoom, expected) => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({ dataZoom: ${dataZoom}, series: [{ type: 'line' }] })
    `)
    expect(result?.modules).toEqual(['CanvasRenderer', expected, 'LineChart'])
  })

  it.each([
    ['{}', 'LegendPlainComponent'],
    ['[{ type: "plain" }, { top: 20 }]', 'LegendPlainComponent'],
    ['{ type: "scroll" as const }', 'LegendScrollComponent'],
    ['[{ type: "plain" }, { type: "scroll" }]', 'LegendComponent'],
    ['{ type: mode }', 'LegendComponent'],
    ['{ ...settings }', 'LegendComponent'],
    ['settings', 'LegendComponent'],
  ])('selects the legend implementation for %s', (legend, expected) => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({ legend: ${legend}, series: [{ type: 'line' }] })
    `)
    expect(result?.modules).toEqual(['CanvasRenderer', expected, 'LineChart'])
  })

  it('does not register components named by dataset columns', () => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({
        dataset: { source: [{ title: 'A', legend: 'B', transform: 9, tooltip: 3 }] },
        series: [{ type: 'pie' }],
      })
    `)
    expect(result?.modules).toEqual(['CanvasRenderer', 'DatasetComponent', 'PieChart'])
  })

  it.each([
    '{ transform: { type: "filter", config: { dimension: "title" } } }',
    '[{ source: rows }, { transform: [{ type: "filter" }, { type: "sort" }] }]',
    '[{ source: rows }, ...(ranked ? [{ transform: sort }] : [])]',
    'ranked ? { ...{ transform: sort } } : { source: rows }',
  ])('loads transforms only from the dataset configuration: %s', (dataset) => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({ dataset: ${dataset}, series: [{ type: 'pie' }] })
    `)
    expect(result?.modules).toEqual(['CanvasRenderer', 'DatasetComponent', 'PieChart', 'TransformComponent'])
  })

  it('keeps module analysis scoped to imported helper bindings', () => {
    expect(analyze(`
      const defineEChartsOptions = (value: unknown) => value
      defineEChartsOptions({ series: [{ type: 'line' }] })
    `)).toEqual([])
  })

  it('reports series types without a static registration mapping', () => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({ series: [{ type: 'radialTree' }] })
    `)
    expect(result?.unknownSeries).toEqual(['radialTree'])
  })

  it('deduplicates explicit modules and rejects unknown names', () => {
    expect(validateEChartsModules(['LineChart', 'LineChart', 'GridComponent'])).toEqual(['GridComponent', 'LineChart'])
    expect(() => validateEChartsModules(['ImaginaryChart'])).toThrow('Unknown ECharts module name')
  })
})
