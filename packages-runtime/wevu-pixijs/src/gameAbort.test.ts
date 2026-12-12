import { expect, it, vi } from 'vitest'
import { createGameAbortController } from './gameAbort'

it('notifies remaining subscribers once and reports both thrown and rejected listeners', async () => {
  const { signal, abort } = createGameAbortController()
  const removed = vi.fn()
  const late = vi.fn()
  const delivered = vi.fn(() => signal.reason)
  const failure = new Error('listener failed')
  const rejection = new Error('async listener failed')
  const rejected = Promise.reject(rejection)
  // 不让测试宿主先报告未处理拒绝；仍要求取消器自己记录原始错误。
  void rejected.catch(() => {})
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    signal.addEventListener('abort', () => {
      signal.removeEventListener('abort', removed)
      signal.addEventListener('abort', late)
      throw failure
    })
    signal.addEventListener('abort', removed)
    signal.addEventListener('abort', () => rejected)
    signal.addEventListener('abort', delivered)
    signal.addEventListener('abort', delivered)
    abort(null)
    abort('later reason')
    await Promise.resolve()
    expect(signal.aborted).toBe(true)
    expect(delivered.mock.results.map(result => result.value)).toEqual([null])
    expect(removed).not.toHaveBeenCalled()
    expect(late).not.toHaveBeenCalled()
    expect(log.mock.calls).toEqual([
      ['Mini-game abort listener failed', failure],
      ['Mini-game abort listener failed', rejection],
    ])
  }
  finally {
    log.mockRestore()
  }
})
