import { init } from 'echarts'
import { afterEach, expect, it, vi } from 'vitest'
import { createRenderPressure, enqueueCanvasRestore, recordCanvasCreation, subscribeMemoryWarning } from './pressure'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function host() {
  return {
    onMemoryWarning: vi.fn<(listener: () => void) => void>(),
    offMemoryWarning: vi.fn<(listener: () => void) => void>(),
  }
}

it('shares one warning listener across bundles per host and reclaims hidden charts first', async () => {
  const first = host()
  const second = host()
  const events: string[] = []
  let active = 'a'
  function target(id: string) {
    return {
      isVisible: () => id === active,
      release: () => events.push(`release ${id}`),
      degrade: () => events.push(`degrade ${id}`),
    }
  }
  vi.stubGlobal('wx', first)
  const stopA = subscribeMemoryWarning(target('a'))
  // 静态导入会复用缓存，重新加载以模拟从独立分包订阅。
  vi.resetModules()
  const independent = await import('./pressure')
  const stopB = independent.subscribeMemoryWarning(target('b'))
  vi.stubGlobal('wx', second)
  const stopC = subscribeMemoryWarning(target('c'))
  expect(first.onMemoryWarning).toHaveBeenCalledTimes(1)
  const warn = first.onMemoryWarning.mock.calls[0][0]
  warn()
  expect(events).toEqual(['release b', 'degrade a'])
  events.length = 0
  active = 'b'
  warn()
  expect(events).toEqual(['release a', 'degrade b'])
  events.length = 0
  stopA?.()
  stopA?.()
  expect(first.offMemoryWarning).not.toHaveBeenCalled()
  warn()
  stopB?.()
  stopB?.()
  expect(first.offMemoryWarning).toHaveBeenCalledExactlyOnceWith(warn)
  warn()
  const otherWarning = second.onMemoryWarning.mock.calls[0][0]
  otherWarning()
  expect(events).toEqual(['degrade b', 'release c'])
  stopC?.()
  expect(second.offMemoryWarning).toHaveBeenCalledExactlyOnceWith(otherWarning)
})

it('skips charts unmounted during reclamation without losing other notifications on a failed release', () => {
  const wx = host()
  vi.stubGlobal('wx', wx)
  const visible = { isVisible: () => true, release: vi.fn(), degrade: vi.fn() }
  const stop = subscribeMemoryWarning(visible)
  const stopOther = subscribeMemoryWarning(visible)
  const hidden = subscribeMemoryWarning({
    ...visible,
    isVisible: () => false,
    release() {
      stop?.()
      throw new Error('release failed')
    },
  })
  expect(wx.onMemoryWarning.mock.calls[0][0]).toThrow('release failed')
  expect(visible.degrade).toHaveBeenCalledTimes(1)
  stopOther?.()
  hidden?.()
  expect(wx.offMemoryWarning).toHaveBeenCalledTimes(1)
})

it('ignores unsupported hosts and reuses the empty listener when wx cannot unregister', () => {
  const target = { isVisible: () => false, release: vi.fn(), degrade: vi.fn() }
  vi.stubGlobal('wx', {})
  expect(subscribeMemoryWarning(target)).toBeUndefined()
  const { onMemoryWarning } = host()
  vi.stubGlobal('wx', { onMemoryWarning })
  const stop = subscribeMemoryWarning(target)
  const warn = onMemoryWarning.mock.calls[0][0]
  stop?.()
  warn()
  expect(target.release).not.toHaveBeenCalled()
  const again = subscribeMemoryWarning(target)
  expect(onMemoryWarning).toHaveBeenCalledTimes(1)
  warn()
  expect(target.release).toHaveBeenCalledTimes(1)
  again?.()
})

it('staggers restores across independent bundles without delaying another host', async () => {
  vi.stubGlobal('wx', host())
  // 绕过静态导入缓存，验证两个独立分包也共享同一恢复队列。
  vi.resetModules()
  const independent = await import('./pressure')
  vi.useFakeTimers()
  const events: string[] = []
  const restore = () => events.push('a')
  const cancel = enqueueCanvasRestore(restore)
  const stop = independent.enqueueCanvasRestore(() => events.push('b'))
  enqueueCanvasRestore(restore)
  cancel()
  cancel()
  vi.stubGlobal('wx', host())
  enqueueCanvasRestore(() => events.push('other'))
  vi.advanceTimersByTime(15)
  expect(events).toEqual([])
  vi.advanceTimersByTime(1)
  expect(events).toEqual(['b', 'other'])
  stop()
  vi.advanceTimersByTime(16)
  expect(events).toEqual(['b', 'other', 'a'])
  expect(vi.getTimerCount()).toBe(0)
})

it('paces pending creations across bundles from actual startup costs and recovers on fast starts', async () => {
  vi.stubGlobal('wx', host())
  // 静态导入会复用同一模块，无法验证其他分包上报的创建耗时。
  vi.resetModules()
  const independent = await import('./pressure')
  vi.useFakeTimers()
  const starts: number[] = []
  const start = Date.now()
  for (const cost of [42, 4, 3, 2]) {
    enqueueCanvasRestore(() => {
      starts.push(Date.now() - start)
      independent.recordCanvasCreation(cost)
    })
  }
  vi.advanceTimersByTime(16)
  for (const invalid of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
    recordCanvasCreation(invalid)
  }
  vi.advanceTimersByTime(96)
  expect(starts).toEqual([16, 64, 96, 112])
  expect(vi.getTimerCount()).toBe(0)
})

it('drops partial waits on cancellation and forgets stale pressure without an idle timer', () => {
  vi.stubGlobal('wx', host())
  vi.useFakeTimers()
  const run = vi.fn()
  recordCanvasCreation(500)
  const cancel = enqueueCanvasRestore(run)
  vi.advanceTimersByTime(48)
  cancel()
  expect(vi.getTimerCount()).toBe(0)
  enqueueCanvasRestore(run)
  vi.advanceTimersByTime(63)
  expect(run).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(run).toHaveBeenCalledTimes(1)
  expect(vi.getTimerCount()).toBe(0)
  vi.advanceTimersByTime(1000)
  enqueueCanvasRestore(run)
  vi.advanceTimersByTime(16)
  expect(run).toHaveBeenCalledTimes(2)
})

it('allows a failing restore to cancel and replace pending work without stalling the queue', () => {
  vi.stubGlobal('wx', host())
  vi.useFakeTimers()
  const events: string[] = []
  let cancel: () => void
  enqueueCanvasRestore(() => {
    cancel()
    enqueueCanvasRestore(() => events.push('replacement'))
    throw new Error('restore failed')
  })
  cancel = enqueueCanvasRestore(() => events.push('cancelled'))
  enqueueCanvasRestore(() => events.push('next'))
  expect(() => vi.advanceTimersByTime(16)).toThrow('restore failed')
  vi.advanceTimersByTime(16)
  expect(events).toEqual(['next'])
  vi.advanceTimersByTime(16)
  expect(events).toEqual(['next', 'replacement'])
  expect(vi.getTimerCount()).toBe(0)
})

it('releases listeners and cancels outstanding restores through repeated memory and hide cycles', () => {
  const wx = host()
  vi.stubGlobal('wx', wx)
  vi.useFakeTimers()
  const ids = Array.from({ length: 32 }, (_, id) => id)
  const degrade = vi.fn()
  for (let cycle = 0; cycle < 32; cycle++) {
    const released: number[] = []
    const restored: number[] = []
    for (const id of ids) {
      const stop = subscribeMemoryWarning({
        isVisible: () => false,
        release() {
          stop?.()
          released.push(id)
        },
        degrade,
      })
    }
    const warn = wx.onMemoryWarning.mock.calls[cycle][0]
    warn()
    warn()
    expect(released).toEqual(ids)
    expect(wx.offMemoryWarning).toHaveBeenNthCalledWith(cycle + 1, warn)

    const cancels = released.map(id => enqueueCanvasRestore(() => restored.push(id)))
    expect(vi.getTimerCount()).toBe(1)
    const shown = cycle % 4
    vi.advanceTimersByTime(16 * shown)
    for (const cancel of cancels) {
      cancel()
    }
    expect(vi.getTimerCount()).toBe(0)
    expect(restored).toEqual(ids.slice(0, shown))
  }
  expect(degrade).not.toHaveBeenCalled()
  expect(wx.onMemoryWarning).toHaveBeenCalledTimes(32)
  expect(wx.offMemoryWarning).toHaveBeenCalledTimes(32)
})

function renderer() {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 160, height: 100 })
  const zr = chart.getZr()
  return {
    zr,
    draw(elapsedTime: number, count = 1) {
      for (let i = 0; i < count; i++) {
        zr.trigger('rendered', { elapsedTime })
      }
    },
    dispose: () => chart.dispose(),
  }
}

it('adapts queued starts to live paints on their own host without starving under constant load', () => {
  vi.stubGlobal('wx', host())
  vi.useFakeTimers()
  const chart = renderer()
  const policy = createRenderPressure(vi.fn())
  const run = vi.fn()
  const other = vi.fn()
  try {
    policy.bind(chart.zr)
    enqueueCanvasRestore(run)
    enqueueCanvasRestore(run)
    vi.stubGlobal('wx', host())
    enqueueCanvasRestore(other)
    for (let frame = 0; frame < 4; frame++) {
      chart.draw(80)
      expect(run).not.toHaveBeenCalled()
      vi.advanceTimersByTime(16)
      expect(other).toHaveBeenCalledTimes(1)
    }
    expect(run).toHaveBeenCalledTimes(1)
    chart.draw(4, 3)
    policy.bind()
    chart.draw(80)
    vi.advanceTimersByTime(16)
    expect(run).toHaveBeenCalledTimes(2)
  }
  finally {
    policy.bind()
    chart.dispose()
  }
})

it('detects uneven low FPS despite cheap paints without treating deliberate pacing or idle time as load', () => {
  vi.useFakeTimers()
  const chart = renderer()
  const change = vi.fn()
  const policy = createRenderPressure(change)
  function draw(gap: number) {
    vi.advanceTimersByTime(gap)
    chart.draw(2)
  }
  try {
    policy.bind(chart.zr)
    draw(16)
    for (let i = 0; i < 48; i++) {
      draw(50)
    }
    draw(5000)
    for (let i = 0; i < 24; i++) {
      draw(i === 10 ? 117 : 16)
    }
    expect(change).not.toHaveBeenCalled()
    for (let i = 0; i < 24; i++) {
      draw(i % 4 === 0 ? 46 : 16)
    }
    expect(policy.level).toBe(1)
    // 真机限帧后仍有长间隔，但画布绘制只需约 9ms，不能继续降至 20 FPS。
    for (let i = 0; i < 96; i++) {
      vi.advanceTimersByTime(i % 3 ? 33 : 80)
      chart.draw(9)
    }
    expect(policy.level).toBe(1)
    for (let i = 0; i < 150; i++) {
      draw(i % 2 ? 34 : 33)
    }
    expect(change.mock.calls).toEqual([[1], [0]])
  }
  finally {
    policy.bind()
    chart.dispose()
  }
})

it('only steps down after sustained slow paints and requires ample headroom to recover', () => {
  vi.useFakeTimers()
  const chart = renderer()
  const wake = vi.spyOn(chart.zr, 'wakeUp')
  const change = vi.fn()
  const policy = createRenderPressure(change)
  try {
    chart.draw(50, 100)
    policy.bind(chart.zr)
    chart.draw(500)
    vi.advanceTimersByTime(60000)
    expect(vi.getTimerCount()).toBe(0)
    expect(wake).not.toHaveBeenCalled()
    for (const cost of [2, 15, 7, Number.POSITIVE_INFINITY, -1]) {
      chart.draw(cost)
      chart.draw(20, 7)
    }
    expect(change).not.toHaveBeenCalled()
    chart.draw(20)
    expect(policy.level).toBe(1)
    chart.draw(45, 30)
    expect(policy.level).toBe(1)
    chart.draw(45, 8)
    expect(policy.level).toBe(2)
    chart.draw(12, 200)
    chart.draw(4, 119)
    expect(policy.level).toBe(2)
    chart.draw(4)
    expect(policy.level).toBe(1)
    chart.draw(4, 150)
    expect(change.mock.calls).toEqual([[1], [2], [1], [0]])
  }
  finally {
    policy.bind()
    chart.dispose()
  }
})

it('drops samples from hidden or replaced renderers but preserves cooldown across a rebuild', () => {
  const old = renderer()
  const next = renderer()
  const change = vi.fn()
  const policy = createRenderPressure(change)
  try {
    policy.bind(old.zr)
    old.draw(20, 7)
    policy.bind()
    old.draw(20, 100)
    policy.bind(old.zr)
    old.draw(20, 4)
    policy.bind(old.zr)
    expect(change).not.toHaveBeenCalled()
    old.draw(20, 4)
    policy.bind(next.zr)
    old.draw(50, 200)
    next.draw(50, 30)
    expect(change.mock.calls).toEqual([[1]])
    next.draw(50, 8)
    expect(change.mock.calls).toEqual([[1], [2]])
  }
  finally {
    policy.bind()
    old.dispose()
    next.dispose()
  }
})

it('locks memory pressure across repeated warnings and rebuilds until explicit reset', () => {
  const chart = renderer()
  const change = vi.fn()
  const policy = createRenderPressure(change)
  try {
    policy.memoryWarning()
    policy.bind(chart.zr)
    policy.memoryWarning()
    chart.draw(1, 400)
    expect(change.mock.calls).toEqual([[2]])
    policy.reset()
    policy.reset()
    chart.draw(50, 46)
    policy.memoryWarning()
    policy.bind()
    policy.bind(chart.zr)
    chart.draw(1, 400)
    expect(policy.level).toBe(2)
    policy.reset()
    expect(change.mock.calls).toEqual([[2], [0], [1], [2], [0]])
  }
  finally {
    policy.bind()
    chart.dispose()
  }
})
