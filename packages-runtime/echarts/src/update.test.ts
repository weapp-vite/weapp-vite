import type { EChartsOption, SetOptionOpts } from 'echarts'
import { init } from 'echarts'
import { expect, it, vi } from 'vitest'
import { applyChartTheme, createChartInitialization, createChartLoading, pollCanvasSize, prepareSeriesOverrides, resolveUpdateOptions } from './update'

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
