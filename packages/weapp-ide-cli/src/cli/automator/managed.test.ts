import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { launchManagedAutomator } from './managed'

const mocks = vi.hoisted(() => ({
  assertPort: vi.fn(async () => {}),
  begin: vi.fn(),
  command: vi.fn(),
  lease: vi.fn(),
  persist: vi.fn(async (_session: unknown) => {}),
  plan: vi.fn(),
  populate: vi.fn(async () => {}),
  release: vi.fn(async () => {}),
  start: vi.fn(),
}))

vi.mock('@weapp-vite/miniprogram-automator', () => ({ acquireAutomatorPortLease: mocks.lease }))
vi.mock('../../devtoolsProjectOwnership', () => ({ beginManagedWechatProject: mocks.begin }))
vi.mock('../../devtoolsTarget', () => ({ assertWechatDevtoolsPort: mocks.assertPort }))
vi.mock('../agentStart', () => ({ startWechatIdeAgent: mocks.start }))
vi.mock('../automatorProject', () => ({ readAutomatorProjectPlan: mocks.plan, populateAutomatorProjectSnapshot: mocks.populate }))
vi.mock('./sessionStore', () => ({ persistAutomatorSession: mocks.persist }))

const target = {
  appPath: 'selected-app',
  channel: 'stable' as const,
  cliPath: 'selected-cli',
  installationId: 'selected-installation',
  profileDir: 'selected-profile',
  version: 'selected-version',
}
const options = {
  projectPath: '/repo/project',
  sourceProjectPath: '/repo/source-project',
  port: 58_802,
  preferredPort: 58_802,
  trustProject: true,
}

function createScope(): any {
  return {
    own: vi.fn(() => vi.fn()),
    remainingMs: vi.fn(() => 10_000),
    signal: new AbortController().signal,
    step: vi.fn(async <T>(run: () => Promise<T>) => await run()),
    throwIfAborted: vi.fn(),
  }
}

function createOwner() {
  return {
    close: vi.fn(async () => {}),
    confirm: vi.fn(async () => {}),
    fail: vi.fn(async () => {}),
    id: 'project-owner',
    journalPath: '/repo/journal',
    projectPath: options.projectPath,
    prepareSnapshot: vi.fn(async (_populate: (projectPath: string) => Promise<void>) => {}),
    markLaunchDispatched: vi.fn(async () => {}),
  }
}

function createProgram() {
  return {
    disconnect: vi.fn(),
    waitForAppReady: vi.fn(async () => {}),
  } as unknown as MiniProgram
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.lease.mockResolvedValue({ port: options.port, release: mocks.release })
  mocks.begin.mockResolvedValue(createOwner())
  mocks.start.mockImplementation(async ({ onBeforeDispatch, onStarted }: { onBeforeDispatch?: () => void | Promise<void>, onStarted: (result: unknown) => Promise<void> }) => {
    await onBeforeDispatch?.()
    await mocks.command()
    await onStarted({ autoPort: options.port, openedProjectWindow: true, version: target.version })
  })
  mocks.assertPort.mockResolvedValue(undefined)
  mocks.persist.mockResolvedValue(undefined)
})

describe('managed automator port ownership', () => {
  it('leases the selected port before starting the IDE and releases it on session close', async () => {
    const scope = createScope()
    const program = createProgram()
    const launcher = { connect: vi.fn(async () => program) } as any

    const connected = await launchManagedAutomator({ ...options, launcher, scope, target })

    expect(mocks.lease).toHaveBeenCalledExactlyOnceWith(options.port)
    expect(mocks.lease).toHaveBeenCalledBefore(mocks.begin)
    expect(mocks.begin).toHaveBeenCalledBefore(mocks.start)
    expect(mocks.start).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      target,
      projectPath: options.projectPath,
      port: options.port,
      trustProject: true,
      signal: scope.signal,
      timeout: 10_000,
    }))
    expect(mocks.start.mock.calls[0]![0]).not.toHaveProperty('onBeforeDispatch')
    expect(mocks.release).not.toHaveBeenCalled()
    await connected.disconnect()
    expect(mocks.release).toHaveBeenCalledOnce()
  })

  it('falls back to an automatically leased port when the default project port is occupied', async () => {
    const fallbackPort = options.port + 1
    const scope = createScope()
    const program = createProgram()
    const launcher = { connect: vi.fn(async () => program) } as any
    mocks.lease
      .mockRejectedValueOnce(new Error(`Port ${options.preferredPort} is in use, please specify another port`))
      .mockResolvedValueOnce({ port: fallbackPort, release: mocks.release })
    mocks.start.mockImplementation(async ({ onBeforeDispatch, onStarted, port }: { onBeforeDispatch?: () => void | Promise<void>, onStarted: (result: unknown) => Promise<void>, port: number }) => {
      await onBeforeDispatch?.()
      await mocks.command()
      await onStarted({ autoPort: port, openedProjectWindow: true, version: target.version })
    })

    const connected = await launchManagedAutomator({
      ...options,
      port: undefined,
      launcher,
      scope,
      target,
    })

    expect(mocks.lease.mock.calls).toEqual([[options.preferredPort], []])
    expect(mocks.begin).toHaveBeenCalledWith({ target, projectPath: options.projectPath, port: fallbackPort })
    expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining({ port: fallbackPort }))
    expect(Reflect.get(connected, '__WEAPP_VITE_SESSION_METADATA')).toMatchObject({ port: fallbackPort })
    await connected.close()
    expect(mocks.release).toHaveBeenCalledOnce()
  })

  it('holds the lease until socket closure and retries a failed release', async () => {
    const program = createProgram()
    let finish!: () => void
    vi.mocked(program.disconnect).mockImplementationOnce(() => new Promise<void>((resolve) => {
      finish = resolve
    }))
    const connected = await launchManagedAutomator({ ...options, launcher: { connect: vi.fn(async () => program) } as any, scope: createScope(), target })
    const failure = new Error('lease removal failed')
    mocks.release.mockRejectedValueOnce(failure)
    const pending = connected.disconnect()
    const rejected = expect(pending).rejects.toBe(failure)
    expect(connected.disconnect()).toBe(pending)
    expect(mocks.release).not.toHaveBeenCalled()
    finish()
    await rejected
    expect(mocks.release).toHaveBeenCalledOnce()
    await connected.disconnect()
    expect(mocks.release).toHaveBeenCalledTimes(2)
  })

  it('attempts owned window cleanup after disconnect failure and preserves both errors', async () => {
    const owner = createOwner()
    const disconnectFailure = new Error('socket close unconfirmed')
    const windowFailure = new Error('window close unconfirmed')
    mocks.begin.mockResolvedValue(owner)
    const program = createProgram()
    vi.mocked(program.disconnect).mockRejectedValue(disconnectFailure)
    owner.close.mockRejectedValue(windowFailure)
    const connected = await launchManagedAutomator({ ...options, launcher: { connect: vi.fn(async () => program) } as any, scope: createScope(), target })
    await expect(connected.close()).rejects.toMatchObject({ errors: [disconnectFailure, windowFailure] })
    expect(owner.close).toHaveBeenCalledOnce()
    expect(mocks.release).not.toHaveBeenCalled()
  })

  it('releases the port lease when agent startup fails', async () => {
    const scope = createScope()
    const owner = createOwner()
    const failure = new Error('agent start failed')
    mocks.begin.mockResolvedValue(owner)
    mocks.start.mockRejectedValue(failure)

    await expect(launchManagedAutomator({ ...options, launcher: { connect: vi.fn() } as any, scope, target })).rejects.toBe(failure)
    expect(owner.fail).toHaveBeenCalledExactlyOnceWith(failure)
    expect(owner.close).toHaveBeenCalledOnce()
    expect(mocks.release).toHaveBeenCalledOnce()
  })

  it('keeps composite lifecycle ownership when failed window cleanup cannot confirm closure', async () => {
    const scope = createScope()
    const owner = createOwner()
    const primary = new Error('agent start failed')
    const cleanup = new Error('window close unconfirmed')
    mocks.begin.mockResolvedValue(owner)
    mocks.start.mockRejectedValue(primary)
    owner.close.mockRejectedValue(cleanup)

    await expect(launchManagedAutomator({ ...options, launcher: { connect: vi.fn() } as any, scope, target })).rejects.toMatchObject({ errors: [primary, cleanup], cause: primary })
    const releaseOwned = scope.own.mock.calls[0][0] as () => Promise<void>
    await expect(releaseOwned()).rejects.toMatchObject({ errors: [cleanup] })
    expect(mocks.release).not.toHaveBeenCalled()
    owner.close.mockResolvedValueOnce(undefined)
    await releaseOwned()
    expect(mocks.release).toHaveBeenCalledOnce()
  })

  it('prepares the owned snapshot before dispatching exactly one agent start', async () => {
    const owner = createOwner()
    owner.projectPath = path.resolve('fixture-journal', 'snapshots', 'current-owner')
    const plan = { sourceProjectPath: options.projectPath, distRoot: path.join(options.projectPath, 'dist'), projectConfig: { compileType: 'plugin' } }
    mocks.plan.mockResolvedValue(plan)
    mocks.begin.mockResolvedValue(owner)
    owner.prepareSnapshot.mockImplementation(async populate => await populate(owner.projectPath))
    const connected = await launchManagedAutomator({ ...options, launcher: { connect: vi.fn(async () => createProgram()) } as any, scope: createScope(), target })
    expect(mocks.begin).toHaveBeenCalledExactlyOnceWith({ target, projectPath: options.projectPath, port: options.port, snapshotProject: true })
    expect(mocks.begin.mock.invocationCallOrder[0]).toBeLessThan(mocks.populate.mock.invocationCallOrder[0]!)
    expect(mocks.populate).toHaveBeenCalledExactlyOnceWith(plan, owner.projectPath)
    expect(mocks.populate).toHaveBeenCalledBefore(mocks.start)
    expect(mocks.start).toHaveBeenCalledOnce()
    expect(owner.markLaunchDispatched).toHaveBeenCalledOnce()
    expect(mocks.start.mock.invocationCallOrder[0]).toBeLessThan(owner.markLaunchDispatched.mock.invocationCallOrder[0]!)
    expect(owner.markLaunchDispatched.mock.invocationCallOrder[0]).toBeLessThan(mocks.command.mock.invocationCallOrder[0]!)
    expect(mocks.command.mock.invocationCallOrder[0]).toBeLessThan(owner.confirm.mock.invocationCallOrder[0]!)
    expect(mocks.start.mock.calls[0]![0]).toMatchObject({ target, projectPath: owner.projectPath, port: options.port })
    expect(Reflect.get(connected, '__WEAPP_VITE_SESSION_METADATA')).toMatchObject({ projectPath: owner.projectPath, managedProject: { id: owner.id } })
    expect(mocks.persist.mock.calls[0]![0]).toMatchObject({ projectPath: options.sourceProjectPath })
    await connected.disconnect()
    expect(owner.close).not.toHaveBeenCalled()
    await connected.close()
    expect(owner.close).toHaveBeenCalledOnce()
  })

  it.each(['failure', 'cancellation'] as const)('does not mark W dispatch on agent preflight %s', async (stage) => {
    const controller = new AbortController()
    const scope = createScope()
    scope.signal = controller.signal
    const owner = createOwner()
    owner.projectPath = path.resolve('fixture-journal', 'snapshots', 'preflight-owner')
    const failure = new Error('agent preflight did not dispatch')
    mocks.plan.mockResolvedValue({ sourceProjectPath: options.projectPath, distRoot: path.join(options.projectPath, 'dist'), projectConfig: {} })
    mocks.begin.mockResolvedValue(owner)
    owner.prepareSnapshot.mockImplementation(async populate => await populate(owner.projectPath))
    mocks.start.mockImplementation(async ({ signal }: { signal: AbortSignal }) => {
      if (stage === 'cancellation') {
        controller.abort(failure)
        signal.throwIfAborted()
      }
      throw failure
    })
    await expect(launchManagedAutomator({ ...options, launcher: { connect: vi.fn() } as any, scope, target })).rejects.toBe(failure)
    expect(owner.markLaunchDispatched).not.toHaveBeenCalled()
    expect(mocks.command).not.toHaveBeenCalled()
    expect(owner.confirm).not.toHaveBeenCalled()
    expect(owner.fail).toHaveBeenCalledExactlyOnceWith(failure)
    expect(owner.close).toHaveBeenCalledOnce()
    expect(mocks.release).toHaveBeenCalledOnce()
  })

  it('does not populate or start the snapshot when its window budget is rejected', async () => {
    mocks.plan.mockResolvedValue({ sourceProjectPath: options.projectPath, distRoot: path.join(options.projectPath, 'dist'), projectConfig: {} })
    const failure = new Error('window budget exhausted')
    mocks.begin.mockRejectedValue(failure)
    await expect(launchManagedAutomator({ ...options, launcher: { connect: vi.fn() } as any, scope: createScope(), target })).rejects.toBe(failure)
    expect(mocks.populate).not.toHaveBeenCalled()
    expect(mocks.lease).not.toHaveBeenCalled()
    expect(mocks.start).not.toHaveBeenCalled()
  })

  it('refuses a leased port before creating a project ownership record', async () => {
    const scope = createScope()
    const failure = new Error('Port 58802 is in use, please specify another port')
    mocks.lease.mockRejectedValue(failure)

    await expect(launchManagedAutomator({ ...options, launcher: { connect: vi.fn() } as any, scope, target })).rejects.toBe(failure)
    expect(mocks.begin).not.toHaveBeenCalled()
    expect(mocks.start).not.toHaveBeenCalled()
  })
})
