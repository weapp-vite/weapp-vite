import { expect, it } from 'vitest'
import { resolveStatefulHmrDevEngineFallback, resolveStatefulHmrStartupFallback } from './hmrRuntimeHostCapabilities'
import { loadHostRolldown } from './viteHost/engine'

it('admits the installed pull engine for WeChat and preserves the platform boundary', async () => {
  const { DevEngine } = await loadHostRolldown()
  expect(typeof DevEngine.prototype.renderPatch).toBe('function')
  expect(await resolveStatefulHmrStartupFallback({ platform: 'weapp', runtime: 'stateful-experimental' })).toBeUndefined()
  expect(await resolveStatefulHmrStartupFallback({ platform: 'weapp', runtime: 'classic' })).toBeUndefined()
  expect(await resolveStatefulHmrStartupFallback({ platform: 'alipay', runtime: 'stateful-experimental' })).toMatchObject({ code: 'platform' })
})

it('requires renderPatch even if an older engine exposes client registration', () => {
  class PushHmrDevEngine {
    registerClient() {}
  }
  class PullHmrDevEngine {
    renderPatch() {}
  }

  expect(resolveStatefulHmrDevEngineFallback(PushHmrDevEngine)).toMatchObject({ code: 'runtime-contract', message: expect.stringContaining('renderPatch') })
  expect(resolveStatefulHmrDevEngineFallback(PullHmrDevEngine)).toBeUndefined()
  expect(resolveStatefulHmrDevEngineFallback(undefined)).toMatchObject({ code: 'runtime-contract' })
})
