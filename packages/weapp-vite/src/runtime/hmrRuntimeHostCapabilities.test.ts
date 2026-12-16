import { expect, it } from 'vitest'
import { resolveStatefulHmrDevEngineFallback, resolveStatefulHmrStartupFallback } from './hmrRuntimeHostCapabilities'
import { loadHostRolldown } from './viteHost/engine'

it('admits WeChat stateful startup only when its host engine exposes the client-registration API', async () => {
  const { DevEngine } = await loadHostRolldown()
  expect(await resolveStatefulHmrStartupFallback({ platform: 'weapp', runtime: 'stateful-experimental' }))
    .toEqual(resolveStatefulHmrDevEngineFallback(DevEngine))
  expect(await resolveStatefulHmrStartupFallback({ platform: 'weapp', runtime: 'classic' })).toBeUndefined()
  expect(await resolveStatefulHmrStartupFallback({ platform: 'alipay', runtime: 'stateful-experimental' })).toMatchObject({ code: 'platform' })
})

it('falls back when Rolldown exposes pull HMR without the push client-registration API', () => {
  class PushHmrDevEngine {
    registerClient() {}
  }
  class PullHmrDevEngine {
    renderPatch() {}
  }

  expect(resolveStatefulHmrDevEngineFallback(PushHmrDevEngine)).toBeUndefined()
  expect(resolveStatefulHmrDevEngineFallback(PullHmrDevEngine)).toMatchObject({ code: 'runtime-contract' })
  expect(resolveStatefulHmrDevEngineFallback(undefined)).toMatchObject({ code: 'runtime-contract' })
})
