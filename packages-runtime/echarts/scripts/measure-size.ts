import { strict as assert } from 'node:assert'
import { performance } from 'node:perf_hooks'
import { stdout } from 'node:process'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'

const root = new URL('../', import.meta.url).pathname
const fullSource = `import * as echarts from 'echarts'; export { echarts }`
const lineSource = `
  import * as echarts from 'echarts/core'
  import { LineChart } from 'echarts/charts'
  import { GridComponent, TitleComponent, TooltipComponent } from 'echarts/components'
  import { CanvasRenderer } from 'echarts/renderers'
  echarts.use([LineChart, GridComponent, TitleComponent, TooltipComponent, CanvasRenderer])
  export { echarts }
`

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

const full = await measure(fullSource, 'full-echarts-entry.mjs')
const line = await measure(lineSource, 'line-echarts-entry.mjs')
const ceilingBytes = 545_000
const retainedChartTypes = [...new Set(line.retainedModules
  .map(path => /echarts\/lib\/chart\/([^/]+)\//.exec(path)?.[1])
  .filter((name): name is string => Boolean(name && name !== 'helper')))].sort()
assert(line.bytes < full.bytes, `Tree-shaken output (${line.bytes}) must be smaller than the full ECharts entry (${full.bytes}).`)
assert(line.bytes <= ceilingBytes, `Tree-shaken output (${line.bytes}) exceeded the ${ceilingBytes} byte package ceiling.`)
assert(line.retainedModules.some(path => path.includes('/chart/line/')), 'The retained module report must include the line chart implementation.')
assert(!line.retainedModules.some(path => path.includes('/chart/bar/')), 'The line sample must not retain bar chart modules.')

stdout.write(`${JSON.stringify({
  ceilingBytes,
  full: { bytes: full.bytes, gzipBytes: full.gzipBytes, buildMs: full.buildMs },
  treeShaken: {
    bytes: line.bytes,
    gzipBytes: line.gzipBytes,
    buildMs: line.buildMs,
    retainedModuleCount: line.retainedModules.length,
    chartTypes: retainedChartTypes,
  },
}, null, 2)}\n`)
