import { createContext, runInContext } from 'node:vm'
import {
  WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY,
  WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY,
  WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD,
  WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE,
} from '@weapp-core/constants'
import { describe, expect, it, vi } from 'vitest'
import { createStatefulHmrRolldownRuntimeSource } from './commonRuntime'
import { createStatefulHmrControlSource } from './runtimeSource'
import { createHost } from './runtimeTestHost'

interface ClientRequest {
  data: { action: string, buildId: string, version: number, query?: string, sessionId: string, failure?: { reason: string, message?: string } }
  success: (result: { statusCode: number, data: { type?: string, ready?: boolean, buildId?: string, modulePath?: string } }) => void
  fail: (error: { errMsg: string, errno?: number }) => void
}

const runtimeMethods = ['prepareUpdate', 'prepareRunnableUpdate', 'ensureRunnable', 'applyPreparedUpdate', 'refetchDropped', 'hasCaughtUpChanges', 'reloadNeeded']

function createClient(outputGeneration?: number) {
  const requests: ClientRequest[] = []
  const requiredModules = new Map<string, () => unknown>()
  const requireModule = vi.fn((filename: string) => requiredModules.get(filename)?.())
  const context = createContext({
    console: { warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
    setTimeout: vi.fn(),
    clearTimeout: vi.fn(),
    require: requireModule,
    wx: {
      request(options: ClientRequest) {
        requests.push(options)
        return { abort: vi.fn() }
      },
    },
  })
  runInContext(createStatefulHmrRolldownRuntimeSource(), context)
  runInContext(createStatefulHmrControlSource({ buildId: 'build', token: 'token', url: 'http://localhost/hmr', outputGeneration }), context)
  requests[0]!.success({ statusCode: 200, data: { type: 'registered', ready: true } })
  return {
    context,
    requests,
    requiredModules,
    requireModule,
    client: context[WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY],
    bridge: context[WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY],
    runtime: context.__rolldown_runtime__,
    batch: { buildId: 'build', fromVersion: 0, targetVersion: 1, changedIds: [] },
  }
}

function createPageClient(outputGeneration?: number) {
  const fixture = createClient(outputGeneration)
  const { runtime, client, batch } = fixture
  runtime.registerGraph({ ids: ['page', 'dep'], localCount: 2, edges: [[1], []], nums: [0, 1], epoch: 42 })
  runtime.registerModule('page', { exports: 'original' })
  runtime.registerFactory('dep', () => runtime.registerModule('dep', { exports: 'initial dep' }))
  const accepted = vi.fn()
  runtime.createModuleHotContext('page').accept(accepted)
  const update = (id = 'page') => client.receiveBatch({ ...batch, changedIds: [id] }, () => runtime.markStale([id], 1))
  const firstPull = () => vi.waitUntil(() => fixture.requests.find(request => request.data.action === 'pull'), { interval: 1 })
  return { ...fixture, update, accepted, firstPull }
}

describe('shared stateful runtime capability gate', () => {
  it('encodes Rolldown 1.5 pull queries when the host has no browser btoa global', () => {
    const fixture = createClient()
    try {
      expect(runInContext('typeof btoa', fixture.context)).toBe('function')
      expect(fixture.runtime.encodeHave(new Set(['src/page.ts']), new Set(), 9)).toContain('&n=9')
    }
    finally { fixture.client.stop() }
  })

  it('waits for payload execution before updating live exports, disposing and reporting the batch', async () => {
    const { client, runtime, requests, batch } = createClient(7)
    const changedIds = ['page']
    const accepted = vi.fn()
    const install = (value: number) => {
      runtime.registerModule('page', { exports: value })
      const hot = runtime.createModuleHotContext('page')
      hot.accept(accepted)
      hot.dispose((data: { saved: number }) => {
        data.saved = value
      })
    }
    runtime.registerGraph({ ids: changedIds, localCount: 1, edges: [[]], nums: [0], epoch: 42 })
    install(0)
    const data = runtime.contexts.get('page').data
    try {
      for (const version of [0, 1]) {
        const generation = 8 + version
        const meta = { ...batch, changedIds, fromVersion: version, targetVersion: version + 1 }
        const applying = client.receiveBatch(meta, () => runtime.markStale(changedIds, generation))
        const pull = await vi.waitUntil(() => requests.find(request => request.data.action === 'pull' && request.data.version === version))
        const query = pull.data.query!
        const params = new URLSearchParams(query)
        expect(params.get('s')).toBe('42')
        expect(params.get('g')).toBe(String(generation))
        expect(params.has('u')).toBe(true)
        pull.success({ statusCode: 200, data: { type: 'payload-published' } })
        const duplicate = vi.fn()
        await client.receiveBatch(meta, duplicate)
        expect(duplicate).not.toHaveBeenCalled()
        const payload = { buildId: batch.buildId, sessionId: pull.data.sessionId, query }
        client.receivePayload({ ...payload, sessionId: 'retired' }, duplicate)
        expect(duplicate).not.toHaveBeenCalled()
        client.receivePayload(payload, () => {
          runtime.beginPayload(generation, Number(params.get('n'))).registerFactory('page', () => install(version + 1))
        })
        expect(runtime.loadExports('page')).toBe(version)
        expect(runtime.appliedGen).toBe(generation - 1)
        expect(client.getVersion()).toBe(version)
        const execution = requests.at(-1)!
        expect(execution.data).toMatchObject({ action: 'payload-executed', query, version })
        execution.success({ statusCode: 200, data: { type: 'acknowledged' } })
        await applying
        expect(client.getLastApply()).toMatchObject({ changedIds, initialized: changedIds })
        expect(runtime.loadExports('page')).toBe(version + 1)
        expect(runtime.appliedGen).toBe(generation)
        expect(accepted).toHaveBeenLastCalledWith(version + 1)
        expect(runtime.contexts.get('page').data).toBe(data)
        expect(data.saved).toBe(version)
        expect(requests.at(-1)!.data).toMatchObject({ action: 'poll', version: version + 1 })
      }
      const releases = requests.filter(request => request.data.action === 'release')
      expect(releases.map(request => request.data.query)).toEqual([requests.find(request => request.data.action === 'pull')!.data.query])
      const applying = client.receiveBatch({ ...batch, fromVersion: 2, targetVersion: 3, changedIds }, () => runtime.markStale(changedIds, 10))
      const pull = await vi.waitUntil(() => requests.find(request => request.data.action === 'pull' && request.data.version === 2))
      releases[0]!.fail({ errMsg: 'release unavailable' })
      await Promise.resolve()
      expect(client.getTransportState()).toMatchObject({ phase: 'applying', version: 2 })
      client.receivePayload(pull.data, () => runtime.beginPayload(10).registerFactory('page', () => install(3)))
      requests.at(-1)!.success({ statusCode: 200, data: { type: 'acknowledged' } })
      await applying
      expect(runtime.loadExports('page')).toBe(3)
      expect(requests.at(-1)!.data).toMatchObject({ action: 'poll', version: 3 })
      expect(requests.some(request => request.data.action === 'rebuild')).toBe(false)
    }
    finally { client.stop() }
  })

  it('requests a classic rebuild when the host replaces the client with unapplied runtime changes', async () => {
    const fixture = createClient()
    fixture.runtime.hasCaughtUpChanges = () => true
    try {
      runInContext(createStatefulHmrControlSource({ buildId: 'build', token: 'token', url: 'http://localhost/hmr' }), fixture.context)
      const replacement = fixture.context[WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY]
      const apply = vi.fn()

      fixture.requests[2]!.success({ statusCode: 200, data: { type: 'registered', ready: true } })

      expect(apply).not.toHaveBeenCalled()
      expect(replacement.getVersion()).toBe(0)
      expect(fixture.requests.at(-1)!.data).toMatchObject({
        action: 'rebuild',
        version: 0,
        failure: {
          reason: 'runtime-contract',
          message: expect.stringContaining('增量载荷可能无法重新执行'),
        },
      })
    }
    finally {
      fixture.context[WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY]?.stop()
      fixture.client.stop()
    }
  })

  it('requests a classic rebuild when a replaced client cannot replay a published batch', () => {
    const fixture = createClient()
    try {
      runInContext(createStatefulHmrControlSource({ buildId: 'build', token: 'token', url: 'http://localhost/hmr' }), fixture.context)
      const replacement = fixture.context[WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY]

      fixture.requests[2]!.success({ statusCode: 200, data: { type: 'registered', ready: true } })
      expect(fixture.requests[3]!.data.action).toBe('poll')
      fixture.requests[3]!.success({ statusCode: 200, data: { type: 'batch-published' } })

      expect(replacement.getVersion()).toBe(0)
      expect(fixture.requests.at(-1)!.data).toMatchObject({
        action: 'rebuild',
        version: 0,
        failure: {
          reason: 'runtime-contract',
          message: expect.stringContaining('宿主替换状态保持 HMR 客户端后'),
        },
      })
    }
    finally {
      fixture.context[WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY]?.stop()
      fixture.client.stop()
    }
  })

  it('keeps polling after a published batch while the current client remains active', () => {
    const fixture = createClient()
    try {
      fixture.requests[1]!.success({ statusCode: 200, data: { type: 'batch-published', targetVersion: 1 } })

      expect(fixture.client.getTransportState().phase).toBe('polling')
      expect(fixture.requests.some(request => request.data.action === 'rebuild')).toBe(false)
    }
    finally { fixture.client.stop() }
  })

  it('loads a published batch through a fresh AppService module path', async () => {
    const fixture = createClient()
    try {
      const modulePath = './notification-0123456789abcdef.js'
      const poll = fixture.requests[1]!
      const apply = vi.fn()
      fixture.requiredModules.set(modulePath, () => fixture.client.receiveBatch({
        ...fixture.batch,
        sessionId: poll.data.sessionId,
      }, apply))

      poll.success({ statusCode: 200, data: { type: 'batch-published', targetVersion: 1, modulePath } })
      await vi.waitFor(() => expect(apply).toHaveBeenCalledOnce())
      await vi.waitFor(() => expect(fixture.client.getVersion()).toBe(1))

      expect(fixture.requireModule).toHaveBeenCalledExactlyOnceWith(modulePath)
    }
    finally { fixture.client.stop() }
  })

  it('loads a published payload through a fresh AppService module path', async () => {
    const fixture = createPageClient()
    try {
      const modulePath = './payload-0123456789abcdef.js'
      const applying = fixture.update()
      const pull = await fixture.firstPull()
      fixture.requiredModules.set(modulePath, () => fixture.client.receivePayload(pull.data, () => {
        fixture.runtime.beginPayload(1).registerFactory('page', () => fixture.runtime.registerModule('page', { exports: 'published' }))
      }))
      pull.success({ statusCode: 200, data: { type: 'payload-published', modulePath } })
      const execution = await vi.waitUntil(() => fixture.requests.find(request => request.data.action === 'payload-executed'))
      execution.success({ statusCode: 200, data: { type: 'acknowledged' } })
      await applying

      expect(fixture.requireModule).toHaveBeenCalledExactlyOnceWith(modulePath)
      expect(fixture.runtime.loadExports('page')).toBe('published')
      expect(fixture.client.getVersion()).toBe(1)
    }
    finally { fixture.client.stop() }
  })

  it('reports payload execution timeouts with a stable error and retained stack details', async () => {
    const fixture = createPageClient()
    try {
      const applying = fixture.update()
      const pull = await fixture.firstPull()
      pull.success({ statusCode: 200, data: { type: 'payload-published' } })
      const timeout = vi.mocked(fixture.context.setTimeout).mock.calls.findLast(([, delay]) => delay === 30_000)?.[0]
      expect(timeout).toBeDefined()
      timeout!()
      await applying

      expect(fixture.context.console.error).toHaveBeenCalledWith('[weapp-vite] stateful HMR patch failed: HMR payload execution timed out')
      expect(fixture.context.console.debug).toHaveBeenCalledWith('[weapp-vite] stateful HMR patch stack', expect.stringContaining('HMR payload execution timed out'))
      expect(fixture.requests.at(-1)!.data.action).toBe('rebuild')
    }
    finally { fixture.client.stop() }
  })

  it.each([
    { action: 'pull', statusCode: 202 },
    { action: 'pull', statusCode: 409 },
    { action: 'payload-executed', statusCode: 409 },
    { action: 'refetch', statusCode: 202 },
    { action: 'pull', statusCode: 410 },
  ])('cancels the batch on $action HTTP $statusCode without reporting a business failure', async ({ action, statusCode }) => {
    const { client, runtime, update, firstPull, requests, context } = createPageClient()
    try {
      const applying = update(action === 'refetch' ? 'dep' : 'page')
      const pull = await firstPull()
      const stale = vi.fn()
      if (action === 'payload-executed') {
        client.receivePayload(pull.data, () => runtime.beginPayload(1).registerFactory('page', stale))
        expect(requests.at(-1)!.data.action).toBe(action)
      }
      const response = requests.at(-1)!
      response.success({ statusCode, data: { type: statusCode === 410 ? 'retired' : 'rebuilding', buildId: 'build' } })
      await applying
      expect(client.getVersion()).toBe(0)
      expect(context.console.error).not.toHaveBeenCalled()
      expect(requests.some(request => request.data.action === 'rebuild')).toBe(false)
      if (statusCode === 410) {
        expect(client.getTransportState().phase).toBe('stopped')
        expect(requests.at(-1)).toBe(pull)
        return
      }
      expect(client.getTransportState()).toMatchObject({ phase: 'registering', initialReady: false })
      context.setTimeout.mock.lastCall[0]()
      const register = requests.at(-1)!
      expect(register.data).toMatchObject({ action: 'register', version: 0, buildId: 'build' })
      register.success({ statusCode: 200, data: { type: 'registered' } })
      pull.success({ statusCode: 410, data: { type: 'retired' } })
      response.fail({ errMsg: 'late response' })
      client.receivePayload(pull.data, stale)
      expect(stale).not.toHaveBeenCalled()
      expect(runtime.loadExports('page')).toBe('original')
      expect(requests.at(-1)!.data).toMatchObject({ action: 'poll', version: 0, buildId: 'build' })
      expect(client.getTransportState().phase).toBe('polling')
    }
    finally { client.stop() }
  })

  it('preserves edits and lifecycle callbacks while waiting for both the payload and execution receipt', async () => {
    const { client, bridge, runtime, update, firstPull, requests, accepted } = createPageClient()
    const host = createHost()
    const onShow = vi.fn()
    bridge.installNative('Page', (definition: object) => definition)
    const page = bridge.Page({ onShow })
    page.onLoad.call(host)
    try {
      const applying = update()
      const pull = await firstPull()
      expect(bridge.isApplying()).toBe(false)
      page.onShow.call(host)
      host.data.input = 'first edit'
      const factory = vi.fn(() => {
        page.onShow.call(host)
        host.data.input = 'replacement default'
        runtime.registerModule('page', { exports: 'updated' })
      })
      client.receivePayload(pull.data, () => runtime.beginPayload(1).registerFactory('page', factory))
      const execution = requests.at(-1)!
      client.receivePayload(pull.data, factory)
      pull.success({ statusCode: 409, data: { type: 'rebuilding' } })
      page.onShow.call(host)
      host.data.input = 'second edit'
      expect(bridge.isApplying()).toBe(false)
      execution.success({ statusCode: 200, data: { type: 'acknowledged' } })
      await applying
      page.onShow.call(host)
      expect(onShow).toHaveBeenCalledTimes(3)
      expect(factory).toHaveBeenCalledOnce()
      expect(accepted).toHaveBeenCalledExactlyOnceWith('updated')
      expect(host.data.input).toBe('second edit')
      expect(client.getVersion()).toBe(1)
    }
    finally { client.stop() }
  })

  it('waits for dropped dependencies and applies catch-up before acknowledging the notification', async () => {
    const { client, runtime, bridge, update, firstPull, requests, accepted } = createPageClient()
    try {
      const applying = update('dep')
      const pull = await firstPull()
      expect(bridge.isApplying()).toBe(false)
      expect(client.getTransportState()).toMatchObject({ phase: 'applying', version: 0 })
      expect(requests.map(request => request.data.action)).toEqual(['register', 'poll', 'pull'])
      pull.success({ statusCode: 200, data: { type: 'payload-published' } })
      client.receivePayload(pull.data, () => {
        const payload = runtime.beginPayload(2, Number(new URLSearchParams(pull.data.query).get('n')))
        payload.catchUp([{ gen: 2, staleIds: ['page'], changedIds: ['page'] }])
        payload.registerFactory('dep', () => runtime.registerModule('dep', { exports: 'updated dep' }))
        payload.registerFactory('page', () => runtime.registerModule('page', { exports: runtime.initModule('dep') }))
      })
      const execution = requests.at(-1)!
      expect(execution.data).toMatchObject({ action: 'payload-executed', version: 0 })
      expect(client.getVersion()).toBe(0)
      execution.success({ statusCode: 200, data: { type: 'acknowledged' } })
      await applying
      expect(accepted).toHaveBeenCalledExactlyOnceWith('updated dep')
      expect(runtime.appliedGen).toBe(2)
      expect(requests.at(-1)!.data).toMatchObject({ action: 'poll', version: 1 })
    }
    finally { client.stop() }
  })

  it('applies changes learned by dynamic import without waiting for a push or advancing its version', async () => {
    const { client, runtime, firstPull, requests, accepted, update } = createPageClient()
    try {
      const dynamic = runtime.loadDynamic('other')
      const pull = await firstPull()
      requests[1]!.success({ statusCode: 200, data: { type: 'changed' } })
      expect(requests.at(-1)).toBe(pull)
      client.receivePayload(pull.data, () => {
        const payload = runtime.beginPayload(1, Number(new URLSearchParams(pull.data.query).get('n')))
        payload.catchUp([{ gen: 1, staleIds: ['page'], changedIds: ['page'] }])
        payload.registerFactory('other', () => runtime.registerModule('other', { exports: 'dynamic' }))
        payload.registerFactory('page', () => runtime.registerModule('page', { exports: 'caught up' }))
      })
      const execution = requests.at(-1)!
      expect(execution.data.action).toBe('payload-executed')
      execution.success({ statusCode: 200, data: { type: 'acknowledged' } })
      expect(await dynamic).toBe('dynamic')
      await vi.waitFor(() => expect(accepted).toHaveBeenCalledExactlyOnceWith('caught up'), { interval: 1 })
      expect(runtime.appliedGen).toBe(1)
      expect(requests.at(-1)!.data).toMatchObject({ action: 'poll', version: 0 })
      expect(client.getTransportState()).toMatchObject({ phase: 'polling', version: 0 })
      expect(requests.filter(request => request.data.action === 'poll')).toHaveLength(2)
      await update()
      expect(client.getVersion()).toBe(1)
      expect(accepted).toHaveBeenCalledOnce()
      expect(runtime.loadExports('page')).toBe('caught up')
    }
    finally { client.stop() }
  })

  it('restores the bridge and keeps the original failure when a replacement factory throws', async () => {
    const { client, runtime, bridge, firstPull, update, requests, context } = createPageClient()
    const error = new TypeError('replacement setup failed')
    const applying = update()
    try {
      const pull = await firstPull()
      const factory = vi.fn(() => {
        expect(bridge.isApplying()).toBe(true)
        throw error
      })
      client.receivePayload(pull.data, () => runtime.beginPayload(1).registerFactory('page', factory))
      requests.at(-1)!.success({ statusCode: 200, data: { type: 'acknowledged' } })
      await applying
      expect(factory).toHaveBeenCalledOnce()
      expect(bridge.isApplying()).toBe(false)
      expect(context.console.error).toHaveBeenCalledExactlyOnceWith('[weapp-vite] stateful HMR patch failed', error)
      expect(requests.at(-1)!.data).toMatchObject({ action: 'rebuild', version: 0, failure: { reason: 'patch-failed', message: error.message } })
    }
    finally { client.stop() }
  })

  it('sends the failed payload identity immediately and reports the original exception even if the report fails', async () => {
    const { client, update, firstPull, requests, context } = createPageClient()
    const original = new TypeError('payload registration failed')
    try {
      const applying = update()
      const pull = await firstPull()
      client.receivePayload(pull.data, () => {
        throw original
      })
      const failed = requests.at(-1)!
      expect(failed.data).toMatchObject({ action: 'payload-failed', query: pull.data.query, version: 0, sessionId: pull.data.sessionId })
      failed.fail({ errMsg: 'report unavailable' })
      await applying
      expect(context.console.error).toHaveBeenCalledExactlyOnceWith('[weapp-vite] stateful HMR patch failed', original)
      expect(requests.at(-1)!.data).toMatchObject({ action: 'rebuild', failure: { reason: 'patch-failed', message: original.message } })
      expect(requests.some(request => request.data.action === 'payload-executed')).toBe(false)
      expect(client.getVersion()).toBe(0)
    }
    finally { client.stop() }
  })

  it('requests a full reload without a patch failure when a payload rejects the runtime generation', async () => {
    const { client, runtime, update, firstPull, requests, context } = createPageClient()
    try {
      const applying = update()
      const pull = await firstPull()
      client.receivePayload(pull.data, () => runtime.reloadNeeded('unknown epoch'))
      await applying
      const rebuild = requests.at(-1)!
      expect(rebuild.data.action).toBe('rebuild')
      expect(rebuild.data.failure).toBeUndefined()
      expect(client.getVersion()).toBe(0)
      expect(context.console.error).not.toHaveBeenCalled()
      rebuild.success({ statusCode: 202, data: { type: 'rebuilding' } })
      expect(client.getTransportState().phase).toBe('registering')
    }
    finally { client.stop() }
  })

  it('defers a pending poll until every payload receipt settles and ignores stale payload sessions', async () => {
    const { client, requests } = createClient()
    try {
      const first = client.pullPatch('first')
      const second = client.pullPatch('second')
      requests[1]!.success({ statusCode: 200, data: { type: 'changed' } })
      const apply = vi.fn()
      const stalePayload = vi.fn()
      client.receivePayload({ ...requests[2]!.data, sessionId: 'old-session' }, stalePayload)
      expect(stalePayload).not.toHaveBeenCalled()
      for (const [index, pending] of [first, second].entries()) {
        const pull = requests[index + 2]!
        client.receivePayload(pull.data, apply)
        const receipt = requests.at(-1)!
        expect(receipt.data).toMatchObject({ action: 'payload-executed', version: 0, query: pull.data.query })
        expect(requests.filter(request => request.data.action === 'poll')).toHaveLength(1)
        receipt.success({ statusCode: 200, data: { type: 'acknowledged' } })
        await pending
      }
      expect(apply).toHaveBeenCalledTimes(2)
      expect(requests.at(-1)!.data).toMatchObject({ action: 'poll', version: 0 })
    }
    finally { client.stop() }
  })

  it('does not classify malformed rebuild responses as recoverable', async () => {
    const { client, firstPull, update, requests } = createPageClient()
    try {
      const applying = update()
      const pull = await firstPull()
      pull.success({ statusCode: 500, data: { type: 'rebuilding' } })
      await applying
      expect(requests.at(-1)!.data).toMatchObject({ action: 'rebuild', failure: { reason: 'patch-failed' } })
      expect(client.getVersion()).toBe(0)
    }
    finally { client.stop() }
  })

  it('does not import a query encoded before the control script was replaced', async () => {
    const { client, update, context, requests } = createPageClient()
    const applying = update()
    runInContext(createStatefulHmrControlSource({ buildId: 'next', token: 'token', url: 'http://localhost/hmr' }), context)
    try {
      await applying
      expect(client.getTransportState().phase).toBe('stopped')
      expect(requests.map(request => request.data.action)).toEqual(['register', 'poll', 'register'])
    }
    finally { context[WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY].stop() }
  })

  it('does not release a cancelled pull through a replacement client', async () => {
    const { client, runtime, requests, batch, context, bridge } = createClient()
    runtime.registerGraph({ ids: ['page'], localCount: 1, edges: [[]], nums: [0], epoch: 42 })
    runtime.registerModule('page', { exports: 'original' })
    runtime.createModuleHotContext('page').accept()
    const applying = client.receiveBatch({ ...batch, changedIds: ['page'] }, () => runtime.markStale(['page'], 1))
    const pull = await vi.waitUntil(() => requests.find(request => request.data.action === 'pull'))
    runInContext(createStatefulHmrControlSource({ buildId: 'next', token: 'token', url: 'http://localhost/hmr' }), context)
    try {
      await applying
      const stale = vi.fn()
      client.receivePayload({ buildId: batch.buildId, sessionId: pull.data.sessionId, query: pull.data.query }, stale)
      expect(stale).not.toHaveBeenCalled()
      expect(bridge.isApplying()).toBe(false)
      expect(runtime.loadExports('page')).toBe('original')
      expect(client.getVersion()).toBe(0)
      expect(requests.map(request => request.data.action)).toEqual(['register', 'poll', 'pull', 'register'])
    }
    finally { context[WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY].stop() }
  })

  it.each(['bridge missing', 'bridge not ready', 'beginUpdate', 'endUpdate', ...runtimeMethods, 'installNative', 'takeNativeDefinitions', 'App', 'Page', 'Component'])(
    'reports %s once before accepting any more native entries or batches',
    (missing) => {
      const fixture = createClient()
      const apply = vi.fn()
      try {
        if (missing === 'bridge missing') {
          expect(runInContext(`Reflect.deleteProperty(globalThis, ${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)})`, fixture.context)).toBe(true)
          expect(runInContext(`${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)} in globalThis`, fixture.context)).toBe(false)
        }
        else if (missing === 'bridge not ready') {
          fixture.bridge.ready = false
        }
        else { Reflect.set(runtimeMethods.includes(missing) ? fixture.runtime : fixture.bridge, missing, undefined) }
        expect(fixture.client[WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD](true)).toBe(false)
        expect(fixture.client[WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD](true)).toBe(false)
        fixture.client.receiveBatch(fixture.batch, apply)
        fixture.client.payloadDelivered('late-entry.js', 'build')
        const rebuilds = fixture.requests.filter(request => request.data.action === 'rebuild')
        expect(rebuilds).toHaveLength(1)
        expect(rebuilds[0]!.data).toMatchObject({ action: 'rebuild', version: 0, failure: { reason: 'bridge-not-ready' } })
        expect(apply).not.toHaveBeenCalled()
        expect(fixture.client.getVersion()).toBe(0)
        expect(fixture.context.setTimeout).not.toHaveBeenCalled()
        expect(fixture.context.console.warn).toHaveBeenCalledExactlyOnceWith('[weapp-vite] stateful HMR bridge is not ready; rebuilding in classic mode')
        expect(fixture.context.console.error).not.toHaveBeenCalled()
      }
      finally { fixture.client.stop() }
    },
  )

  it.each(runtimeMethods)('checks the batch dependency %s before executing business code', (missing) => {
    const fixture = createClient()
    const apply = vi.fn()
    try {
      Reflect.set(fixture.runtime, missing, undefined)
      fixture.client.receiveBatch(fixture.batch, apply)
      expect(apply).not.toHaveBeenCalled()
      expect(fixture.requests.at(-1)!.data).toMatchObject({ action: 'rebuild', failure: { reason: 'bridge-not-ready' } })
      expect(fixture.client.getVersion()).toBe(0)
      expect(fixture.context.console.error).not.toHaveBeenCalled()
    }
    finally { fixture.client.stop() }
  })

  it('uses the same ready contract for native entries and batches while preserving business failure classification', () => {
    const fixture = createClient()
    const failure = new Error('business failure after ready gate')
    try {
      expect(fixture.client[WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD](true)).toBe(true)
      expect(fixture.client[WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD]()).toBe(true)
      fixture.client.receiveBatch(fixture.batch, () => {
        throw failure
      })
      expect(fixture.requests.at(-1)!.data).toMatchObject({ action: 'rebuild', version: 0, failure: { reason: 'patch-failed', message: failure.message } })
      expect(fixture.context.console.error).toHaveBeenCalledExactlyOnceWith('[weapp-vite] stateful HMR patch failed', failure)
      expect(fixture.context.console.warn).not.toHaveBeenCalled()
    }
    finally { fixture.client.stop() }
  })

  it('retains the accepted version when a later native replay loses its runtime contract', async () => {
    const fixture = createClient()
    try {
      fixture.client.receiveBatch(fixture.batch, () => {})
      await vi.waitFor(() => expect(fixture.client.getVersion()).toBe(1))
      expect(runInContext(`Reflect.deleteProperty(globalThis, ${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)})`, fixture.context)).toBe(true)
      expect(runInContext(`${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)} in globalThis`, fixture.context)).toBe(false)
      expect(fixture.client[WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD](true)).toBe(false)
      expect(fixture.requests.at(-1)!.data).toMatchObject({ action: 'rebuild', version: 1, failure: { reason: 'bridge-not-ready' } })
      expect(fixture.client.getVersion()).toBe(1)
    }
    finally { fixture.client.stop() }
  })

  it('keeps a stopped client inactive when a stale native entry checks its contract', () => {
    const fixture = createClient()
    fixture.client.stop()
    expect(fixture.client[WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD](true)).toBe(false)
    expect(fixture.requests.map(request => request.data.action)).toEqual(['register', 'poll'])
    expect(fixture.context.console.warn).not.toHaveBeenCalled()
  })

  it.each(['missing bridge', 'unsupported registration'])('stops after the first %s fallback transport failure and ignores late callbacks, entries and batches', (capability) => {
    const fixture = createClient()
    const apply = vi.fn()
    try {
      const stalePoll = fixture.requests.at(-1)!
      if (capability === 'missing bridge') {
        expect(runInContext(`Reflect.deleteProperty(globalThis, ${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)})`, fixture.context)).toBe(true)
        expect(runInContext(`${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)} in globalThis`, fixture.context)).toBe(false)
        expect(fixture.client[WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD](true)).toBe(false)
      }
      else {
        fixture.bridge.endUpdate = vi.fn()
        fixture.client.receiveBatch(fixture.batch, () => {
          throw Object.assign(new Error('native registration shape changed'), { code: WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE })
        })
      }
      const rebuild = fixture.requests.at(-1)!
      rebuild.fail({ errMsg: 'request:fail fallback unavailable', errno: 1 })
      const firstFailure = { action: 'rebuild', errMsg: 'request:fail fallback unavailable', errno: 1 }
      expect(fixture.client.getTransportState()).toMatchObject({ phase: 'stopped', version: 0, lastRequestError: firstFailure })
      stalePoll.fail({ errMsg: 'request:fail stale poll' })
      rebuild.success({ statusCode: 200, data: { type: 'rebuilding' } })
      rebuild.fail({ errMsg: 'request:fail late duplicate' })
      expect(fixture.client[WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD](true)).toBe(false)
      fixture.client.receiveBatch(fixture.batch, apply)
      fixture.client.payloadDelivered('late-entry.js', 'build')
      expect(fixture.requests.map(request => request.data.action)).toEqual(['register', 'poll', 'rebuild'])
      expect(fixture.context.setTimeout).not.toHaveBeenCalled()
      expect(apply).not.toHaveBeenCalled()
      expect(fixture.client.getTransportState()).toMatchObject({ phase: 'stopped', lastRequestError: firstFailure })
      expect(fixture.context.console.error).toHaveBeenCalledExactlyOnceWith('[weapp-vite] stateful HMR classic fallback request failed', firstFailure)
    }
    finally { fixture.client.stop() }
  })

  it.each(['missing bridge', 'unsupported registration'])('stops the %s fallback client after a rebuilding response without registering or polling again', (capability) => {
    const fixture = createClient()
    const apply = vi.fn()
    try {
      const stalePoll = fixture.requests.at(-1)!
      if (capability === 'missing bridge') {
        expect(runInContext(`Reflect.deleteProperty(globalThis, ${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)})`, fixture.context)).toBe(true)
        expect(runInContext(`${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)} in globalThis`, fixture.context)).toBe(false)
        expect(fixture.client[WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD](true)).toBe(false)
      }
      else {
        fixture.bridge.endUpdate = vi.fn()
        fixture.client.receiveBatch(fixture.batch, () => {
          throw Object.assign(new Error('native registration shape changed'), { code: WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE })
        })
      }
      const rebuild = fixture.requests.at(-1)!
      rebuild.success({ statusCode: 202, data: { type: 'rebuilding' } })
      expect(fixture.client.getTransportState()).toMatchObject({ phase: 'stopped', version: 0, lastResponse: { action: 'rebuild', statusCode: 202, type: 'rebuilding' } })
      stalePoll.success({ statusCode: 200, data: { type: 'registered', ready: true } })
      rebuild.success({ statusCode: 200, data: { type: 'idle' } })
      rebuild.fail({ errMsg: 'request:fail late callback' })
      fixture.client.receiveBatch(fixture.batch, apply)
      fixture.client.payloadDelivered('late-entry.js', 'build')
      expect(fixture.client[WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD](true)).toBe(false)
      expect(fixture.requests.map(request => request.data.action)).toEqual(['register', 'poll', 'rebuild'])
      expect(fixture.context.setTimeout).not.toHaveBeenCalled()
      expect(apply).not.toHaveBeenCalled()
      expect(fixture.client.getTransportState()).toMatchObject({ phase: 'stopped', lastResponse: { action: 'rebuild', statusCode: 202, type: 'rebuilding' } })
      expect(fixture.context.console.error).not.toHaveBeenCalled()
    }
    finally { fixture.client.stop() }
  })

  it('keeps a late relaunch completion from replacing the in-flight classic fallback request', async () => {
    const fixture = createClient()
    let complete: (() => void) | undefined
    try {
      fixture.bridge.endUpdate = vi.fn()
      fixture.context.getCurrentPages = () => [{ route: 'pages/index/index', options: { source: 'late-relaunch' } }]
      fixture.context.wx.reLaunch = vi.fn((options: { complete: () => void }) => {
        complete = options.complete
      })
      fixture.client.receiveBatch({ ...fixture.batch, compatible: false }, () => {})
      await vi.waitFor(() => expect(fixture.client.getTransportState()).toMatchObject({ phase: 'relaunching', version: 1 }))
      expect(complete).toBeTypeOf('function')
      expect(runInContext(`Reflect.deleteProperty(globalThis, ${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)})`, fixture.context)).toBe(true)
      expect(runInContext(`${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)} in globalThis`, fixture.context)).toBe(false)
      expect(fixture.client[WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD](true)).toBe(false)
      const rebuild = fixture.requests.at(-1)!
      complete!()
      expect(fixture.requests.map(request => request.data.action)).toEqual(['register', 'poll', 'rebuild'])
      rebuild.fail({ errMsg: 'request:fail fallback unavailable' })
      expect(fixture.client.getTransportState()).toMatchObject({ phase: 'stopped', version: 1, lastRequestError: { action: 'rebuild', errMsg: 'request:fail fallback unavailable' } })
      expect(fixture.context.console.error).toHaveBeenCalledExactlyOnceWith('[weapp-vite] stateful HMR classic fallback request failed', fixture.client.getTransportState().lastRequestError)
      expect(fixture.context.setTimeout).not.toHaveBeenCalled()
    }
    finally { fixture.client.stop() }
  })

  it.each([
    { statusCode: 403, type: 'forbidden' },
    { statusCode: 500, type: 'server-error' },
    { statusCode: 500, type: 'rebuilding' },
    { statusCode: 500, type: 'retired' },
    { statusCode: 422, type: 'error' },
    { statusCode: 200, type: 'idle' },
    { statusCode: 200, type: 'registered' },
    { statusCode: 202, type: undefined },
  ])('preserves a rejected classic fallback response as an error (HTTP $statusCode, type $type)', ({ statusCode, type }) => {
    const fixture = createClient()
    try {
      expect(runInContext(`Reflect.deleteProperty(globalThis, ${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)})`, fixture.context)).toBe(true)
      expect(runInContext(`${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)} in globalThis`, fixture.context)).toBe(false)
      expect(fixture.client[WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD](true)).toBe(false)
      const rebuild = fixture.requests.at(-1)!
      rebuild.success({ statusCode, data: { type } })
      const firstFailure = fixture.client.getTransportState().lastRequestError
      expect(firstFailure).toMatchObject({ action: 'rebuild', statusCode, type, errMsg: expect.any(String) })
      expect(fixture.context.console.error).toHaveBeenCalledExactlyOnceWith('[weapp-vite] stateful HMR classic fallback request failed', firstFailure)
      expect(fixture.client.getTransportState()).toMatchObject({ phase: 'stopped', version: 0, lastResponse: { action: 'rebuild', statusCode, type } })
      rebuild.success({ statusCode: 202, data: { type: 'rebuilding' } })
      rebuild.fail({ errMsg: 'request:fail late callback' })
      expect(fixture.client.getTransportState()).toMatchObject({ phase: 'stopped', lastRequestError: firstFailure, lastResponse: { action: 'rebuild', statusCode, type } })
      expect(fixture.requests.map(request => request.data.action)).toEqual(['register', 'poll', 'rebuild'])
      expect(fixture.context.setTimeout).not.toHaveBeenCalled()
    }
    finally { fixture.client.stop() }
  })
})
