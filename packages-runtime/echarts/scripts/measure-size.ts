import { strict as assert } from 'node:assert'
import { performance } from 'node:perf_hooks'
import { stdout } from 'node:process'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { wevuECharts } from '../src/vite/index'

const root = fileURLToPath(new URL('../', import.meta.url))
const fullSource = `import * as echarts from 'echarts'; export { echarts }`
const plugin = wevuECharts({
  modules: filename => filename.endsWith('/sales.ts') ? ['BarChart', 'GridComponent'] : [],
})

function chartSource(filename: string, option: string, engine = 'export { canvasEngine as echarts } from "@wevu/echarts/core"') {
  const transform = plugin.transform
  assert(typeof transform === 'function')
  const source = `
    import { defineEChartsOptions } from '@wevu/echarts/core'
    ${engine}
    export const createOption = data => defineEChartsOptions(${option})
  `
  const output = transform.call({
    error(message: string) {
      throw new Error(message)
    },
  } as never, source, `${root}${filename}`, { moduleType: 'ts', rawId: `${root}${filename}`, phase: 'evaluation', attributes: {} })
  assert(typeof output === 'string', `No registration generated for ${filename}.`)
  return output
}
const salesSource = chartSource('reports/sales.ts', 'data')
const lineOption = `{
  title: {}, tooltip: {}, legend: {}, grid: {}, xAxis: {}, yAxis: {},
  series: [{ type: 'line', data }],
}`
const lineSource = chartSource('analytics/trend.ts', lineOption)
const namespaceSource = chartSource('analytics/trend.ts', lineOption, `export * as echarts from 'echarts/core'`)

async function measure(source: string, filename: string) {
  const startedAt = performance.now()
  const result = await build({
    absWorkingDir: root,
    bundle: true,
    format: 'esm',
    legalComments: 'none',
    logLevel: 'silent',
    minify: true,
    metafile: true,
    platform: 'browser',
    sourcemap: false,
    stdin: { contents: source, resolveDir: root, sourcefile: filename },
    target: 'es2018',
    treeShaking: true,
    write: false,
  })
  const output = result.outputFiles[0]
  assert(output, `No output was produced for ${filename}.`)
  const retainedModules = Object.values(result.metafile!.outputs)
    .flatMap(item => Object.entries(item.inputs))
    .filter(([, details]) => details.bytesInOutput > 0)
    .map(([name]) => name.replaceAll('\\', '/'))
    .sort()
  return {
    buildMs: Math.round((performance.now() - startedAt) * 100) / 100,
    bytes: output.contents.byteLength,
    gzipBytes: gzipSync(output.contents, { level: 9 }).byteLength,
    retainedModules,
  }
}

const diagnostics = await measure(`export { createEChartsDiagnostics } from './src/diagnostics'`, 'diagnostics-only.mjs')
assert(!diagnostics.retainedModules.some(path => path.includes('node_modules/')), 'Diagnostics must not load a rendering engine or a UI runtime.')
const full = await measure(fullSource, 'full-echarts-entry.mjs')
const drawing = await measure(`
  import { registerEChartsModules, graphic } from '@wevu/echarts/core'
  import { CanvasRenderer } from '@wevu/echarts/modules'
  export { canvasEngine } from '@wevu/echarts/core'
  registerEChartsModules([CanvasRenderer])
  export const draw = zr => zr.add(new graphic.Circle({ shape: { cx: 24, cy: 24, r: 12 } }))
`, 'zrender-only.mjs')
assert(drawing.retainedModules.some(path => path.endsWith('/canvas/Painter.js')), 'Custom drawing must retain the canvas painter.')
assert(!drawing.retainedModules.some(path => /\/chart\/[^/]+\/install\.js$/.test(path)), 'Custom drawing must not register chart series.')
const line = await measure(lineSource, 'line-echarts-entry.mjs')
const namespace = await measure(namespaceSource, 'namespace-echarts-entry.mjs')
assert(line.bytes < namespace.bytes, 'The canvas engine must retain less code than the complete core namespace.')
assert(!line.retainedModules.some(path => path.endsWith('/diagnostics.ts')), 'Plain charts must not include diagnostics.')
const sales = await measure(salesSource, 'bar-echarts-entry.mjs')
const barOption = `{ xAxis: {}, yAxis: {}, series: [{ type: 'bar', data }] }`
const simpleBar = await measure(chartSource('reports/basic.ts', barOption), 'simple-bar.mjs')
const fullBar = await measure(chartSource('reports/sales.ts', barOption), 'full-grid-bar.mjs')
const hasPointer = (entry: typeof simpleBar) => entry.retainedModules.some(path => path.endsWith('/axisPointer/CartesianAxisPointer.js'))
assert(!hasPointer(simpleBar), 'A plain bar chart must not retain Cartesian axis pointers.')
assert(hasPointer(fullBar), 'An explicit GridComponent must retain axis pointers.')
assert(hasPointer(line), 'Tooltips must preserve axis pointer support.')
assert(simpleBar.bytes < fullBar.bytes, 'The simple grid should reduce the plain bar chart bundle.')
assert(sales.retainedModules.some(path => path.includes('/chart/bar/')), 'The dynamic sales entry must register bar charts.')
assert(!sales.retainedModules.some(path => path.includes('/chart/line/')), 'The dynamic sales entry must not retain line charts.')
const ranked = await measure(chartSource('reports/share.ts', `{
  dataset: [{ source: data }, { transform: { type: 'sort', config: { dimension: 1, order: 'desc' } } }],
  series: [{ type: 'pie', datasetIndex: 1 }],
}`), 'ranked-share.mjs')
assert(ranked.retainedModules.some(path => path.includes('/component/transform/sortTransform.js')), 'The ranked dataset needs the sort transform.')
assert(!line.retainedModules.some(path => path.includes('/component/transform/')), 'A plain line entry must not retain dataset transforms.')
const visitors = await measure(chartSource('reports/visitors.ts', `{
  series: { type: 'line', ...(data.bars ? { type: 'bar' } : { type: 'pie' }), data: data.rows },
}`), 'visitor-spread.mjs')
for (const type of ['bar', 'pie']) {
  assert(visitors.retainedModules.some(path => path.includes(`/chart/${type}/`)), `Missing spread series: ${type}.`)
}
assert(!visitors.retainedModules.some(path => path.includes('/chart/line/')), 'Overridden series must not retain line charts.')
const responsive = await measure(chartSource('reports/responsive.ts', `{
  baseOption: { xAxis: {}, yAxis: {}, series: [{ type: 'line', data }] },
  media: [{ query: { minWidth: 480 }, option: { series: [{ type: 'bar' }] } }],
}`), 'responsive.mjs')
for (const type of ['line', 'bar']) {
  assert(responsive.retainedModules.some(path => path.includes(`/chart/${type}/`)), `Missing responsive ${type} chart.`)
}
assert(!responsive.retainedModules.some(path => path.includes('/chart/pie/')), 'Responsive entries must not retain unrelated pie charts.')
const matrix = await measure(chartSource('reports/matrix.ts', `{
  matrix: { x: { data: ['A', 'B'] }, y: { data: ['C'] } },
  series: data.map((row, i) => {
    const values = row.map(value => ({ type: 'bar', value }))
    return { type: 'pie', coordinateSystem: 'matrix', coord: [i, 0], data: values }
  }),
}`), 'matrix-pies.mjs')
assert(matrix.retainedModules.some(path => path.includes('/component/matrix/MatrixView.js')), 'Matrix pies require the matrix view.')
assert(matrix.retainedModules.some(path => path.includes('/chart/pie/')), 'Mapped pies require the pie series.')
assert(!matrix.retainedModules.some(path => path.includes('/chart/bar/')), 'Data item types must not register bar charts.')
assert(!line.retainedModules.some(path => path.includes('/component/matrix/')), 'Plain lines must not retain matrix components.')
for (const [config, required, unused] of [
  ['{ min: 0, max: 100 }', 'Continuous', 'Piecewise'],
  ['{ pieces: [{ gt: 80 }] }', 'Piecewise', 'Continuous'],
]) {
  const entry = await measure(chartSource('reports/scale.ts', `{
    visualMap: ${config}, series: [{ type: 'scatter', data }],
  }`), `scale-${required}.mjs`)
  assert(entry.retainedModules.some(path => path.includes(`/visualMap/${required}View.js`)), `Missing ${required} visual map.`)
  assert(!entry.retainedModules.some(path => path.includes(`/visualMap/${unused}View.js`)), `Unexpected ${unused} visual map.`)
}
const optionalSlider = await measure(chartSource('reports/window.ts', `{
  xAxis: {}, yAxis: {}, dataZoom: data.enabled ? [{ type: 'slider' }] : [], series: [{ type: 'line', data: data.rows }],
}`), 'optional-slider.mjs')
assert(optionalSlider.retainedModules.some(path => path.endsWith('/dataZoom/SliderZoomView.js')), 'An optional slider needs its view.')
assert(!optionalSlider.retainedModules.some(path => path.endsWith('/dataZoom/InsideZoomView.js')), 'An empty branch must not add inside zoom.')
const pagedLegend = await measure(chartSource('reports/days.ts', `{
  legend: { type: 'scroll' }, xAxis: {}, yAxis: {}, series: [{ type: 'line', data }],
}`), 'paged-legend.mjs')
assert(pagedLegend.retainedModules.some(path => path.endsWith('/legend/ScrollableLegendView.js')), 'A scroll legend needs paging controls.')
const annotated = await measure(chartSource('reports/traffic.ts', `{
  xAxis: {}, yAxis: {},
  series: [{ type: 'line', data, markPoint: { data: [{ type: 'max' }] }, markArea: { data: [[{ xAxis: 11 }, { xAxis: 14 }]] } }],
}`), 'traffic.mjs')
for (const marker of ['MarkPointView', 'MarkAreaView']) {
  assert(annotated.retainedModules.some(path => path.endsWith(`/marker/${marker}.js`)), `Missing ${marker}.`)
}
assert(!annotated.retainedModules.some(path => path.endsWith('/marker/MarkLineView.js')), 'Point and area annotations must not retain mark lines.')
assert(!line.retainedModules.some(path => /\/marker\/Mark\w+View\.js$/.test(path)), 'Plain lines must not retain markers.')
const layouts = await measure(chartSource('reports/layouts.ts', `{
  ...(data.compact && { grid: { containLabel: true } }),
  xAxis: { type: 'category', ...(data.spread && { jitter: 30 }) },
  ...{ yAxis: { breaks: [{ start: 10, end: 50 }] } },
  series: [{ type: 'scatter', data, labelLayout: { hideOverlap: true } }],
}`), 'chart-layouts.mjs')
for (const feature of ['axis/installBreak.js', 'scatter/jitterLayout.js', 'label/installLabelLayout.js', 'cartesian/legacyContainLabel.js']) {
  assert(layouts.retainedModules.some(path => path.endsWith(feature)), `Missing ${feature}.`)
  assert(!line.retainedModules.some(path => path.endsWith(feature)), `Plain lines must not retain ${feature}.`)
}
const morph = await measure(chartSource('reports/morph.ts', `{
  series: [{ id: 'weekly', type: data.bars ? 'bar' : 'pie', universalTransition: true, data: data.values }],
}`), 'weekly-morph.mjs')
assert(morph.retainedModules.some(path => path.endsWith('/animation/universalTransition.js')), 'Missing cross-series transition implementation.')
assert(!line.retainedModules.some(path => path.endsWith('/animation/universalTransition.js')), 'Plain lines must not retain universal transitions.')
const ceilingBytes = 545_000
const retainedChartTypes = [...new Set(line.retainedModules
  .map(path => /echarts\/lib\/chart\/([^/]+)\//.exec(path)?.[1])
  .filter((name): name is string => Boolean(name && name !== 'helper')))].sort()
assert(line.bytes < full.bytes, `Tree-shaken output (${line.bytes}) must be smaller than the full ECharts entry (${full.bytes}).`)
assert(line.bytes <= ceilingBytes, `Tree-shaken output (${line.bytes}) exceeded the ${ceilingBytes} byte package ceiling.`)
assert(line.retainedModules.some(path => path.includes('/chart/line/')), 'The retained module report must include the line chart implementation.')
assert(!line.retainedModules.some(path => path.includes('/chart/bar/')), 'The line sample must not retain bar chart modules.')
assert(line.retainedModules.some(path => path.includes('/legend/LegendView.js')), 'The line sample must retain its plain legend.')
assert(!line.retainedModules.some(path => path.includes('/legend/ScrollableLegend')), 'A plain legend must not retain scrolling controls.')

stdout.write(`${JSON.stringify({
  ceilingBytes,
  diagnostics: { bytes: diagnostics.bytes, gzipBytes: diagnostics.gzipBytes },
  drawing: { bytes: drawing.bytes, gzipBytes: drawing.gzipBytes },
  barGrid: { simpleBytes: simpleBar.bytes, fullBytes: fullBar.bytes },
  full: { bytes: full.bytes, gzipBytes: full.gzipBytes, buildMs: full.buildMs },
  namespace: { bytes: namespace.bytes, gzipBytes: namespace.gzipBytes },
  sales: { bytes: sales.bytes, gzipBytes: sales.gzipBytes, buildMs: sales.buildMs },
  treeShaken: {
    bytes: line.bytes,
    gzipBytes: line.gzipBytes,
    buildMs: line.buildMs,
    retainedModuleCount: line.retainedModules.length,
    chartTypes: retainedChartTypes,
  },
}, null, 2)}\n`)
