import type { EChartsOption } from 'echarts'
import { init } from 'echarts'
import { expect, it } from 'vitest'
import { createAppendConfig } from './append-config'
import { resolveUpdateOptions } from './update'

it('keeps style-only patches and discards explicit data resets by id, name and remaining index', () => {
  const config = createAppendConfig()
  config.reset({
    series: [
      { id: 'a', name: 'first', type: 'scatter', data: [] },
      { id: 0, name: 'second', type: 'scatter', data: [[1, 2]] },
      { name: 'third', type: 'scatter', data: [] },
    ],
  })
  const indices = [0, 1, 2]
  expect(indices.filter(config.update({ title: { text: 'Chart' } }))).toEqual([])
  expect(indices.filter(config.update({ series: [{ name: 'third', symbolSize: 6 }, { id: '0', itemStyle: { color: 'red' } }] }))).toEqual([])
  expect(indices.filter(config.update({ series: { name: 'second', data: [] } }))).toEqual([1])
  expect(indices.filter(config.update({ series: [{ data: [[9, 9]] }, { id: 'a' }, { name: 'second' }] }))).toEqual([2])
  expect(indices.filter(config.update({ series: { id: 'a', data: [] } }))).toEqual([0])
  expect(indices.filter(config.update({ series: { name: 'third', type: 'lines' } }))).toEqual([2])
})

it('matches the engine slots left by replacement and by later additions with new ids', () => {
  const config = createAppendConfig()
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 240, height: 120 })
  const initial: EChartsOption = {
    animation: false,
    xAxis: {},
    yAxis: {},
    series: ['a', 'b', 'c'].map(id => ({ id, type: 'scatter', data: [] })),
  }
  try {
    chart.setOption(initial)
    config.reset(initial)
    const patch: EChartsOption = { series: [{ id: 'c', symbolSize: 4 }, { id: 'a' }] }
    const options = resolveUpdateOptions(patch)
    chart.setOption(patch, options)
    expect([0, 1, 2].filter(config.update(patch, options, true))).toEqual([1])
    const add: EChartsOption = { series: { type: 'scatter', id: 'd', data: [] } }
    chart.setOption(add)
    config.update(add)
    const replace: EChartsOption = { series: { id: 'd', data: [[4, 5]] } }
    chart.setOption(replace)
    const dropped = [0, 1, 2].filter(config.update(replace))
    expect(dropped).toEqual([1])
    expect(chart.getOption()).toHaveProperty(`series.${dropped[0]}.data`, [[4, 5]])
    expect([0, 1, 2].filter(config.update({}, { replaceMerge: ['series'] }))).toEqual([0, 1, 2])
  }
  finally {
    chart.dispose()
  }
})

it('distinguishes equivalent reactive clones from in-place edits of nested and typed data', () => {
  const config = createAppendConfig()
  const point = { name: 'point', value: [1, 2] }
  const data = new Float32Array([1, 2, 3, 4])
  const option: EChartsOption = {
    baseOption: {
      series: [
        { id: 'a', type: 'scatter', data: [point] },
        { id: 'b', type: 'scatter', data },
      ],
    },
  }
  config.reset(option)
  const update = (next: EChartsOption) => [0, 1].filter(config.update(next, resolveUpdateOptions(next), true))
  expect(update({
    series: [
      { id: 'b', type: 'scatter', data: data.slice(), symbolSize: 8 },
      { id: 'a', type: 'scatter', data: [{ value: [1, 2], name: 'point' }] },
    ],
  })).toEqual([])
  point.value[1] = 9
  expect(update(option)).toEqual([0])
  data[1] = -2
  data[3] = -4
  expect(update(option)).toEqual([1])
  expect(update(option)).toEqual([])
})

it('takes a fresh mutable baseline for each burst, including same-reference changes between bursts', () => {
  const config = createAppendConfig()
  const data = [[1, 2], [3, 4]]
  const option: EChartsOption = { series: { type: 'scatter', data } }
  config.reset(option)
  data[1][1] = 5
  config.reset(option)
  expect(config.update({ series: { data: [[1, 2], [3, 5]] } }, undefined, true)(0)).toBe(false)
  data[1][1] = 4
  expect(config.update(option, undefined, true)(0)).toBe(true)
})

it('reuses immutable source fingerprints across styles and bursts but not across lifetimes', () => {
  const config = createAppendConfig(true)
  let reads = 0
  const rows = new Proxy([[1, 2]], {
    get(target, key, receiver) {
      if (key === '0') {
        reads++
      }
      return Reflect.get(target, key, receiver)
    },
  })
  const option: EChartsOption = {
    dataset: { source: rows },
    series: [{ type: 'scatter', data: rows }, { type: 'scatter' }],
  }
  const indices = [0, 1]
  config.reset(option)
  expect(reads).toBe(1)
  expect(indices.filter(config.update({ ...option, color: ['red'] }, undefined, true))).toEqual([])
  config.reset(option)
  expect(reads).toBe(1)
  expect(indices.filter(config.update({ dataset: { source: [[1, 2]] } }, undefined, true))).toEqual([])
  expect(indices.filter(config.update({ dataset: { source: [[1, 3]] } }, undefined, true))).toEqual([1])
  expect(indices.filter(config.update({ series: { data: rows } }))).toEqual([0])

  config.reset()
  config.reset(option)
  expect(reads).toBe(2)
})

it('limits dataset invalidation to dependent series, including transformed sources and implicit dataset zero', () => {
  const config = createAppendConfig()
  const source = [[1, 2]]
  config.reset({
    dataset: [
      { id: 'raw', source },
      { id: 'other', source: [[3, 4]] },
      { id: 'filtered', fromDatasetId: 'raw', transform: { type: 'filter', config: { dimension: 0, gt: 0 } } },
    ],
    series: [
      { type: 'scatter' },
      { type: 'scatter', datasetIndex: 1 },
      { type: 'scatter', datasetId: 'filtered' },
      { type: 'scatter', data: [] },
    ],
  })
  const indices = [0, 1, 2, 3]
  expect(indices.filter(config.update({ dataset: { id: 'raw', source: [[1, 2]] } }, undefined, true))).toEqual([])
  source[0][0] = 5
  expect(indices.filter(config.update({ dataset: { id: 'raw', source } }, undefined, true))).toEqual([0, 2])
  expect(indices.filter(config.update({ series: { datasetIndex: 1 } }))).toEqual([0])
  expect(indices.filter(config.update({ dataset: { id: 'other', source: [[7, 8]] } }))).toEqual([0, 1])
  expect(indices.filter(config.update({ dataset: { id: 'other' } }, { replaceMerge: 'dataset' }))).toEqual([2])
})

it('invalidates every queued index on notMerge and uses the replacement as the next baseline', () => {
  const config = createAppendConfig()
  const option: EChartsOption = { series: { type: 'scatter', id: 'new', data: [[1, 2]] } }
  for (const options of [true, { notMerge: true }]) {
    expect([0, 1, 2].filter(config.update(option, options))).toEqual([0, 1, 2])
    expect(config.update(option, undefined, true)(0)).toBe(false)
  }
})
