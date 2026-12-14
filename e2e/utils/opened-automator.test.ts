import { EventEmitter } from 'node:events'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDevProcessEnv } from './dev-process-env'
import { appendIdeReportEvent } from './ideWarningReport'
import { waitForOpenedAutomator } from './opened-automator'

const connectOpenedAutomatorMock = vi.hoisted(() => vi.fn())
const resolveProjectAutomatorPortMock = vi.hoisted(() => vi.fn(() => 11074))
const resolveTarget = vi.hoisted(() => vi.fn())
const assertHost = vi.hoisted(() => vi.fn())
const target = { cliPath: 'selected-cli', installationId: 'selected', appPath: 'selected-app', profileDir: 'selected-profile', version: '2.03.1234567', channel: 'stable' as const }

vi.mock('weapp-ide-cli', async importOriginal => ({
  ...await importOriginal<typeof import('weapp-ide-cli')>(),
  connectOpenedAutomator: connectOpenedAutomatorMock,
  resolveProjectAutomatorPort: resolveProjectAutomatorPortMock,
  resolveWechatDevtoolsTarget: resolveTarget,
  assertWechatDevtoolsHost: assertHost,
}))

vi.mock('./ideWarningReport', () => ({ appendIdeReportEvent: vi.fn(), resolveReportProjectPath: () => 'apps/demo' }))

function createSession() {
  return Object.assign(new EventEmitter(), {
    currentPage: vi.fn(async (): Promise<{ path: string } | undefined> => ({ path: 'pages/index/index' })),
    close: vi.fn(async () => {}),
    disconnect: vi.fn(),
    enableLog: vi.fn(async () => {}),
    toolInfo: vi.fn(async () => ({ version: target.version, SDKVersion: '3.17.6' })),
  })
}

/** 纯模拟连接由虚拟时钟推进，避免宿主定时器粒度影响短截止时间的语义断言。 */
async function advanceOpenedAutomatorTimers<T>(pending: Promise<T>) {
  const [result] = await Promise.all([pending, vi.runAllTimersAsync()])
  return result
}

describe('opened automator', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    connectOpenedAutomatorMock.mockReset()
    resolveProjectAutomatorPortMock.mockReset()
    resolveProjectAutomatorPortMock.mockReturnValue(11074)
    vi.mocked(appendIdeReportEvent).mockClear()
    resolveTarget.mockReset().mockResolvedValue(target)
    assertHost.mockReset().mockResolvedValue(undefined)
    vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('uses the same explicit installation for the dev child and parent connector', async () => {
    vi.stubEnv('WEAPP_VITE_E2E_DEVTOOLS_CLI_PATH', 'selected-cli')
    vi.stubEnv('WEAPP_VITE_E2E_DEVTOOLS_CHANNEL', 'stable')
    vi.stubEnv('WEAPP_VITE_E2E_DEVTOOLS_VERSION', '2.03.1234567')
    vi.stubEnv('WEAPP_VITE_E2E_ACCEPTED_DEVTOOLS_CHANNEL', '')
    vi.stubEnv('WEAPP_VITE_E2E_ACCEPTED_DEVTOOLS_VERSION', '')
    vi.stubEnv('WEAPP_IDE_CLI_PATH', 'inherited-other-cli')
    vi.stubEnv('WEAPP_IDE_DEVTOOLS_CHANNEL', 'rc')
    vi.stubEnv('WEAPP_IDE_DEVTOOLS_VERSION', '1.99.1000000')

    const childEnv = createDevProcessEnv({ usePolling: false })
    expect(childEnv).toMatchObject({
      WEAPP_IDE_CLI_PATH: 'selected-cli',
      WEAPP_IDE_DEVTOOLS_CHANNEL: 'stable',
      WEAPP_IDE_DEVTOOLS_VERSION: '2.03.1234567',
    })
    expect(process.env.WEAPP_IDE_CLI_PATH).toBe('inherited-other-cli')

    const miniProgram = createSession()
    connectOpenedAutomatorMock.mockResolvedValueOnce(miniProgram)
    await waitForOpenedAutomator('fixture/project', { skipAppReady: true, timeoutMs: 50 })

    expect(connectOpenedAutomatorMock).toHaveBeenCalledOnce()
    expect(connectOpenedAutomatorMock).toHaveBeenCalledWith(expect.objectContaining({
      cliPath: 'selected-cli',
      devtoolsChannel: 'stable',
      devtoolsVersion: '2.03.1234567',
      projectPath: 'fixture/project',
    }))
    expect(connectOpenedAutomatorMock.mock.calls[0]![0]).not.toHaveProperty('port')
    expect(miniProgram.currentPage).not.toHaveBeenCalled()
    expect(resolveTarget).toHaveBeenCalledWith(expect.objectContaining({ cliPath: 'selected-cli', devtoolsChannel: 'stable', devtoolsVersion: target.version }))
    expect(assertHost).toHaveBeenCalledWith(target)
    expect(miniProgram.toolInfo).toHaveBeenCalledOnce()
    expect(process.stdout.write).toHaveBeenCalledWith(`[info] [devtools:runtime] ${JSON.stringify({ version: target.version, baseLibraryVersion: '3.17.6', installationId: target.installationId })}\n`)
    expect(process.env.WEAPP_IDE_CLI_PATH).toBe('inherited-other-cli')
  })

  it.each(['version', 'protocol', 'host'])('rejects %s verification and releases only the borrowed connection', async (failure) => {
    const miniProgram = createSession()
    const { close, disconnect } = miniProgram
    if (failure === 'version') {
      miniProgram.toolInfo.mockResolvedValue({ version: 'other-version', SDKVersion: '3.17.6' })
    }
    if (failure === 'protocol') {
      miniProgram.toolInfo.mockRejectedValue(new Error('Tool unavailable'))
    }
    if (failure === 'host') {
      assertHost.mockRejectedValue(new Error('Host mismatch'))
    }
    connectOpenedAutomatorMock.mockResolvedValueOnce(miniProgram)
    await expect(advanceOpenedAutomatorTimers(waitForOpenedAutomator('fixture/project', { skipAppReady: true, timeoutMs: 50 })))
      .rejects
      .toThrow('runtime verification failed')
    expect(disconnect).toHaveBeenCalledOnce()
    expect(close).not.toHaveBeenCalled()
    expect(connectOpenedAutomatorMock).toHaveBeenCalledOnce()
    expect(process.stdout.write).not.toHaveBeenCalledWith(expect.stringContaining('[devtools:runtime]'))
  })

  it('waits for a readable current page before returning an opened session', async () => {
    const miniProgram = createSession()
    connectOpenedAutomatorMock.mockResolvedValueOnce(miniProgram)

    const session = await advanceOpenedAutomatorTimers(waitForOpenedAutomator('/workspace/project', {
      appReadyTimeoutMs: 17,
      connectTimeoutMs: 5,
      intervalMs: 1,
      timeoutMs: 50,
    }))

    expect(session.miniProgram).toBe(miniProgram)
    expect(session.metadata).toMatchObject({
      projectPath: '/workspace/project',
      wsEndpoint: 'ws://127.0.0.1:11074',
    })
    expect(miniProgram.currentPage).toHaveBeenCalledWith({
      retries: 1,
      timeout: expect.any(Number),
    })
    const [readinessOptions] = vi.mocked(miniProgram.currentPage).mock.calls[0] as unknown as [{ timeout: number }]
    expect(readinessOptions.timeout).toBeGreaterThan(0)
    expect(readinessOptions.timeout).toBeLessThanOrEqual(17)
    expect(miniProgram.enableLog).toHaveBeenCalledWith(17, { structured: true })
  })

  it('returns the connected session endpoint when the default project port was unavailable', async () => {
    const miniProgram = Object.assign(createSession(), {
      __WEAPP_VITE_SESSION_METADATA: {
        port: 21_654,
        projectPath: '/workspace/project',
        wsEndpoint: 'ws://127.0.0.1:21654',
      },
    })
    connectOpenedAutomatorMock.mockResolvedValueOnce(miniProgram)

    const session = await advanceOpenedAutomatorTimers(waitForOpenedAutomator('/workspace/project', {
      skipAppReady: true,
      timeoutMs: 50,
    }))

    expect(session.metadata.wsEndpoint).toBe('ws://127.0.0.1:21654')
  })

  it('observes the expected route without navigating during startup', async () => {
    const miniProgram = Object.assign(createSession(), {
      reLaunch: vi.fn(),
    })
    miniProgram.currentPage
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ path: 'pages/previous/index' })
      .mockResolvedValueOnce({ path: '/pages/index/index?source=launch' })
    connectOpenedAutomatorMock.mockResolvedValueOnce(miniProgram)

    await advanceOpenedAutomatorTimers(waitForOpenedAutomator('/workspace/project', {
      appReadyTimeoutMs: 17,
      connectTimeoutMs: 5,
      intervalMs: 1,
      readyRoute: '/pages/index/index',
      timeoutMs: 50,
    }))

    expect(miniProgram.reLaunch).not.toHaveBeenCalled()
    expect(miniProgram.currentPage).toHaveBeenCalledTimes(3)
    expect(connectOpenedAutomatorMock).toHaveBeenCalledTimes(1)
  })

  it.each([undefined, { path: '' }, { path: 'pages/previous/index' }])('rejects an unready page without navigation: %j', async (page) => {
    const miniProgram = Object.assign(createSession(), {
      currentPage: vi.fn(async () => page),
      reLaunch: vi.fn(),
    })
    const disconnect = miniProgram.disconnect
    connectOpenedAutomatorMock.mockResolvedValue(miniProgram)
    await expect(advanceOpenedAutomatorTimers(waitForOpenedAutomator('/workspace/project', {
      readyRoute: '/pages/index/index',
      appReadyTimeoutMs: 5,
      timeoutMs: 5,
      intervalMs: 1,
    }))).rejects.toThrow('Opened automator page is not ready: expected pages/index/index')
    expect(miniProgram.reLaunch).not.toHaveBeenCalled()
    expect(disconnect).toHaveBeenCalled()
  })

  it('retries when an opened session closes before the page is readable', async () => {
    const staleMiniProgram = Object.assign(createSession(), {
      currentPage: vi.fn(async () => {
        throw new Error('Connection closed, check if wechat web devTools is still running')
      }),
    })
    const staleDisconnect = staleMiniProgram.disconnect
    const readyMiniProgram = createSession()
    connectOpenedAutomatorMock
      .mockResolvedValueOnce(staleMiniProgram)
      .mockResolvedValueOnce(readyMiniProgram)

    const session = await advanceOpenedAutomatorTimers(waitForOpenedAutomator('/workspace/project', {
      appReadyTimeoutMs: 7,
      connectTimeoutMs: 5,
      intervalMs: 1,
      timeoutMs: 50,
    }))

    expect(session.miniProgram).toBe(readyMiniProgram)
    expect(staleDisconnect).toHaveBeenCalledTimes(1)
    expect(staleMiniProgram.listenerCount('console')).toBe(0)
    expect(staleMiniProgram.listenerCount('exception')).toBe(0)
    expect(connectOpenedAutomatorMock).toHaveBeenCalledTimes(2)
  })

  it('waits for stale socket closure before connecting again', async () => {
    const barrier = Promise.withResolvers<void>()
    const staleMiniProgram = Object.assign(createSession(), {
      currentPage: vi.fn(async () => { throw new Error('stale page protocol') }),
      disconnect: vi.fn(() => barrier.promise),
    })
    connectOpenedAutomatorMock.mockResolvedValueOnce(staleMiniProgram).mockResolvedValueOnce(createSession())
    const pending = waitForOpenedAutomator('/workspace/project', { timeoutMs: 50, intervalMs: 1 })
    await vi.advanceTimersByTimeAsync(1)
    expect(connectOpenedAutomatorMock).toHaveBeenCalledOnce()
    barrier.resolve()
    await advanceOpenedAutomatorTimers(pending)
    expect(connectOpenedAutomatorMock).toHaveBeenCalledTimes(2)
  })

  it('preserves readiness and cleanup failures instead of reconnecting an unconfirmed socket', async () => {
    const readinessFailure = new Error('stale page protocol')
    const disconnectFailure = new Error('socket close unconfirmed')
    const miniProgram = Object.assign(createSession(), {
      currentPage: vi.fn(async () => { throw readinessFailure }),
      disconnect: vi.fn(async () => { throw disconnectFailure }),
    })
    connectOpenedAutomatorMock.mockResolvedValue(miniProgram)
    await expect(advanceOpenedAutomatorTimers(waitForOpenedAutomator('/workspace/project', { timeoutMs: 50, intervalMs: 1 })))
      .rejects
      .toMatchObject({ errors: [readinessFailure, disconnectFailure] })
    expect(connectOpenedAutomatorMock).toHaveBeenCalledOnce()
  })

  it('journals errors emitted during subscription and readiness before returning the session', async () => {
    const miniProgram = createSession()
    miniProgram.enableLog.mockImplementation(async () => {
      miniProgram.emit('console', { type: 'error', args: [{}] })
    })
    miniProgram.currentPage.mockImplementation(async () => {
      miniProgram.emit('exception', { exceptionDetails: { text: 'startup exception' } })
      return { path: 'pages/index/index' }
    })
    connectOpenedAutomatorMock.mockResolvedValue(miniProgram)
    await advanceOpenedAutomatorTimers(waitForOpenedAutomator('/workspace/project', { timeoutMs: 50 }))
    expect(appendIdeReportEvent).toHaveBeenCalledWith(expect.objectContaining({
      channel: 'runtime',
      level: 'error',
      text: '{"type":"error","args":[{}]}',
    }))
    expect(appendIdeReportEvent).toHaveBeenCalledWith(expect.objectContaining({
      channel: 'exception',
      level: 'exception',
      text: 'startup exception',
    }))
    await miniProgram.close()
    expect(miniProgram.listenerCount('console')).toBe(0)
    expect(miniProgram.listenerCount('exception')).toBe(0)
  })

  it('rejects an unavailable log subscription even when app readiness is skipped', async () => {
    const miniProgram = createSession()
    const disconnect = miniProgram.disconnect
    miniProgram.enableLog.mockRejectedValue(new Error('App.enableLog unavailable'))
    connectOpenedAutomatorMock.mockResolvedValue(miniProgram)
    await expect(advanceOpenedAutomatorTimers(waitForOpenedAutomator('/workspace/project', {
      skipAppReady: true,
      timeoutMs: 5,
      intervalMs: 10,
    }))).rejects.toThrow('runtime log subscription failed: App.enableLog unavailable')
    expect(miniProgram.currentPage).not.toHaveBeenCalled()
    expect(disconnect).toHaveBeenCalledTimes(1)
    expect(miniProgram.listenerCount('console')).toBe(0)
    expect(miniProgram.listenerCount('exception')).toBe(0)
  })
})
