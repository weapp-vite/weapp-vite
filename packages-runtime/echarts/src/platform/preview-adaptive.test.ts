import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCanvasPreview, defaultPreviewPixelLimit } from './canvas'

function canvas() {
  return {
    width: 500,
    height: 300,
    getContext: () => ({} as CanvasRenderingContext2D),
    toDataURL: vi.fn(() => 'data:image/png;base64,AA=='),
  }
}

function paint(preview: { schedule: () => void }, frames: number) {
  for (let i = 0; i < frames; i++) {
    preview.schedule()
    vi.advanceTimersToNextTimer()
  }
}

describe('Skyline preview feedback', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('paces changed payloads, bounds the delay and does not charge duplicates for transfer', () => {
    const node = canvas()
    const publish = vi.fn()
    const preview = createCanvasPreview(node, publish, vi.fn())
    node.toDataURL.mockReturnValue('data:image/png;base64,'.padEnd(384 * 1024, 'A'))
    paint(preview, 1)
    preview.schedule()
    preview.schedule()
    vi.advanceTimersByTime(299)
    expect(node.toDataURL).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(1)
    expect(node.toDataURL).toHaveBeenCalledTimes(2)
    expect(publish).toHaveBeenCalledOnce()

    node.toDataURL.mockReturnValueOnce('data:image/png;base64,'.padEnd(768 * 1024, 'B'))
    preview.schedule()
    vi.advanceTimersByTime(100)
    expect(publish).toHaveBeenCalledTimes(2)
    preview.schedule()
    vi.advanceTimersByTime(499)
    expect(publish).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(1)
    expect(publish).toHaveBeenCalledTimes(3)
  })

  it('steps down on sustained bridge pressure, carries the cap across rebuilds and recovers more slowly', () => {
    const node = canvas()
    let frame = 0
    const large = 'data:image/png;base64,'.padEnd(300 * 1024, 'A')
    node.toDataURL.mockImplementation(() => large + frame++)
    const limits: number[] = []
    const change = (limit: number) => limits.push(limit)
    const initial = createCanvasPreview(node, vi.fn(), vi.fn(), change)
    paint(initial, 2)
    expect(limits).toEqual([])
    paint(initial, 1)
    expect(limits).toEqual([112500])
    initial.dispose()

    const rebuilt = createCanvasPreview(node, vi.fn(), vi.fn(), change, limits[0])
    paint(rebuilt, 9)
    expect(limits).toEqual([112500, 75000])
    node.toDataURL.mockImplementation(() => `data:image/png;base64,${frame++}`)
    paint(rebuilt, 11)
    expect(limits).toEqual([112500, 75000])
    node.toDataURL.mockReturnValueOnce(large)
    paint(rebuilt, 12)
    expect(limits).toEqual([112500, 75000])
    paint(rebuilt, 1)
    expect(limits).toEqual([112500, 75000, 112500])
    paint(rebuilt, 24)
    expect(limits).toEqual([112500, 75000, 112500, defaultPreviewPixelLimit])
  })

  it('does not combine slow encodes across idle or hidden periods and cancels pending feedback on disposal', () => {
    const node = canvas()
    node.toDataURL.mockImplementation(() => {
      vi.setSystemTime(Date.now() + 30)
      return 'data:image/png;base64,AA=='
    })
    const change = vi.fn()
    const preview = createCanvasPreview(node, vi.fn(), vi.fn(), change)
    paint(preview, 2)
    vi.advanceTimersByTime(2000)
    paint(preview, 2)
    preview.schedule()
    preview.suspend()
    preview.schedule()
    vi.advanceTimersByTime(500)
    expect(node.toDataURL).toHaveBeenCalledTimes(4)
    preview.resume()
    vi.advanceTimersByTime(100)
    expect(node.toDataURL).toHaveBeenCalledTimes(5)
    expect(change).not.toHaveBeenCalled()
    paint(preview, 2)
    expect(change).toHaveBeenCalledExactlyOnceWith(112500)
    paint(preview, 2)
    preview.schedule()
    preview.dispose()
    preview.resume()
    preview.schedule()
    vi.advanceTimersByTime(1000)
    expect(node.toDataURL).toHaveBeenCalledTimes(9)
    expect(change).toHaveBeenCalledOnce()
  })

  it('cancels a reentrant render when applying the new cap fails', () => {
    const node = canvas()
    const failure = new Error('resize failed')
    const report = vi.fn()
    const preview = createCanvasPreview(node, vi.fn(), report, () => {
      preview.schedule()
      throw failure
    }, 112500)
    paint(preview, 12)
    expect(report).toHaveBeenCalledExactlyOnceWith(failure)
    preview.schedule()
    vi.advanceTimersByTime(1000)
    expect(node.toDataURL).toHaveBeenCalledTimes(12)
  })
})
