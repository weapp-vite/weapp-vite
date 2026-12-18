import { init } from 'echarts'
import { afterEach, expect, it, vi } from 'vitest'
import { createRenderPressure, subscribeMemoryWarning } from './pressure'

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
