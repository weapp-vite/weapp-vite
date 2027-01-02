import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ViteDevServer } from 'vite'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { runInNewContext } from 'node:vm'
import { WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY, WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE } from '@weapp-core/constants'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HmrRuntimeCapabilityError } from '../hmrRuntimeCapabilities'
import { createStatefulHmrControlSource } from './runtimeSource'
import { renderBatch, StatefulHmrTransport } from './transport'

const transports: StatefulHmrTransport[] = []

afterEach(() => {
  for (const transport of transports.splice(0)) {
    transport.close()
  }
})

function createTransport(options: { renderPatch?: (query: string) => Promise<string | undefined>, publish?: (buildId: string, source: string, modulePath?: string) => Promise<void> } = {}) {
  let handler: ((request: IncomingMessage, response: ServerResponse) => Promise<void>) | undefined
  const fullBuild = vi.fn()
  const error = vi.fn()
  const logger = { error: vi.fn(), warn: vi.fn() }
  let transport: StatefulHmrTransport
  const classic = vi.fn(() => transport.retire())
  const server = {
    config: { server: { port: 0 }, logger },
    middlewares: { use: (_path: string, middleware: typeof handler) => { handler = middleware } },
  } as unknown as ViteDevServer
  const publish = vi.fn(options.publish ?? (async () => {}))
  const renderPatch = options.renderPatch && vi.fn(options.renderPatch)
  transport = new StatefulHmrTransport(server, publish, fullBuild, classic, error, renderPatch)
  transports.push(transport)
  transport.install()
  return {
    transport,
    fullBuild,
    error,
    classic,
    logger,
    publish,
    renderPatch,
    async post(body: Record<string, unknown>) {
      return new Promise<{ status: number, value: unknown }>((resolve, reject) => {
        const request = Readable.from([JSON.stringify({ ...transport.createControl(), sessionId: 'test-session', version: 0, ...body })]) as IncomingMessage
        request.method = 'POST'
        const response = Object.assign(new EventEmitter(), {
          writableEnded: false,
          statusCode: 0,
          setHeader: vi.fn(),
          end(value: string) {
            this.writableEnded = true
            resolve({ status: this.statusCode, value: JSON.parse(value) as unknown })
          },
        })
        // 与 HTTP 一样在响应写出时返回，处理器仍等待独立的客户端执行确认。
        void handler!(request, response as unknown as ServerResponse).catch(reject)
      })
    },
  }
}

describe('stateful hmr transport', () => {
  it('falls back when a replacement client does not confirm an emitted batch', async () => {
    vi.useFakeTimers()
    try {
      const fixture = createTransport()
      await fixture.post({ action: 'register' })
      const execution = fixture.transport.addDelta('update();', ['page'])
      void execution.catch(() => {})

      const published = await fixture.post({ action: 'poll' })
      expect(published).toMatchObject({ value: { type: 'batch-published', targetVersion: 1, modulePath: expect.stringMatching(/^\.\/notification-[a-f0-9]+\.js$/u) } })
      expect(fixture.publish).toHaveBeenCalledWith(fixture.transport.createControl().buildId, expect.stringContaining('update();'), (published.value as { modulePath: string }).modulePath)
      await fixture.post({ action: 'register', sessionId: 'replacement' })
      await vi.advanceTimersByTimeAsync(8_000)

      expect(fixture.classic).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: 'runtime-contract' }))
      await expect(execution).rejects.toThrow('Stateful HMR delivery cancelled')
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('cancels the batch execution watchdog after a replacement client confirms execution', async () => {
    vi.useFakeTimers()
    try {
      const fixture = createTransport()
      await fixture.post({ action: 'register' })
      const execution = fixture.transport.addDelta('update();', ['page'])

      expect(await fixture.post({ action: 'poll' })).toMatchObject({ value: { type: 'batch-published', targetVersion: 1 } })
      await fixture.post({ action: 'register', sessionId: 'replacement' })
      expect(await fixture.post({ action: 'ack', sessionId: 'replacement', version: 1 })).toMatchObject({ status: 200 })
      await vi.advanceTimersByTimeAsync(8_000)

      expect(fixture.classic).not.toHaveBeenCalled()
      await expect(execution).resolves.toBeUndefined()
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('keeps the old publication until a fresh client executes the App and current page', async () => {
    const fixture = createTransport()
    const page = 'pages/index'
    const payloads = ['app.js', `${page}.js`]
    await fixture.post({ action: 'register', page, payloads })
    expect(fixture.transport.hasLoadedPage).toBe(true)
    fixture.transport.retire()
    const suspend = vi.fn(async () => true)
    const ready = vi.fn()
    const waiting = fixture.transport.waitForClassicReload(suspend).then(ready)
    expect(suspend).toHaveBeenCalledOnce()
    expect(await fixture.post({ action: 'register', page, payloads })).toEqual({ status: 410, value: { type: 'retired' } })
    expect(await fixture.post({ action: 'register', sessionId: 'fresh', buildId: 'stale', page, payloads })).toEqual({ status: 410, value: { type: 'retired' } })
    expect(await fixture.post({ action: 'register', sessionId: 'fresh', page, payloads: ['app.js'] })).toEqual({ status: 202, value: { type: 'handoff-pending' } })
    expect(ready).not.toHaveBeenCalled()
    expect(await fixture.post({ action: 'register', sessionId: 'fresh', page, payloads })).toEqual({ status: 410, value: { type: 'retired' } })
    await waiting
    expect(ready).toHaveBeenCalledOnce()
    fixture.transport.close()
  })

  it.each(['none', 'incomplete', 'stale', 'current'] as const)('diagnoses a classic reload timeout without changing confirmation requirements (%s)', async (registration) => {
    vi.useFakeTimers()
    try {
      const fixture = createTransport()
      const page = 'pages/index'
      const payloads = ['app.js', `${page}.js`]
      await fixture.post({ action: 'register', page, payloads })
      fixture.transport.retire()
      const waiting = fixture.transport.waitForClassicReload(async () => true).catch(error => error as Error)
      if (registration !== 'none') {
        await fixture.post({
          action: 'register',
          sessionId: registration === 'current' ? 'test-session' : 'fresh',
          ...(registration === 'stale' ? { buildId: 'stale-build' } : {}),
          page,
          payloads: registration === 'incomplete' ? ['app.js'] : payloads,
        })
      }
      await vi.advanceTimersByTimeAsync(90_000)
      const error = await waiting as Error
      expect(error.message).toContain('IDE 未确认旧 AppService 产物已加载，停止 classic 发布。')
      expect(error.message).toContain('handoff=')
      const summary = JSON.parse(error.message.split('handoff=')[1]!)
      expect(summary).toEqual({
        hasLoadedPage: true,
        registrations: registration === 'none' ? 0 : 1,
        lastRegistration: registration === 'none'
          ? null
          : {
              currentBuild: registration !== 'stale',
              pendingBuild: false,
              currentSession: registration === 'current',
              retiredSession: false,
              hasPage: true,
              appLoaded: true,
              pageLoaded: registration !== 'incomplete',
            },
      })
      expect(error.message).not.toContain('test-session')
      expect(error.message).not.toContain('stale-build')
      expect(error.message).not.toContain(page)
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('preserves Classic handoff when the IDE loads the pending control before commit', async () => {
    const { transport, post } = createTransport()
    const page = 'pages/index'
    const payloads = ['app.js', `${page}.js`]
    await post({ action: 'register', page, payloads })
    const buildId = transport.createBuildId()
    transport.setPendingBuild(buildId)
    transport.retire()
    transport.setPendingBuild(undefined)
    transport.commitFullBuild(buildId)
    const report = { action: 'register', sessionId: 'fresh', buildId, page }
    expect(await post({ ...report, payloads: ['app.js'] })).toEqual({ status: 202, value: { type: 'handoff-pending' } })
    expect(await post({ ...report, payloads })).toEqual({ status: 410, value: { type: 'retired' } })
    await transport.waitForClassicReload(async () => true)
  })

  it('retains an early classic reload confirmation until the waiter is installed', async () => {
    const fixture = createTransport()
    const page = 'pages/index'
    const payloads = ['app.js', `${page}.js`]
    await fixture.post({ action: 'register', page, payloads })
    fixture.transport.retire()

    expect(await fixture.post({ action: 'register', sessionId: 'fresh', page, payloads: ['app.js'] })).toEqual({ status: 202, value: { type: 'handoff-pending' } })
    expect(await fixture.post({ action: 'register', sessionId: 'fresh', page, payloads })).toEqual({ status: 410, value: { type: 'retired' } })

    const suspend = vi.fn(async () => true)
    await fixture.transport.waitForClassicReload(suspend)
    expect(suspend).toHaveBeenCalledOnce()
    fixture.transport.close()
  })

  it('keeps a fresh client pending while its first registration has no loaded page', async () => {
    const fixture = createTransport()
    const page = 'pages/index'
    const payloads = ['app.js', `${page}.js`]
    await fixture.post({ action: 'register', page, payloads })
    fixture.transport.retire()

    const suspend = vi.fn(async () => true)
    const waiting = fixture.transport.waitForClassicReload(suspend)
    expect(await fixture.post({ action: 'register', sessionId: 'fresh', payloads: [] })).toEqual({
      status: 202,
      value: { type: 'handoff-pending' },
    })
    expect(await fixture.post({ action: 'register', sessionId: 'fresh', page, payloads: ['app.js'] })).toEqual({
      status: 202,
      value: { type: 'handoff-pending' },
    })
    expect(await fixture.post({ action: 'register', sessionId: 'fresh', page, payloads })).toEqual({
      status: 410,
      value: { type: 'retired' },
    })

    await waiting
    fixture.transport.close()
  })

  it('retires immediately when the old client never loaded a page', async () => {
    const fixture = createTransport()
    const registration = fixture.post({ action: 'register', payloads: [] })
    await vi.waitFor(() => expect(fixture.transport.hasCurrentClient).toBe(true))
    expect(fixture.transport.hasLoadedPage).toBe(false)
    fixture.transport.retire()
    await registration

    expect(await fixture.post({ action: 'register', sessionId: 'fresh', page: 'pages/index', payloads: ['app.js'] })).toEqual({
      status: 410,
      value: { type: 'retired' },
    })

    fixture.transport.close()
  })

  it.each([false, true])('stops a delayed pull without displacing the replacement (full build: %s)', async (full) => {
    const fixture = createTransport({ renderPatch: async () => 'patch();' })
    const control = fixture.transport.createControl()
    const requests: Array<{ data: Record<string, unknown>, success: (result: { statusCode: number, data: unknown }) => void }> = []
    const schedule = vi.fn()
    const context = { wx: { request: (options: typeof requests[number]) => requests.push(options) }, setTimeout: schedule, clearTimeout: vi.fn() }
    runInNewContext(createStatefulHmrControlSource(control), context)
    const client = Reflect.get(context, WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY)
    const deliver = async (request: typeof requests[number]) => {
      const { status, value } = await fixture.post(request.data)
      request.success({ statusCode: status, data: value })
      return status
    }
    await deliver(requests[0]!)
    client.payloadDelivered('app.js', control.buildId)
    const pending = client.pullPatch('s=1&n=late')
    const late = requests.at(-1)!
    if (full) {
      fixture.transport.commitFullBuild(fixture.transport.createBuildId())
    }
    const sessionId = 'replacement'
    await fixture.post({ action: 'register', sessionId, payloads: ['app.js'] })
    schedule.mockClear()
    expect(await deliver(late)).toBe(410)
    await expect(pending).rejects.toThrow()
    expect(client.getTransportState().phase).toBe('stopped')
    expect(schedule).not.toHaveBeenCalled()
    expect(fixture.renderPatch).not.toHaveBeenCalled()
    const execution = fixture.transport.addDelta('notify();', ['page'])
    expect(await fixture.post({ action: 'poll', sessionId })).toMatchObject({ value: { type: 'batch-published' } })
    expect(await fixture.post({ action: 'ack', sessionId, version: 1 })).toMatchObject({ status: 200 })
    await execution
  })

  it('waits for the pending build without admitting a stale app execution', async () => {
    const { transport, post } = createTransport()
    const buildId = transport.createBuildId()
    transport.setPendingBuild(buildId)
    expect(await post({ action: 'register', buildId })).toEqual({ status: 202, value: { type: 'rebuilding' } })
    transport.setPendingBuild(undefined)
    transport.commitFullBuild(buildId)
    expect(await post({ action: 'register', buildId, initialReady: false })).toMatchObject({ value: { type: 'registered', ready: false } })
    expect(await post({ action: 'register', buildId, payloads: ['app.js'], initialReady: false })).toMatchObject({ value: { ready: true } })
  })

  it.each([true, false])('serializes pulled payloads until execution and releases in either order (releaseFirst=%s)', async (releaseFirst) => {
    const fixture = createTransport({ renderPatch: async query => `install(${JSON.stringify(query)});` })
    await fixture.post({ action: 'register' })
    const firstQuery = 's=7&g=2&u=AA&l=AB&e=AC&f=AD&n=nonce%2B1'
    const secondQuery = 's=7&g=2&u=BA&n=nonce-2'
    const firstPublished = await fixture.post({ action: 'pull', query: firstQuery })
    expect(firstPublished).toMatchObject({ status: 200, value: { type: 'payload-published', modulePath: expect.stringMatching(/^\.\/payload-[a-f0-9]+\.js$/u) } })
    expect(fixture.renderPatch).toHaveBeenCalledExactlyOnceWith(firstQuery)
    expect(fixture.publish).toHaveBeenCalledExactlyOnceWith(fixture.transport.createControl().buildId, expect.stringContaining(JSON.stringify(firstQuery)), (firstPublished.value as { modulePath: string }).modulePath)
    const second = fixture.post({ action: 'pull', query: secondQuery })
    if (releaseFirst) {
      await fixture.post({ action: 'release', query: firstQuery })
    }
    else { await fixture.post({ action: 'payload-executed', query: firstQuery, sessionId: 'stale-session' }) }
    expect(fixture.renderPatch).toHaveBeenCalledOnce()
    expect(fixture.publish).toHaveBeenCalledOnce()
    await fixture.post({ action: 'payload-executed', query: firstQuery })
    expect(await second).toMatchObject({ status: 200, value: { type: 'payload-published', modulePath: expect.stringMatching(/^\.\/payload-[a-f0-9]+\.js$/u) } })
    if (!releaseFirst) {
      await fixture.post({ action: 'release', query: firstQuery })
    }
    await fixture.post({ action: 'payload-executed', query: secondQuery })
    await fixture.post({ action: 'release', query: secondQuery })
    // 相同查询只有在执行与释放均确认后才能重新占用。
    expect(await fixture.post({ action: 'pull', query: firstQuery })).toMatchObject({ status: 200, value: { type: 'payload-published', modulePath: expect.stringMatching(/^\.\/payload-[a-f0-9]+\.js$/u) } })
    await fixture.post({ action: 'payload-executed', query: firstQuery })
    await fixture.post({ action: 'release', query: firstQuery })
    expect(fixture.renderPatch).toHaveBeenCalledTimes(3)
    expect(fixture.error).not.toHaveBeenCalled()
  })

  it.each([
    { token: 'invalid-token', status: 403 },
    { buildId: 'stale-build', status: 410 },
    { sessionId: 'stale-session', status: 409 },
    { version: 1, status: 409 },
    { query: '', status: 409 },
  ])('rejects an unauthorized or stale pull %j', async ({ status, ...body }) => {
    const fixture = createTransport({ renderPatch: async () => 'patch();' })
    await fixture.post({ action: 'register' })
    expect((await fixture.post({ action: 'pull', query: 's=1&n=1', ...body })).status).toBe(status)
    expect(fixture.renderPatch).not.toHaveBeenCalled()
    expect(fixture.publish).not.toHaveBeenCalled()
  })

  it.each(['render', 'publish', 'reload'] as const)('preserves %s failures without blocking a later pull', async (stage) => {
    let fail = true
    const original = new Error(`${stage} failed`)
    const fixture = createTransport({
      renderPatch: async () => {
        if (fail && stage === 'render') {
          throw original
        }
        return fail && stage === 'reload' ? undefined : 'patch();'
      },
      publish: async () => {
        if (fail && stage === 'publish') {
          throw original
        }
      },
    })
    await fixture.post({ action: 'register' })
    const query = 's=1&g=2&n=failed'
    expect(await fixture.post({ action: 'pull', query })).toEqual(stage === 'reload'
      ? { status: 409, value: { type: 'rebuilding' } }
      : { status: 500, value: { type: 'pull-failed' } })
    if (stage === 'reload') {
      expect(fixture.fullBuild).toHaveBeenCalledOnce()
    }
    else { expect(fixture.error).toHaveBeenCalledExactlyOnceWith(original) }
    fail = false
    expect(await fixture.post({ action: 'pull', query })).toMatchObject({ status: 200, value: { type: 'payload-published', modulePath: expect.stringMatching(/^\.\/payload-[a-f0-9]+\.js$/u) } })
    await fixture.post({ action: 'payload-executed', query })
    await fixture.post({ action: 'release', query })
  })

  it('retires a capability-incompatible pull without reporting a business failure', async () => {
    const failure = new HmrRuntimeCapabilityError({ code: 'patch-shape', message: 'unsupported external import' })
    const fixture = createTransport({ renderPatch: () => Promise.reject(failure) })
    await fixture.post({ action: 'register' })
    expect(await fixture.post({ action: 'pull', query: 's=1&n=unsupported' })).toEqual({ status: 410, value: { type: 'retired' } })
    expect(fixture.classic).toHaveBeenCalledExactlyOnceWith(failure.fallback, failure)
    expect(fixture.publish).not.toHaveBeenCalled()
    expect(fixture.fullBuild).not.toHaveBeenCalled()
    expect(fixture.error).not.toHaveBeenCalled()
  })

  it.each(['payload-executed', 'payload-failed'])('holds the shared update file until %s, without waiting for a timeout', async (outcome) => {
    const fixture = createTransport({ renderPatch: async () => 'factory();' })
    await fixture.post({ action: 'register' })
    const query = 's=1&n=dynamic'
    await fixture.post({ action: 'pull', query })
    const executed = fixture.transport.addDelta('notify();', ['page'])
    const publication = fixture.post({ action: 'poll' })
    await fixture.post({ action: 'release', query })
    expect(fixture.publish).toHaveBeenCalledOnce()
    expect((await fixture.post({ action: outcome, query })).status).toBe(200)
    expect(await publication).toMatchObject({ status: 200, value: { type: 'batch-published', targetVersion: 1 } })
    expect(fixture.publish).toHaveBeenCalledTimes(2)
    expect(fixture.publish.mock.calls[1]![1]).toContain('notify();')
    await fixture.post({ action: 'ack', version: 1 })
    await executed
    expect(fixture.error).not.toHaveBeenCalled()
  })

  it.each(['replace', 'close', 'retire', 'full-build'] as const)('cancels an executing pull and queued pulls on %s', async (action) => {
    const fixture = createTransport({ renderPatch: async () => 'patch();' })
    await fixture.post({ action: 'register' })
    const query = 's=1&g=2&n=executing'
    await fixture.post({ action: 'pull', query })
    const queued = fixture.post({ action: 'pull', query: 's=1&g=2&n=queued' })
    await fixture.post({ action: 'release', query: 'queue-barrier' })
    if (action === 'replace') {
      await fixture.post({ action: 'register', sessionId: 'replacement' })
    }
    else if (action === 'full-build') {
      fixture.transport.commitFullBuild(fixture.transport.createBuildId())
    }
    else { fixture.transport[action]() }
    expect(await queued).toEqual({ status: 410, value: { type: 'retired' } })
    expect(fixture.renderPatch).toHaveBeenCalledOnce()
    expect(fixture.publish).toHaveBeenCalledOnce()
    expect(fixture.error).not.toHaveBeenCalled()
    if (action === 'replace' || action === 'full-build') {
      const sessionId = action === 'replace' ? 'replacement' : 'new-build'
      if (action === 'full-build') {
        await fixture.post({ action: 'register', sessionId })
      }
      expect(await fixture.post({ action: 'pull', sessionId, query })).toMatchObject({ status: 200, value: { type: 'payload-published', modulePath: expect.stringMatching(/^\.\/payload-[a-f0-9]+\.js$/u) } })
      await fixture.post({ action: 'payload-executed', sessionId, query })
      await fixture.post({ action: 'release', sessionId, query })
    }
  })

  it('never publishes a payload that finishes rendering after client replacement', async () => {
    const rendering = Promise.withResolvers<string>()
    const fixture = createTransport({ renderPatch: () => rendering.promise })
    await fixture.post({ action: 'register' })
    const pending = fixture.post({ action: 'pull', query: 's=1&n=old' })
    await vi.waitFor(() => expect(fixture.renderPatch).toHaveBeenCalledOnce())
    await fixture.post({ action: 'register', sessionId: 'replacement' })
    rendering.resolve('obsolete();')
    expect(await pending).toEqual({ status: 410, value: { type: 'retired' } })
    expect(fixture.publish).not.toHaveBeenCalled()
    expect(fixture.error).not.toHaveBeenCalled()
  })

  it('renders executable deltas only into the literal update module', () => {
    const source = renderBatch({
      buildId: 'build-a',
      deltas: [
        { changedIds: ['src/a.ts'], code: 'patchOne();' },
        { changedIds: ['src/b.ts', 'src/a.ts'], code: 'patchTwo();' },
      ],
      fromVersion: 2,
      targetVersion: 4,
    }, 'nonce-a', 'client-a')

    expect(source).toContain('// nonce-a')
    expect(source).toContain('"sessionId":"client-a"')
    expect(source).toContain('"fromVersion":2')
    expect(source).toContain('"targetVersion":4')
    expect(source).toContain('"changedIds":["src/a.ts","src/b.ts"]')
    expect(source).toContain('patchOne();')
    expect(source).toContain('patchTwo();')
    expect(source).not.toContain('applyChangedModules(["src/a.ts","src/b.ts"])')
    expect(source).not.toMatch(/\beval\s*\(|new\s+Function|\bFunction\s*\(/)
  })

  it.each([
    { reason: 'bridge-not-ready', code: undefined, capability: 'runtime-contract' },
    { reason: 'runtime-contract', code: undefined, capability: 'runtime-contract' },
    { reason: 'patch-failed', code: WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE, capability: 'native-registration' },
  ].flatMap(scenario => [false, true].map(suspended => ({ ...scenario, suspended }))))('retires the old transport after an explicit $capability failure (suspended=$suspended)', async ({ reason, code, capability, suspended }) => {
    const fixture = createTransport()
    if (suspended) {
      fixture.transport.cancelPendingDeliveries()
    }
    expect(await fixture.post({ action: 'rebuild', failure: { reason, code, message: 'unsupported capability' } })).toEqual({ status: 410, value: { type: 'retired' } })
    expect(fixture.classic).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: capability }))
    expect(fixture.fullBuild).not.toHaveBeenCalled()
    expect(fixture.error).not.toHaveBeenCalled()
    expect(fixture.logger.warn).toHaveBeenCalledExactlyOnceWith(`[weapp-vite] stateful HMR capability fallback ${reason}: unsupported capability\n`)
    expect(fixture.logger.error).not.toHaveBeenCalled()
    expect(await fixture.post({ action: 'register' })).toEqual({ status: 410, value: { type: 'retired' } })
    expect(fixture.logger.warn).toHaveBeenCalledOnce()
    fixture.transport.close()
    fixture.transport.close()
  })

  it.each([
    { code: 'USER_ERROR', message: 'business callback failed' },
    { code: undefined, message: 'Native registration failed; classic rebuild is required.' },
  ])('reports ordinary patch exceptions without disguising them as fallback or rebuilding ($code)', async ({ code, message }) => {
    const fixture = createTransport()
    const pending = fixture.transport.addDelta('patch();', ['src/page.ts'])
    const rejected = expect(pending).rejects.toThrow(message)
    expect(await fixture.post({ action: 'rebuild', failure: { reason: 'patch-failed', code, message } })).toEqual({ status: 422, value: { type: 'error' } })
    await rejected
    expect(fixture.error).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message }))
    expect(fixture.logger.error).toHaveBeenCalledExactlyOnceWith(`[weapp-vite] stateful HMR client patch-failed: ${message}\n`)
    expect(fixture.logger.warn).not.toHaveBeenCalled()
    expect(fixture.classic).not.toHaveBeenCalled()
    expect(fixture.fullBuild).not.toHaveBeenCalled()
    fixture.transport.close()
  })

  it('preserves ordinary client version resynchronization without changing runtime mode', async () => {
    const fixture = createTransport()
    expect(await fixture.post({ action: 'rebuild' })).toEqual({ status: 202, value: { type: 'rebuilding' } })
    expect(fixture.fullBuild).toHaveBeenCalledOnce()
    fixture.transport.cancelPendingDeliveries()
    expect(await fixture.post({ action: 'rebuild' })).toEqual({ status: 202, value: { type: 'rebuilding' } })
    expect(fixture.fullBuild).toHaveBeenCalledOnce()
    expect(fixture.classic).not.toHaveBeenCalled()
    fixture.transport.close()
  })

  it('keeps a client business error visible during full synchronization', async () => {
    const fixture = createTransport()
    fixture.transport.cancelPendingDeliveries()
    const message = 'business callback failed during synchronization'
    expect(await fixture.post({ action: 'rebuild', failure: { reason: 'patch-failed', message } })).toEqual({ status: 422, value: { type: 'error' } })
    expect(fixture.error).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message }))
    expect(fixture.classic).not.toHaveBeenCalled()
    expect(fixture.fullBuild).not.toHaveBeenCalled()
    fixture.transport.close()
  })
})
