import type { EChartsOption, SeriesModel, SetOptionOpts } from 'echarts'
import { init, registerMap } from 'echarts'
import { assert, expect, it, vi } from 'vitest'
import { applyChartTheme, createChartInitialization, createChartLoading, createLayoutRequests, pollCanvasSize, prepareSeriesOverrides, resolveUpdateOptions, restoreChartInteractions, snapshotChartOption } from './update'

it('rejects late layout results and never lets a poll preempt a manual measurement', async () => {
  const requests = createLayoutRequests()
  const applied: number[] = []
  async function measure(result: Promise<number>, poll = false) {
    const ticket = requests.begin(poll)
    if (ticket == null) {
      return
    }
    try {
      const width = await result
      if (requests.current(ticket)) {
        applied.push(width)
      }
    }
    finally {
      requests.finish(ticket)
    }
  }
  const stale = Promise.withResolvers<number>()
  const manual = Promise.withResolvers<number>()
  const first = measure(stale.promise, true)
  const second = measure(manual.promise)
  stale.resolve(120)
  await first
  await measure(Promise.resolve(180), true)
  manual.resolve(320)
  await second
  const old = measure(Promise.resolve(200))
  requests.cancel()
  await measure(Promise.resolve(400))
  await old
  expect(applied).toEqual([320, 400])
})

it('does not stack size queries or restart polling after a late completion', async () => {
  vi.useFakeTimers()
  try {
    const pending = Promise.withResolvers<void>()
    const check = vi.fn().mockResolvedValueOnce(undefined).mockReturnValue(pending.promise)
    const observer = pollCanvasSize(check, 300)
    await vi.advanceTimersByTimeAsync(1800)
    expect(check).toHaveBeenCalledTimes(2)
    observer.disconnect()
    pending.resolve()
    await vi.advanceTimersByTimeAsync(1000)
    expect(check).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  }
  finally {
    vi.useRealTimers()
  }
})

it('times out a persistently collapsed canvas even between queries', async () => {
  vi.useFakeTimers()
  try {
    const task = createChartInitialization()
    const result = task.waitForSize(async () => ({ width: 320, height: 0 }), 75)
    const rejected = expect(result).rejects.toMatchObject({ name: 'TimeoutError' })
    await vi.advanceTimersByTimeAsync(75)
    await rejected
    expect(vi.getTimerCount()).toBe(0)
  }
  finally {
    vi.useRealTimers()
  }
})

it('waits for both dimensions and returns the node from the usable layout', async () => {
  vi.useFakeTimers()
  try {
    const task = createChartInitialization()
    const visible = { width: 320, height: 180, node: 'visible' }
    const measure = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ width: 320, height: 0, node: 'hidden' })
      .mockResolvedValueOnce({ width: 0, height: 180 })
      .mockResolvedValue(visible)
    const result = task.waitForSize(measure)
    await vi.runAllTimersAsync()
    await expect(result).resolves.toBe(visible)
    expect(measure).toHaveBeenCalledTimes(4)
    expect(vi.getTimerCount()).toBe(0)
  }
  finally {
    vi.useRealTimers()
  }
})

it('uses one deadline for zero dimensions and a later stalled query', async () => {
  vi.useFakeTimers()
  try {
    const task = createChartInitialization()
    const late = Promise.withResolvers<{ width: number, height: number }>()
    const measure = vi.fn().mockResolvedValueOnce({ width: 0, height: 0 }).mockReturnValue(late.promise)
    const result = task.waitForSize(measure, 100)
    const rejected = expect(result).rejects.toMatchObject({ name: 'TimeoutError', message: expect.stringContaining('100 ms') })
    await vi.advanceTimersByTimeAsync(100)
    await rejected
    late.resolve({ width: 320, height: 180 })
    expect(measure).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  }
  finally {
    vi.useRealTimers()
  }
})

it('stops measuring a hidden canvas when cancelled during layout backoff', async () => {
  vi.useFakeTimers()
  try {
    const task = createChartInitialization()
    const measure = vi.fn(async () => ({ width: 120, height: 0 }))
    const result = task.waitForSize(measure, 500)
    await vi.advanceTimersByTimeAsync(10)
    task.cancel()
    await expect(result).resolves.toBeNull()
    expect(vi.getTimerCount()).toBe(0)
    expect(measure).toHaveBeenCalledTimes(1)
  }
  finally {
    vi.useRealTimers()
  }
})

it('stops waiting immediately without cancelling another chart sharing the engine', async () => {
  const { promise: download, resolve: complete } = Promise.withResolvers<string>()
  const first = createChartInitialization()
  const second = createChartInitialization()
  const cancelled = first.wait(download)
  const active = second.wait(download)
  first.cancel()
  await expect(cancelled).resolves.toBeNull()
  complete('engine')
  await expect(active).resolves.toBe('engine')
  expect(second.cancelled).toBe(false)
})

it('times out an unresponsive canvas query independently of the engine and ignores late results', async () => {
  vi.useFakeTimers()
  try {
    const task = createChartInitialization()
    const query = Promise.withResolvers<number>()
    const result = task.wait(query.promise, 5000)
    const rejected = expect(result).rejects.toMatchObject({ name: 'TimeoutError' })
    await vi.advanceTimersByTimeAsync(4999)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    await rejected
    const retry = createChartInitialization()
    const next = retry.wait(Promise.resolve(200), 5000)
    query.resolve(0)
    await expect(next).resolves.toBe(200)
    expect(vi.getTimerCount()).toBe(0)
  }
  finally {
    vi.useRealTimers()
  }
})

it('cancels a timed query without reporting an error or leaving a deadline', async () => {
  vi.useFakeTimers()
  try {
    const task = createChartInitialization()
    const query = Promise.withResolvers<number>()
    const result = task.wait(query.promise, 5000)
    task.cancel()
    expect(vi.getTimerCount()).toBe(0)
    await expect(result).resolves.toBeNull()
    query.reject(new Error('late callback'))
    const unlimited = createChartInitialization()
    const pending = unlimited.wait(Promise.resolve(320))
    expect(vi.getTimerCount()).toBe(0)
    await expect(pending).resolves.toBe(320)
  }
  finally {
    vi.useRealTimers()
  }
})

it('clears a pending layout timer and ignores a late failure from a cancelled request', async () => {
  vi.useFakeTimers()
  try {
    const task = createChartInitialization()
    const layout = task.delay(1000)
    task.cancel()
    expect(vi.getTimerCount()).toBe(0)
    await layout
    expect(task.cancelled).toBe(true)
    const query = createChartInitialization()
    const result = query.wait(Promise.reject(new Error('late failure')))
    query.cancel()
    await expect(result).resolves.toBeNull()
  }
  finally {
    vi.useRealTimers()
  }
})

it('keeps manual data, zoom and legend selection when switching themes in place', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  try {
    chart.setOption({
      animation: false,
      xAxis: { type: 'category', data: ['A', 'B', 'C'] },
      yAxis: {},
      legend: {},
      dataZoom: [{ type: 'inside' }],
      series: [
        { name: 'current', type: 'line', data: [1, 2, 3] },
        { name: 'previous', type: 'line', data: [3, 2, 1] },
      ],
    })
    chart.setOption({ series: [{ data: [2, 4, 6] }] })
    chart.dispatchAction({ type: 'dataZoom', start: 50, end: 100 })
    chart.dispatchAction({ type: 'legendUnSelect', name: 'previous' })
    for (const theme of ['dark', undefined]) {
      applyChartTheme(chart, theme)
      expect(chart.getOption()).toMatchObject({
        series: [{ data: [2, 4, 6] }, { data: [3, 2, 1] }],
        dataZoom: [{ start: 50, end: 100 }],
        legend: [{ selected: { previous: false } }],
      })
      expect(Boolean(chart.getOption().backgroundColor)).toBe(theme === 'dark')
    }
  }
  finally {
    chart.dispose()
  }
})

it('matches zoom, legend and visual map state by id after reordering', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  const dataZoom = [
    { type: 'inside' as const, id: 'x', xAxisIndex: 0, start: 5, end: 80 },
    { type: 'inside' as const, id: 'y', yAxisIndex: 0, start: 20, end: 90 },
  ]
  const legend = [{ id: 'one', selected: { A: false } }, { id: 'two', selected: { B: false } }]
  const visualMap = [
    { id: 'low', min: 0, max: 100, range: [10, 30], show: false },
    { id: 'high', min: 0, max: 100, range: [55, 75], show: false },
  ]
  try {
    chart.setOption({ animation: false, xAxis: {}, yAxis: {}, dataZoom, legend, visualMap, series: [{ type: 'scatter', data: [[1, 2]] }] })
    const saved = snapshotChartOption(chart, {
      dataZoom: [{ id: 'y' }, { id: 'x' }],
      legend: [{ id: 'two' }, { id: 'one' }],
      visualMap: [{ id: 'high' }, { id: 'low' }],
    })
    expect(saved?.dataZoom).toMatchObject([{ id: 'y', start: 20 }, { id: 'x', start: 5 }])
    expect(saved?.legend).toMatchObject([{ id: 'two', selected: { B: false } }, { id: 'one', selected: { A: false } }])
    expect(saved?.visualMap).toMatchObject([{ id: 'high', range: [55, 75] }, { id: 'low', range: [10, 30] }])
  }
  finally {
    chart.dispose()
  }
})

it('defers theme and rebuild snapshots until a model exists', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  try {
    expect(snapshotChartOption(chart)).toBeUndefined()
    expect(applyChartTheme(chart, 'dark')).toBe(false)
    chart.setOption({ animation: false, series: [] })
    expect(snapshotChartOption(chart)).toMatchObject({ series: [] })
  }
  finally {
    chart.dispose()
  }
})

it.each(['manual', 'reactive'])('keeps independent geo, map, graph and tree views through %s theme and DPR changes', (mode) => {
  const initOptions = { ssr: true, renderer: 'svg' as const, width: 360, height: 240 }
  const chart = init(null, undefined, { ...initOptions, devicePixelRatio: 2 })
  const rebuilt = init(null, 'dark', { ...initOptions, devicePixelRatio: 1 })
  const map = 'snapshot-square'
  registerMap(map, {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: { name: 'square' },
      geometry: { type: 'Polygon', coordinates: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]] },
    }],
  })
  const children = [
    { name: 'branch', collapsed: true, children: [{ name: 'revealed' }] },
    { name: 'branch', children: [{ name: 'hidden' }] },
  ]
  const option: EChartsOption = {
    animation: false,
    geo: [{ id: 'fixed', map }, { id: 'moving', map, roam: true }],
    series: [
      { id: 'map', type: 'map', map, roam: true },
      { id: 'tree', type: 'tree', roam: true, data: [{ name: 'root', children }] },
      { id: 'graph', type: 'graph', roam: true, data: [{ name: 'A', x: 20, y: 15 }, { name: 'B', x: 80, y: 85 }] },
    ],
  }
  const original = mode === 'reactive' ? option : undefined
  try {
    chart.setOption(option)
    const pan = { dx: 10, dy: 5, originX: 75, originY: 123 }
    chart.dispatchAction({ type: 'geoRoam', geoId: 'moving', zoom: 1.25, ...pan })
    chart.dispatchAction({ type: 'geoRoam', seriesId: 'map', zoom: 1.5, ...pan })
    chart.dispatchAction({ type: 'treeRoam', seriesId: 'tree', zoom: 2, ...pan })
    chart.dispatchAction({ type: 'graphRoam', seriesId: 'graph', zoom: 3, ...pan })
    for (const dataIndex of [2, 4]) {
      chart.dispatchAction({ type: 'treeExpandAndCollapse', seriesId: 'tree', dataIndex })
    }
    interface Viewport {
      center: (string | number)[] | null
      zoom: number
    }
    const state = chart.getOption() as { geo: Viewport[], series: Viewport[] }
    const viewport = ({ center, zoom }: Viewport) => ({ center, zoom })
    const expected = { geo: state.geo.map(viewport), series: state.series.map(viewport) }
    expect(expected.geo[1].zoom).toBeCloseTo(1.25)
    expect(expected.series[0].zoom).toBeCloseTo(1.5)
    expect(expected.series[1].zoom).toBeCloseTo(2)
    expect(expected.series[2].zoom).toBeCloseTo(3)
    function check(instance: typeof chart) {
      expect(instance.getOption()).toMatchObject(expected)
      const svg = instance.renderToSVGString()
      expect(svg).toContain('>revealed</text>')
      expect(svg).not.toContain('>hidden</text>')
    }
    const changed = vi.fn()
    chart.on('treeexpandandcollapse', changed)
    chart.on('georoam', changed)
    const snapshot = snapshotChartOption(chart, original)
    assert.isDefined(snapshot)
    rebuilt.setOption(snapshot)
    check(rebuilt)
    for (const theme of ['dark', undefined]) {
      applyChartTheme(chart, theme, original)
      check(chart)
    }
    expect(changed).not.toHaveBeenCalled()
    expect(children[0].collapsed).toBe(true)
    expect(children[1]).not.toHaveProperty('collapsed')
    expect(option).not.toHaveProperty('geo.1.center')
  }
  finally {
    chart.dispose()
    rebuilt.dispose()
  }
})

it.each(['manual', 'reactive'])('restores brush areas, graph drags and custom selections silently on %s rebuild and theme changes', (mode) => {
  const initOptions = { ssr: true, renderer: 'svg' as const, width: 360, height: 240 }
  const chart = init(null, undefined, initOptions)
  const rebuilt = init(null, 'dark', initOptions)
  function model(instance: typeof chart) {
    const engine = instance as unknown as { getModel: () => SeriesModel['ecModel'] }
    return engine.getModel()
  }
  const graph = {
    type: 'graph' as const,
    id: 'graph',
    nodes: [{ name: 'A', x: 10, y: 20 }, { name: 'B', x: 80, y: 90, draggable: true }],
    links: [{ source: 'A', target: 'B' }],
  }
  const custom = {
    type: 'custom' as const,
    id: 'custom',
    selectedMode: 'multiple' as const,
    renderItem: () => ({ type: 'circle' as const, shape: { cx: 50, cy: 50, r: 8 } }),
    data: [{ name: 'one', value: [1, 2], selected: true }, { name: 'two', value: [3, 4] }, { name: 'three', value: [5, 6] }],
  }
  const first = { id: 'one', toolbox: [] }
  const second = { id: 'two', toolbox: [] }
  const option: EChartsOption = {
    animation: false,
    xAxis: {},
    yAxis: {},
    brush: [first, second],
    series: [graph, custom],
  }
  const original = mode === 'reactive' ? { ...option, series: [custom, graph], brush: [second, first] } : undefined
  const area = { brushType: 'rect', range: [[30, 70], [20, 80]] }
  try {
    chart.setOption(option)
    chart.dispatchAction({ type: 'brush', brushId: 'two', areas: [area] })
    chart.dispatchAction({ type: 'unselect', seriesId: 'custom', dataIndex: 0 })
    chart.dispatchAction({ type: 'select', seriesId: 'custom', dataIndex: 1 })
    const node = model(chart).getSeriesByType('graph')[0].getData().getItemGraphicEl(1)
    node.attr({ x: 55, y: 65 })
    const target: { trigger: (type: 'drag') => void } = node
    target.trigger('drag')
    const changed = vi.fn()
    for (const instance of [chart, rebuilt]) {
      instance.on('brush', changed)
      instance.on('brushselected', changed)
      instance.on('selectchanged', changed)
    }
    const snapshot = snapshotChartOption(chart, original)!
    rebuilt.setOption(snapshot)
    restoreChartInteractions(rebuilt, snapshot)
    function check(instance: typeof chart) {
      const current = model(instance)
      expect(current.queryComponents({ mainType: 'brush', id: 'one' })[0]).toHaveProperty('areas', [])
      expect(current.queryComponents({ mainType: 'brush', id: 'two' })[0]).toMatchObject({ areas: [area] })
      expect(current.getSeriesByType('graph')[0].getData().getItemLayout(1)).toEqual([55, 65])
      const series = current.getSeriesByType('custom')[0]
      expect(series.isSelected(0)).toBeFalsy()
      expect(series.isSelected(1)).toBe(true)
      expect(series.getSelectedDataIndices()).toEqual([1])
    }
    check(rebuilt)
    for (const theme of ['dark', undefined]) {
      applyChartTheme(chart, theme, original)
      check(chart)
    }
    expect(changed).not.toHaveBeenCalled()
    rebuilt.dispatchAction({ type: 'select', seriesId: 'custom', dataIndex: 2 })
    expect(changed.mock.calls.at(-1)?.[0].selected).toMatchObject([{ dataIndex: [1, 2] }])
    expect(graph.nodes[1]).toMatchObject({ x: 80, y: 90 })
    expect(custom).not.toHaveProperty('selectedMap')
  }
  finally {
    chart.dispose()
    rebuilt.dispose()
  }
})

it.each(['circular', 'force'] as const)('retains dragged %s graph positions without pinning other nodes', (layout) => {
  const options = { ssr: true, renderer: 'svg' as const, width: 360, height: 240 }
  const chart = init(null, undefined, options)
  const next = init(null, undefined, options)
  const option: EChartsOption = {
    animation: false,
    series: {
      type: 'graph',
      layout,
      draggable: true,
      force: { gravity: 0, repulsion: 0, layoutAnimation: true },
      data: [{ name: 'A', x: 10, y: 20 }, { name: 'B', x: 80, y: 90 }],
    },
  }
  function data(instance: typeof chart) {
    const engine = instance as unknown as { getModel: () => SeriesModel['ecModel'] }
    return engine.getModel().getSeriesByIndex(0).getData()
  }
  try {
    chart.setOption(option)
    const original = data(chart).getItemLayout(0)
    const node = data(chart).getItemGraphicEl(0)
    node.attr({ x: 51, y: 65 })
    const target = node as { trigger: (type: string, point?: { offsetX: number, offsetY: number }) => void }
    target.trigger('drag', { offsetX: 200, offsetY: 80 })
    target.trigger('dragend')
    const point = data(chart).getItemLayout(0)
    expect(point).not.toEqual(original)
    const saved = snapshotChartOption(chart, option)!
    const update = { lazyUpdate: true }
    next.setOption(saved, update)
    restoreChartInteractions(next, saved, update)
    applyChartTheme(chart, 'dark', option)
    for (const instance of [chart, next]) {
      const series = data(instance)
      expect(series.getItemLayout(0)[0]).toBeCloseTo(point[0])
      expect(series.getItemLayout(0)[1]).toBeCloseTo(point[1])
      expect(series.getItemLayout(1).fixed).toBeFalsy()
    }
  }
  finally {
    chart.dispose()
    next.dispose()
  }
})

it.each(['manual', 'reactive'])('matches reordered tree series by id and retains collapsed descendants on %s rebuild', (mode) => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 360, height: 240 })
  const tree = (id: string) => ({
    id,
    type: 'tree' as const,
    initialTreeDepth: 1,
    data: [{ name: id, children: [{ name: 'branch', children: [{ name: `${id}-leaf` }] }] }],
  })
  const first = tree('first')
  const second = tree('second')
  try {
    chart.setOption({ animation: false, series: [first, second] })
    chart.dispatchAction({ type: 'treeExpandAndCollapse', seriesId: 'second', dataIndex: 2 })
    chart.dispatchAction({ type: 'treeExpandAndCollapse', seriesId: 'second', dataIndex: 1 })
    const option = { baseOption: { animation: false, series: [second, first] } }
    applyChartTheme(chart, 'dark', mode === 'reactive' ? option : undefined)
    expect(chart.renderToSVGString()).not.toContain('>second-leaf</text>')
    chart.dispatchAction({ type: 'treeExpandAndCollapse', seriesId: 'second', dataIndex: 1 })
    const svg = chart.renderToSVGString()
    expect(svg).toContain('>second-leaf</text>')
    expect(svg).not.toContain('>first-leaf</text>')
  }
  finally {
    chart.dispose()
  }
})

it.each(['manual', 'reactive'])('preserves scroll position and selection across %s legend theme changes', (mode) => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  const option: EChartsOption = {
    animation: false,
    legend: { type: 'scroll', width: 145, selectedMode: 'single', scrollDataIndex: 1 },
    xAxis: { type: 'category', data: ['A', 'B'] },
    yAxis: {},
    series: Array.from({ length: 7 }, (_, i) => ({ name: `Day ${i}`, type: 'line' as const, data: [i, i + 1] })),
  }
  try {
    chart.setOption(option)
    for (const index of [5, 0]) {
      chart.dispatchAction({ type: 'legendScroll', scrollDataIndex: index })
      chart.dispatchAction({ type: 'legendSelect', name: `Day ${index}` })
      applyChartTheme(chart, index ? 'dark' : undefined, mode === 'manual' ? undefined : option)
      expect(chart.getOption().legend).toMatchObject([{
        scrollDataIndex: index,
        selected: { 'Day 0': index === 0, 'Day 5': index === 5 },
      }])
    }
    expect(option.legend).toMatchObject({ scrollDataIndex: 1 })
  }
  finally {
    chart.dispose()
  }
})

it.each(['manual', 'reactive'])('preserves independent break states across %s theme changes without replaying events', (mode) => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 360, height: 240 })
  const first = { start: 10, end: 30, gap: 8 }
  const second = { start: 60, end: 80, gap: 12, isExpanded: true }
  const option: EChartsOption = {
    animation: false,
    xAxis: { type: 'category', data: ['A', 'B'] },
    yAxis: [
      { id: 'left', type: 'value', max: 100, breaks: [first, second] },
      { id: 'right', type: 'value', max: 100, breaks: [first] },
    ],
    series: [{ type: 'bar', data: [5, 95] }, { type: 'line', yAxisIndex: 1, data: [4, 89] }],
  }
  try {
    chart.setOption(option)
    chart.dispatchAction({ type: 'expandAxisBreak', yAxisIndex: 0, breaks: [first] })
    chart.dispatchAction({ type: 'collapseAxisBreak', yAxisIndex: 0, breaks: [second] })
    const changed = vi.fn()
    chart.on('axisbreakchanged', changed)
    for (const theme of ['dark', undefined]) {
      applyChartTheme(chart, theme, mode === 'manual' ? undefined : option)
      expect(chart.getOption().yAxis).toMatchObject([
        { breaks: [{ gap: 8, isExpanded: true }, { gap: 12, isExpanded: false }] },
        { breaks: [first] },
      ])
      expect(chart.getOption()).not.toHaveProperty('yAxis.1.breaks.0.isExpanded', true)
    }
    expect(changed).not.toHaveBeenCalled()
    expect(first).not.toHaveProperty('isExpanded')
    expect(second.isExpanded).toBe(true)
  }
  finally {
    chart.dispose()
  }
})

it.each(['manual', 'reactive'])('retains continuous and piecewise selections on %s theme changes', (mode) => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 360, height: 240 })
  const option: EChartsOption = {
    animation: false,
    xAxis: {},
    yAxis: {},
    visualMap: [
      { id: 'range', min: 0, max: 100, dimension: 0, calculable: true },
      { id: 'groups', dimension: 1, pieces: [{ lt: 60 }, { gte: 60 }] },
    ],
    series: [{ type: 'scatter', data: [[10, 20], [80, 90]] }],
  }
  try {
    chart.setOption(option)
    chart.dispatchAction({ type: 'selectDataRange', visualMapIndex: 0, selected: [20, 70] })
    chart.dispatchAction({ type: 'selectDataRange', visualMapIndex: 1, selected: { 0: false, 1: true } })
    const changed = vi.fn()
    chart.on('datarangeselected', changed)
    for (const theme of ['dark', undefined]) {
      applyChartTheme(chart, theme, mode === 'manual' ? undefined : option)
      expect(chart.getOption().visualMap).toMatchObject([
        { id: 'range', range: [20, 70] },
        { id: 'groups', selected: { 0: false, 1: true } },
      ])
    }
    expect(changed).not.toHaveBeenCalled()
    expect(option).not.toHaveProperty('visualMap.0.range')
    expect(option).not.toHaveProperty('visualMap.1.selected')
    chart.dispatchAction({ type: 'selectDataRange', visualMapIndex: 0, selected: [0, 100] })
    applyChartTheme(chart, 'dark', mode === 'manual' ? undefined : option)
    chart.setOption({ visualMap: [{ id: 'range', max: 200 }] })
    expect(chart.getOption()).toHaveProperty('visualMap.0.range', [0, 200])
  }
  finally {
    chart.dispose()
  }
})

it('keeps comparison data across partial media rules, zoom, theme and removal', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  const current = { id: 'current', type: 'line' as const, data: [3, 4, 5] }
  const previous = { ...current, id: 'previous', data: [2, 3, 4] }
  const option: EChartsOption = {
    animation: false,
    xAxis: { type: 'category', data: ['A', 'B', 'C'] },
    yAxis: {},
    dataZoom: [{ type: 'inside' }],
    series: [current, previous],
    media: [
      { query: { minHeight: 300 }, option: { grid: { top: 60 } } },
      { option: { series: [{ id: 'current', label: { show: true } }] } },
    ],
  }
  function update(next: EChartsOption) {
    const options = resolveUpdateOptions(next)
    chart.setOption(prepareSeriesOverrides(next, options), options)
  }
  try {
    chart.setOption({ ...option, series: [current] })
    chart.dispatchAction({ type: 'dataZoom', startValue: 1, endValue: 2 })
    update(option)
    expect(chart.getOption().series).toMatchObject([{ ...current, label: { show: true } }, previous])
    chart.resize({ height: 360 })
    update(option)
    applyChartTheme(chart, 'dark', option)
    expect(chart.getOption().series).toMatchObject([current, previous])
    expect(chart.getOption()).toHaveProperty('dataZoom.0.startValue', 1)
    update({ ...option, series: [current] })
    expect(chart.getOption().series).toMatchObject([current])
    expect(option.media?.[1]?.option.series).toEqual([{ id: 'current', label: { show: true } }])
  }
  finally {
    chart.dispose()
  }
})

it('applies positional timeline data without dropping other keyed series', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  const option: EChartsOption = {
    baseOption: {
      animation: false,
      timeline: { axisType: 'category', data: ['A', 'B'] },
      xAxis: {},
      yAxis: {},
      series: [{ id: 'a', type: 'line', data: [1] }, { id: 'b', type: 'line', data: [2] }],
    },
    options: [{ series: [{ data: [3] }] }, { series: [{ id: 'b', data: [4] }] }],
  }
  try {
    const options = resolveUpdateOptions(option)
    chart.setOption(prepareSeriesOverrides(option, options), options)
    expect(chart.getOption().series).toMatchObject([{ id: 'a', data: [3] }, { id: 'b', data: [2] }])
    chart.dispatchAction({ type: 'timelineChange', currentIndex: 1 })
    expect(chart.getOption().series).toMatchObject([{ id: 'a', data: [3] }, { id: 'b', data: [4] }])
    expect(prepareSeriesOverrides(option, { replaceMerge: 'series' })).toBe(option)
  }
  finally {
    chart.dispose()
  }
})

it('keeps responsive series overrides and current data after removal and theme changes', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  const current = { id: 'current', type: 'line' as const, data: [1, 2] }
  const option: EChartsOption = {
    baseOption: { animation: false, xAxis: {}, yAxis: {}, series: [{ ...current, data: [4, 5] }] },
    media: [
      { query: { minHeight: 300 }, option: { series: [{ id: 'current', label: { show: true } }] } },
      { option: { series: [{ id: 'current', label: { show: false } }] } },
    ],
  }
  try {
    chart.setOption({
      baseOption: { animation: false, xAxis: {}, yAxis: {}, series: [current, { ...current, id: 'previous' }] },
    })
    chart.setOption(option, resolveUpdateOptions(option))
    chart.resize({ height: 360 })
    applyChartTheme(chart, 'dark', option)
    expect(chart.getOption().series).toMatchObject([{ data: [4, 5], label: { show: true } }])
    chart.resize({ height: 200 })
    expect(chart.getOption().series).toMatchObject([{ data: [4, 5], label: { show: false } }])
  }
  finally {
    chart.dispose()
  }
})

it.each(['manual', 'reactive'])('keeps the active timeline frame and play state across %s theme updates', (mode) => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  const option: EChartsOption = {
    baseOption: {
      animation: false,
      timeline: { axisType: 'category', data: ['Jan', 'Feb'], autoPlay: false, playInterval: 60000 },
      xAxis: { type: 'category', data: ['A', 'B'] },
      yAxis: {},
      series: [{ type: 'bar' }],
    },
    options: [{ series: [{ data: [1, 2] }] }, { series: [{ data: [3, 4] }] }],
  }
  try {
    chart.setOption(option)
    chart.dispatchAction({ type: 'timelineChange', currentIndex: 1 })
    for (const playing of [true, false]) {
      chart.dispatchAction({ type: 'timelinePlayChange', playState: playing })
      applyChartTheme(chart, playing ? 'dark' : undefined, mode === 'manual' ? undefined : option)
      expect(chart.getOption()).toMatchObject({
        timeline: [{ currentIndex: 1, autoPlay: playing }],
        series: [{ data: [3, 4] }],
      })
    }
    chart.dispatchAction({ type: 'timelineChange', currentIndex: 0 })
    expect(chart.getOption().series).toMatchObject([{ data: [1, 2] }])
    expect(option.baseOption?.timeline).not.toHaveProperty('currentIndex')
  }
  finally {
    chart.dispose()
  }
})

it('restores a deferred loading mask without modifying the caller options', () => {
  const loading = createChartLoading()
  const options = Object.freeze({ text: 'Loading visits', showSpinner: false })
  loading.set(true, options)
  loading.sync(null, true)
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  try {
    loading.sync(chart, true)
    expect(chart.renderToSVGString()).toContain(options.text)
    loading.sync(chart, false)
    expect(chart.renderToSVGString()).not.toContain(options.text)
    loading.sync(chart, true)
    expect(chart.renderToSVGString()).toContain(options.text)
    loading.set(false)
    loading.sync(chart, true)
    expect(chart.renderToSVGString()).not.toContain(options.text)
  }
  finally {
    chart.dispose()
  }
})

it('resets axes and zoom on a named option switch but respects explicit merge settings', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  const pie: EChartsOption = { animation: false, series: [{ id: 'visits', type: 'pie', data: [1, 2] }] }
  try {
    chart.setOption({
      animation: false,
      xAxis: { type: 'category', data: ['A', 'B'] },
      yAxis: {},
      dataZoom: [{ type: 'inside' }],
      series: [{ id: 'visits', type: 'bar', data: [3, 4] }],
    })
    chart.setOption(pie, resolveUpdateOptions(pie, { notMerge: false }, true))
    expect(chart.getOption().xAxis).toHaveLength(1)
    chart.setOption(pie, resolveUpdateOptions(pie, undefined, true))
    expect(chart.getOption().xAxis).toBeUndefined()
    expect(chart.getOption().dataZoom).toEqual([])
    expect(chart.getOption().series).toMatchObject([{ type: 'pie', data: [1, 2] }])
  }
  finally {
    chart.dispose()
  }
})

it('removes stale keyed series without discarding the axes or overriding explicit merges', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  const update = (option: EChartsOption, explicit?: SetOptionOpts) => {
    chart.setOption(option, resolveUpdateOptions(option, explicit))
  }
  const current = { type: 'line' as const, id: 'current', data: [1, 2] }
  const previous = { type: 'line' as const, id: 'previous', data: [3, 4] }
  try {
    chart.setOption({ animation: false, xAxis: {}, yAxis: {}, series: [current, previous] })
    update({ series: [current] }, { lazyUpdate: false })
    update({ series: [{ data: [5, 6] }] })
    expect(chart.getOption().series).toMatchObject([{ data: [5, 6] }, { id: 'previous' }])
    update({ series: [current] })
    expect(chart.getOption().series).toMatchObject([{ id: 'current' }])
    update({ series: [] })
    expect(chart.getOption().series).toEqual([])
    expect(chart.getOption().xAxis).toHaveLength(1)
  }
  finally {
    chart.dispose()
  }
})
