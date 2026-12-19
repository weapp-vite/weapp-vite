import * as charts from 'echarts/charts'
import { parseSync } from 'oxc-parser'
import { describe, expect, it } from 'vitest'
import { findOptionCalls, getOptionHelpers, resolveOptionModules, validateEChartsModules } from './analyzer'

function analyze(source: string) {
  const program = parseSync('option.ts', source, { lang: 'ts', sourceType: 'module' }).program as never
  const { names } = getOptionHelpers(program)
  const calls = findOptionCalls(program, names)
  return calls.map(option => resolveOptionModules(option))
}

describe('ECharts option module analysis', () => {
  it.each(Object.keys(charts))('selects %s without registering unrelated chart types', (name) => {
    const type = name.charAt(0).toLowerCase() + name.slice(1, -'Chart'.length)
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts/core'
      defineEChartsOptions({ series: [{ type: '${type}' }] })
    `)
    expect(result?.modules.filter(module => module.endsWith('Chart'))).toEqual([name])
    expect(result?.unknownSeries).toEqual([])
  })

  it('loads the graph overview only when a thumbnail is declared', () => {
    const [plain, overview, responsive] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart({ series: [{ type: 'graph' }] })
      chart({ thumbnail: { seriesIndex: 0 }, series: [{ type: 'graph' }] })
      chart({ baseOption: { series: [{ type: 'graph' }] }, media: [{ option: { thumbnail: {} } }] })
    `)
    expect(plain?.modules).not.toContain('ThumbnailComponent')
    expect(overview?.modules).toContain('ThumbnailComponent')
    expect(responsive?.modules).toContain('ThumbnailComponent')
  })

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

    expect(result?.modules).toEqual(['CanvasRenderer', 'GridSimpleComponent', 'LineChart', 'TitleComponent', 'TooltipComponent'])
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
    ['enabled ? [{ type: "slider" }] : []', 'DataZoomSliderComponent'],
    ['[...(enabled ? [] : [{ type: "inside" }])]', 'DataZoomInsideComponent'],
    ['enabled ? { type: "inside" } : { type: "slider" }', 'DataZoomComponent'],
    ['enabled ? [] : settings', 'DataZoomComponent'],
    ['{ start: 20, end: 80 }', 'DataZoomSliderComponent'],
    ['[{ start: 10 }, { type: "slider" }]', 'DataZoomSliderComponent'],
    ['[{ start: 10 }, { type: "inside" }]', 'DataZoomComponent'],
    ['{ type: mode }', 'DataZoomComponent'],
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
    ['wide ? { top: 10 } : [{ type: "plain" }]', 'LegendPlainComponent'],
    ['[...(more ? [{ type: "scroll" }] : []), { type: "plain" }]', 'LegendComponent'],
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

  it.each([
    ['{ min: 0, max: 100 }', 'VisualMapContinuousComponent'],
    ['enabled ? { pieces: [{ lt: 5 }] } : []', 'VisualMapPiecewiseComponent'],
    ['{ type: "piecewise" }', 'VisualMapPiecewiseComponent'],
    ['{ type: "continuous", splitNumber: 4 }', 'VisualMapContinuousComponent'],
    ['{ categories: ["A", "B"], calculable: true }', 'VisualMapPiecewiseComponent'],
    ['{ pieces: [{ gt: 10 }] }', 'VisualMapPiecewiseComponent'],
    ['{ splitList: [{ start: 10 }] }', 'VisualMapPiecewiseComponent'],
    ['{ pieces: [], splitNumber: 3 }', 'VisualMapContinuousComponent'],
    ['{ splitNumber: 3 }', 'VisualMapPiecewiseComponent'],
    ['{ splitNumber: 3, calculable: true }', 'VisualMapContinuousComponent'],
    ['{ pieces: [...ranges] }', 'VisualMapComponent'],
    ['{ splitNumber: count }', 'VisualMapComponent'],
    ['{ type: mode }', 'VisualMapComponent'],
    ['[{ min: 0 }, { pieces: [{ lt: 5 }] }]', 'VisualMapComponent'],
  ])('selects the visual mapping implementation for %s', (visualMap, expected) => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({ visualMap: ${visualMap}, series: [{ type: 'scatter' }] })
    `)
    expect(result?.modules).toEqual(['CanvasRenderer', 'ScatterChart', expected])
  })

  it.each([
    ['markPoint: { data: [{ type: "max" }] }', ['MarkPointComponent']],
    ['markArea: show ? { data: ranges } : null', ['MarkAreaComponent']],
    ['markLine: config', ['MarkLineComponent']],
    ['markPoint: null, markArea: false, markLine: show ? null : false', []],
  ] as const)('selects only active marker components for %s', (markers, expected) => {
    const [result] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart({ series: [{ type: 'line', ${markers} }] })
    `)
    expect(result?.modules.filter(name => name.startsWith('Mark'))).toEqual(expected)
    expect(result?.unknownSeries).toEqual([])
  })

  it('omits empty component lists without dropping adjacent entries', () => {
    const [result] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart({ legend: [], visualMap: active ? [] : [], dataZoom: [{ type: 'inside' }, ...[]], series: [{ type: 'line' }] })
    `)
    expect(result?.modules).toEqual(['CanvasRenderer', 'DataZoomInsideComponent', 'LineChart'])
  })

  it('distinguishes tooltip dimensions from a real tooltip', () => {
    const [mapped, interactive] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart({ series: [{ type: 'line', encode: { tooltip: [1, 2] } }] })
      chart({ tooltip: {}, series: [{ type: 'line', encode: { tooltip: [1, 2] } }] })
    `)
    expect(mapped?.modules).not.toContain('TooltipComponent')
    expect(interactive?.modules).toContain('TooltipComponent')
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

  it('collects base, media and timeline series without interpreting data rows as options', () => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({
        baseOption: { timeline: {}, series: [{ type: 'line', data: [{ series: [{ type: 'pie' }] }] }] },
        options: [{ series: [{ data: [1, 2] }] }, { series: [{ type: 'bar' }] }],
        media: [
          { query: { minWidth: 420 }, option: { series: { type: 'scatter' } } },
          { option: { series: [{ label: { show: false } }] } },
        ],
      })
    `)
    expect(result?.modules).toEqual(['BarChart', 'CanvasRenderer', 'LineChart', 'ScatterChart', 'TimelineComponent'])
    expect(result?.dynamicSeries).toBe(false)
  })

  it('reports unresolved and unsupported series inside conditional media entries', () => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({
        series: { type: 'line' },
        media: [...(wide ? [{ option: { series: [{ type: fromApi }] } }] : [{ option: { series: { type: 'unknownChart' } } }])],
      })
    `)
    expect(result?.dynamicSeries).toBe(true)
    expect(result?.unknownSeries).toEqual(['unknownChart'])
  })

  it('registers matrix pies from a map callback without treating its data as series', () => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({
        matrix: { x: { data: months }, y: { data: channels } },
        series: rows.map((row, i) => ({
          type: 'pie' as const, coordinateSystem: 'matrix', coord: [i, 0],
          data: row.map(value => ({ type: 'bar', value })),
        })),
      })
    `)
    expect(result?.modules).toEqual(['CanvasRenderer', 'MatrixComponent', 'PieChart'])
    expect(result?.dynamicSeries).toBe(false)
  })

  it.each([
    ['{ grid: { containLabel: true } }', true],
    ['{ grid: [{}, { containLabel: compact }] }', true],
    ['{ grid: { ...(compact ? { containLabel: true } : {}) } }', true],
    ['{ grid: { containLabel: compact ? false : null } }', false],
    ['{ grid: Array.from(rows, () => ({ containLabel: true })) }', true],
    ['{ baseOption: { grid: {} }, media: [{ option: { grid: { containLabel: true } } }] }', true],
    ['{ options: [{ grid: { containLabel: true } }] }', true],
    ['{ grid: { containLabel: false } }', false],
    ['{ grid: { outerBoundsMode: "same", outerBoundsContain: "axisLabel" } }', false],
    ['{ grid: layout, series: [{ type: "bar", data: [{ containLabel: true }] }] }', false],
  ] as const)('selects the legacy label layout only for matching grid options: %s', (source, expected) => {
    const [result] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart(${source})
    `)
    expect(result?.modules.includes('LegacyGridContainLabel')).toBe(expected)
    expect(result?.dynamicSeries).toBe(false)
  })

  it('selects only the series returned by Array.from and checks generated axes', () => {
    const [result] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart({
        xAxis: Array.from({ length: 2 }, () => ({ breaks: [{ start: 1, end: 3 }] })),
        series: Array.from(rows, (row, i) => ({
          type: i ? 'line' : 'bar',
          data: Array.from(row, value => ({ type: 'pie', value })),
        })),
      })
    `)
    expect(result?.modules).toEqual(['AxisBreak', 'BarChart', 'CanvasRenderer', 'GridSimpleComponent', 'LineChart'])
    expect(result?.dynamicSeries).toBe(false)
  })

  it.each([
    ['{ ...(bars ? { series: [{ type: \"bar\" }] } : { series: { type: \"pie\" } }) }', ['BarChart', 'PieChart']],
    ['{ series: { type: \"pie\", ...(bars && { type: \"bar\" }) } }', ['BarChart', 'PieChart']],
    ['{ series: { type: \"line\", ...(bars ? { type: \"bar\" } : { type: \"pie\" }) } }', ['BarChart', 'PieChart']],
    ['{ series: { type: \"line\" }, ...{ ...{ series: { type: \"pie\" } } } }', ['PieChart']],
    ['{ ...{ series: { type: \"pie\" } }, series: { type: \"bar\" } }', ['BarChart']],
    ['{ baseOption: { series: { type: \"bar\" } }, media: [{ option: { ...(wide && { series: { type: \"line\" } }) } }] }', ['BarChart', 'LineChart']],
  ] as const)('selects reachable series through object spreads: %s', (source, charts) => {
    const [result] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart(${source})
    `)
    expect(result?.modules.filter(name => name.endsWith('Chart'))).toEqual(charts)
    expect(result?.dynamicSeries).toBe(false)
  })

  it('includes layout and transition features attached to conditional series fragments', () => {
    const [result] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart({ series: { ...(bars
        ? { type: 'bar', universalTransition: true }
        : { type: 'pie', labelLayout: { hideOverlap: true } }) } })
    `)
    expect(result?.modules).toEqual(['BarChart', 'CanvasRenderer', 'LabelLayout', 'PieChart', 'UniversalTransition'])
  })

  it('keeps the explicit module requirement for an unresolved spread branch', () => {
    const [result] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart({ series: { ...(bars ? { type: 'bar' } : fromApi) } })
    `)
    expect(result?.modules).toContain('BarChart')
    expect(result?.dynamicSeries).toBe(true)
  })

  it('collects branch returns but ignores returns from nested data helpers', () => {
    const [result] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart({
        xAxis: Array.from(rows, function (row) { return { jitter: 5 } }),
        series: rows.map((row) => {
          function format() { return { type: 'pie' } }
          const data = row.map(value => { return { type: 'gauge', value } })
          if (row.points) return { type: 'scatter', data }
          return { type: 'bar', labelLayout: { hideOverlap: true }, data }
        }),
      })
    `)
    expect(result?.modules).toEqual(['BarChart', 'CanvasRenderer', 'GridSimpleComponent', 'LabelLayout', 'ScatterChart', 'ScatterJitter'])
    expect(result?.dynamicSeries).toBe(false)
  })

  it('keeps known branches when another return requires manual registration', () => {
    const [result] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart({ series: Array.from(rows, row => {
        if (row.custom) return makeSeries(row)
        return { type: 'line', data: row }
      }) })
    `)
    expect(result?.modules).toContain('LineChart')
    expect(result?.dynamicSeries).toBe(true)
  })

  it.each([
    'rows.map(createSeries)',
    'rows.map(row => { row.map(v => { return { type: "pie" } }) })',
    'rows.map(row => { return })',
    'rows.map(async row => { return { type: "line" } })',
    'rows.map(row => ({ type: row.kind }))',
    'Array.from(rows)',
    'Array.from(rows, createSeries)',
    'Array.from(rows, row => ({ type: row.kind }))',
    'factory.from(rows, () => ({ type: "line" }))',
  ])('keeps %s dynamic', (series) => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({ series: ${series} })
    `)
    expect(result?.dynamicSeries).toBe(true)
  })

  it('finds nested axis features in spread base, media and timeline options', () => {
    const [result] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart({
        ...{ baseOption: { series: [{ type: 'scatter' }], ...(compact && { grid: { containLabel: true } }) } },
        ...{ media: [{ ...{ option: { ...{ xAxis: [{ ...(wide && { jitter: 20 }) }] } } } }] },
        ...{ options: [{ ...(split ? { yAxis: { ...{ breaks: ranges } } } : {}) }] },
      })
    `)
    expect(result?.modules).toEqual(['AxisBreak', 'CanvasRenderer', 'GridSimpleComponent', 'LegacyGridContainLabel', 'ScatterChart', 'ScatterJitter'])
    expect(result?.dynamicSeries).toBe(false)
  })

  it('omits overridden layouts and retains conditional single-axis breaks', () => {
    const [plain, split] = analyze(`
      import { defineEChartsOptions as chart } from '@wevu/echarts'
      chart({
        grid: { ...{ containLabel: true }, containLabel: false },
        xAxis: { ...{ jitter: 12 }, jitter: 0 },
        ...{ yAxis: { breaks: ranges } }, yAxis: { breaks: [] },
        series: [{ type: 'line' }],
      })
      chart({ singleAxis: { ...(enabled && { breaks: ranges }) }, series: [{ type: 'themeRiver' }] })
    `)
    expect(plain?.modules).toEqual(['CanvasRenderer', 'GridSimpleComponent', 'LineChart'])
    expect(split?.modules).toContain('AxisBreak')
  })

  it('registers layout features for axes and series across responsive options', () => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({
        baseOption: { xAxis: [{ jitter: 30 }], yAxis: axisOptions, series: [{ type: 'scatter' }] },
        media: [{ option: { yAxis: { breaks: [{ start: 10, end: 50 }] }, series: [{ labelLayout: { hideOverlap: true } }] } }],
      })
    `)
    expect(result?.modules).toEqual(['AxisBreak', 'CanvasRenderer', 'GridSimpleComponent', 'LabelLayout', 'ScatterChart', 'ScatterJitter'])
    expect(result?.dynamicSeries).toBe(false)
  })

  it('ignores disabled axis features and matching keys in business data', () => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({
        xAxis: { jitter: 0 }, yAxis: { breaks: [] },
        series: [{ type: 'line', data: [{ value: 9, breaks: 4, jitter: 2, labelLayout: 'A' }] }],
      })
    `)
    expect(result?.modules).toEqual(['CanvasRenderer', 'GridSimpleComponent', 'LineChart'])
  })

  it.each([
    ['true', true],
    ['false', false],
    ['{ enabled: true, seriesKey: "weekly" }', true],
    ['{ enabled: false }', false],
    ['{ seriesKey: "weekly" }', false],
    ['{ ...settings }', true],
    ['{ enabled: animate }', true],
    ['animate ? true : false', true],
    ['animate ? false : { enabled: false }', false],
  ])('resolves the transition feature for %s', (transition, enabled) => {
    const [result] = analyze(`
      import { defineEChartsOptions } from '@wevu/echarts'
      defineEChartsOptions({
        series: [{ type: 'pie', universalTransition: ${transition}, data: [{ universalTransition: true, value: 5 }] }],
      })
    `)
    expect(result?.modules.includes('UniversalTransition')).toBe(enabled)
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
