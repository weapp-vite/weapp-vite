import { expect, it } from 'vitest'
import { resolveStatefulHmrDevEngineFallback, resolveStatefulHmrStartupFallback } from './hmrRuntimeHostCapabilities'
import { loadHostRolldown } from './viteHost/engine'

it('admits WeChat stateful startup only when its host engine exposes the validated client-registration API', async () => {
  const { DevEngine } = await loadHostRolldown()
  expect(await resolveStatefulHmrStartupFallback({ platform: 'weapp', runtime: 'stateful-experimental' }))
    .toEqual(resolveStatefulHmrDevEngineFallback(DevEngine))
  expect(await resolveStatefulHmrStartupFallback({ platform: 'weapp', runtime: 'classic' })).toBeUndefined()
  expect(await resolveStatefulHmrStartupFallback({ platform: 'alipay', runtime: 'stateful-experimental' })).toMatchObject({ code: 'platform' })
})

it('accepts validated client registration and falls back for pull-only or unsupported engines', () => {
  class PushHmrDevEngine {
    registerClient() {}
  }
  class PullHmrDevEngine {
    renderPatch() {}
  }

  expect(resolveStatefulHmrDevEngineFallback(PushHmrDevEngine)).toBeUndefined()
  expect(resolveStatefulHmrDevEngineFallback(PullHmrDevEngine)).toMatchObject({
    code: 'runtime-contract',
    message: expect.stringContaining('经过小程序验证'),
  })
  expect(resolveStatefulHmrDevEngineFallback(class UnsupportedDevEngine {})).toMatchObject({
    code: 'runtime-contract',
    message: expect.stringContaining('经过小程序验证'),
  })
  expect(resolveStatefulHmrDevEngineFallback(undefined)).toMatchObject({ code: 'runtime-contract' })
})
