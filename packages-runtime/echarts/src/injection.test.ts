import { init, setPlatformAPI } from 'echarts/core'
import { expect, it, vi } from 'vitest'
import { provideECharts, provideEChartsLoader, useEChartsContext } from './injection'

vi.mock('wevu', () => {
  const bindings = new Map<symbol, unknown>()
  return {
    provide: (key: symbol, value: unknown) => bindings.set(key, value),
    inject: (key: symbol) => bindings.get(key),
  }
})

it('shares a lazy engine only within its provider and retries after a failed download', async () => {
  const engine = { init, setPlatformAPI }
  const load = vi.fn(async () => engine).mockRejectedValueOnce(new Error('offline'))
  provideEChartsLoader(load)
  const first = useEChartsContext().loadEngine!
  const second = useEChartsContext().loadEngine!
  expect(load).not.toHaveBeenCalled()
  const pending = first()
  expect(second()).toBe(pending)
  await expect(pending).rejects.toThrow('offline')
  expect(await second()).toBe(engine)
  expect(await first()).toBe(engine)
  expect(load).toHaveBeenCalledTimes(2)
  provideEChartsLoader(load)
  expect(await useEChartsContext().loadEngine!()).toBe(engine)
  expect(load).toHaveBeenCalledTimes(3)
  provideECharts(engine)
  expect(useEChartsContext()).toMatchObject({ echarts: engine, loadEngine: undefined })
})
