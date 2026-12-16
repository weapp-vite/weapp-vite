import { expect, it } from 'vitest'
import { resolveStatefulHmrDevEngineFallback, resolveStatefulHmrStartupFallback } from './hmrRuntimeHostCapabilities'
import { loadHostRolldown } from './viteHost/engine'

it('admits WeChat stateful startup when its host engine exposes a supported HMR delivery API', async () => {
  const { DevEngine } = await loadHostRolldown()
  expect(await resolveStatefulHmrStartupFallback({ platform: 'weapp', runtime: 'stateful-experimental' }))
    .toEqual(resolveStatefulHmrDevEngineFallback(DevEngine))
  expect(await resolveStatefulHmrStartupFallback({ platform: 'weapp', runtime: 'classic' })).toBeUndefined()
  expect(await resolveStatefulHmrStartupFallback({ platform: 'alipay', runtime: 'stateful-experimental' })).toMatchObject({ code: 'platform' })
})

it('accepts both push registration and pull patch APIs, and falls back when neither is available', () => {
  class PushHmrDevEngine {
    registerClient() {}
  }
  class PullHmrDevEngine {
    renderPatch() {}
  }

  expect(resolveStatefulHmrDevEngineFallback(PushHmrDevEngine)).toBeUndefined()
  expect(resolveStatefulHmrDevEngineFallback(PullHmrDevEngine)).toBeUndefined()
  expect(resolveStatefulHmrDevEngineFallback(class UnsupportedDevEngine {})).toMatchObject({
    code: 'runtime-contract',
    message: expect.stringContaining('客户端注册或补丁拉取'),
  })
  expect(resolveStatefulHmrDevEngineFallback(undefined)).toMatchObject({ code: 'runtime-contract' })
})
