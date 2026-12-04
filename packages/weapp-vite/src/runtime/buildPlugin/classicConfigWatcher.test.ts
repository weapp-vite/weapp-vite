import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMockFileWatcher } from '../../../test/helpers/mockFileWatcher'
import { createClassicConfigWatcher } from './classicConfigWatcher'

const mocks = vi.hoisted(() => ({ watch: vi.fn() }))
vi.mock('../watch/fileWatcher', async importOriginal => ({
  ...await importOriginal<typeof import('../watch/fileWatcher')>(),
  createFileWatcher: mocks.watch,
}))

function createWatcher(ready = true) {
  const watcher = createMockFileWatcher({ autoReady: ready })
  mocks.watch.mockReturnValueOnce(watcher)
  return watcher
}

afterEach(() => vi.clearAllMocks())

describe('classic session config watcher', () => {
  it('keeps notifications across generations and replaces dependency ownership', async () => {
    const config = { inlineConfig: {}, configFileDependencies: ['/project/vite.config.ts'] }
    const watcher = createWatcher()
    const owner = createClassicConfigWatcher(config, vi.fn())
    try {
      await owner.updateDependencies()
      const first = vi.fn()
      const releaseFirst = owner.subscribe(first)
      watcher.send({ event: 'update', file: config.configFileDependencies[0], kind: 'file' })
      expect(first).toHaveBeenCalledOnce()
      releaseFirst()
      // 停旧代、load 和启动新代期间没有通知丢失，也没有旧代回调继续交付。
      watcher.send({ event: 'update', file: config.configFileDependencies[0], kind: 'file' })
      const second = vi.fn()
      const releaseSecond = owner.subscribe(second)
      expect(second).toHaveBeenCalledOnce()
      releaseFirst()
      watcher.send({ event: 'update', file: config.configFileDependencies[0], kind: 'file' })
      expect(second).toHaveBeenCalledTimes(2)
      config.configFileDependencies = ['/project/config/mini.ts']
      await owner.reload(async () => {}, () => false)
      expect(owner.hasPendingChanges).toBe(false)
      expect(watcher.addedTargets).toContainEqual(['/project/config/mini.ts'])
      expect(watcher.updatedTargets).toContainEqual(['/project/config/mini.ts'])
      expect(watcher.close).not.toHaveBeenCalled()
      watcher.send({ event: 'update', file: '/project/vite.config.ts', kind: 'file' })
      expect(second).toHaveBeenCalledTimes(2)
      watcher.send({ event: 'update', file: '/project/config/mini.ts', kind: 'file' })
      expect(second).toHaveBeenCalledTimes(3)
      expect(mocks.watch).toHaveBeenCalledOnce()
      releaseSecond()
    }
    finally {
      await owner.close()
    }
    expect(watcher.close).toHaveBeenCalledOnce()
  })

  it('reloads the newest configuration before releasing a generation when another save arrives during load', async () => {
    const config = { inlineConfig: {}, configFileDependencies: ['/project/vite.config.ts'] }
    const watcher = createWatcher()
    const owner = createClassicConfigWatcher(config, vi.fn())
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    let source = 'CONFIG-A'
    let effective: string | undefined
    const load = vi.fn(async () => {
      effective = source
      if (load.mock.calls.length === 1) {
        entered.resolve()
        await release.promise
      }
    })
    try {
      await owner.updateDependencies()
      watcher.send({ event: 'update', file: config.configFileDependencies[0], kind: 'file' })
      const reloading = owner.reload(load, () => false)
      await entered.promise
      source = 'CONFIG-B'
      watcher.send({ event: 'update', file: config.configFileDependencies[0], kind: 'file' })
      release.resolve()
      await reloading
      expect(load).toHaveBeenCalledTimes(2)
      expect(effective).toBe('CONFIG-B')
      expect(owner.hasPendingChanges).toBe(false)
      watcher.send({ event: 'update', file: config.configFileDependencies[0], kind: 'file' })
      expect(owner.hasPendingChanges).toBe(true)
    }
    finally {
      release.resolve()
      await owner.close()
    }
  })

  it('isolates other projects and joins idempotent close during configuration load', async () => {
    const config = { inlineConfig: {}, configFileDependencies: ['/project/vite.config.ts'] }
    const watcher = createWatcher()
    const otherWatcher = createWatcher()
    const owner = createClassicConfigWatcher(config, vi.fn())
    const other = createClassicConfigWatcher(config, vi.fn())
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const load = vi.fn(async () => {
      entered.resolve()
      await release.promise
    })
    try {
      await Promise.all([owner.updateDependencies(), other.updateDependencies()])
      const otherRequest = vi.fn()
      other.subscribe(otherRequest)
      const reloading = owner.reload(load, () => false)
      await entered.promise
      const closing = owner.close()
      expect(owner.close()).toBe(closing)
      watcher.send({ event: 'update', file: config.configFileDependencies[0], kind: 'file' })
      release.resolve()
      await Promise.all([closing, reloading])
      expect(load).toHaveBeenCalledOnce()
      expect(otherWatcher.close).not.toHaveBeenCalled()
      expect(otherRequest).not.toHaveBeenCalled()
      otherWatcher.send({ event: 'update', file: config.configFileDependencies[0], kind: 'file' })
      expect(otherRequest).toHaveBeenCalledOnce()
    }
    finally {
      release.resolve()
      await Promise.all([owner.close(), other.close()])
    }
  })

  it('separates ready and cleanup failures without leaking startup listeners', async () => {
    const config = { inlineConfig: {}, configFileDependencies: ['/project/vite.config.ts'] }
    const watcher = createWatcher(false)
    const onError = vi.fn()
    const owner = createClassicConfigWatcher(config, onError)
    const startupError = new Error('configuration watcher startup failed')
    const cleanupError = new Error('configuration watcher cleanup failed')
    watcher.close.mockRejectedValue(cleanupError)
    const starting = owner.updateDependencies()
    const rejected = expect(starting).rejects.toBe(startupError)
    await Promise.resolve()
    watcher.fail(startupError)
    await rejected
    expect(onError).not.toHaveBeenCalled()
    const closing = owner.close()
    expect(owner.close()).toBe(closing)
    await expect(closing).rejects.toBe(cleanupError)
    expect(owner.close()).toBe(closing)
    expect(watcher.close).toHaveBeenCalledOnce()
  })

  it('retains a runtime watcher failure together with shutdown failure', async () => {
    const config = { inlineConfig: {}, configFileDependencies: ['/project/vite.config.ts'] }
    const watcher = createWatcher()
    const onError = vi.fn()
    const owner = createClassicConfigWatcher(config, onError)
    const runtimeError = new Error('configuration watcher failed')
    const cleanupError = new Error('configuration watcher cleanup failed')
    await owner.updateDependencies()
    watcher.close.mockRejectedValue(cleanupError)
    watcher.fail(runtimeError)
    expect(onError).toHaveBeenCalledWith(runtimeError)
    await expect(owner.close()).rejects.toMatchObject({ errors: [runtimeError, cleanupError] })
  })

  it('waits for newly imported dependency readiness before reloading saves made during handoff', async () => {
    const entry = '/project/vite.config.ts'
    const imported = '/project/config/mini.ts'
    const config = { inlineConfig: {}, configFileDependencies: [entry] }
    const first = createWatcher()
    const owner = createClassicConfigWatcher(config, vi.fn())
    let source = 'CONFIG-A'
    let effective: string | undefined
    const load = vi.fn(async () => {
      effective = source
    })
    try {
      await owner.updateDependencies()
      const request = vi.fn()
      owner.subscribe(request)
      config.configFileDependencies = [entry, imported]
      first.deferNextAdd()
      const reloading = owner.reload(load, () => false)
      await vi.waitFor(() => expect(first.addedTargets).toContainEqual([imported]))
      expect(load).toHaveBeenCalledOnce()
      expect(first.close).not.toHaveBeenCalled()
      // 新文件监听尚未安装，保存不会产生事件；必须在 ready 之后重新读取它。
      source = 'CONFIG-B'
      first.send({ event: 'update', file: entry, kind: 'file' })
      expect(request).toHaveBeenCalledOnce()
      first.emit('ready')
      await reloading
      expect(load).toHaveBeenCalledTimes(2)
      expect(effective).toBe('CONFIG-B')
      expect(owner.hasPendingChanges).toBe(false)
      expect(first.updatedTargets).toContainEqual([entry, imported])
      first.send({ event: 'update', file: imported, kind: 'file' })
      expect(request).toHaveBeenCalledTimes(2)
      first.send({ event: 'update', file: entry, kind: 'file' })
      expect(request).toHaveBeenCalledTimes(3)
    }
    finally {
      await owner.close()
    }
    expect(first.close).toHaveBeenCalledOnce()
  })

  it('unwatches only removed dependencies while retaining the group that owns remaining files', async () => {
    const retained = '/project/vite.config.ts'
    const removed = '/project/config/old.ts'
    const added = '/project/config/new.ts'
    const config = { inlineConfig: {}, configFileDependencies: [retained, removed] }
    const first = createWatcher()
    const owner = createClassicConfigWatcher(config, vi.fn())
    try {
      await owner.updateDependencies()
      config.configFileDependencies = [retained, added]
      await owner.reload(async () => {}, () => false)
      expect(first.updatedTargets).toContainEqual([retained, added])
      expect(first.close).not.toHaveBeenCalled()
      const request = vi.fn()
      owner.subscribe(request)
      first.send({ event: 'update', file: removed, kind: 'file' })
      first.send({ event: 'update', file: retained, kind: 'file' })
      expect(request).toHaveBeenCalledOnce()
      first.send({ event: 'update', file: added, kind: 'file' })
      expect(request).toHaveBeenCalledTimes(2)
      config.configFileDependencies = []
      await owner.updateDependencies()
      expect(first.updatedTargets.at(-1)).toEqual([])
      expect(first.close).not.toHaveBeenCalled()
    }
    finally {
      await owner.close()
    }
    expect(first.close).toHaveBeenCalledOnce()
  })

  it('drains all groups when closing during added dependency readiness without another load', async () => {
    const entry = '/project/vite.config.ts'
    const config = { inlineConfig: {}, configFileDependencies: [entry] }
    const first = createWatcher()
    const owner = createClassicConfigWatcher(config, vi.fn())
    await owner.updateDependencies()
    config.configFileDependencies = [entry, '/project/config/mini.ts']
    first.deferNextAdd()
    const load = vi.fn(async () => {})
    const reloading = owner.reload(load, () => false)
    await vi.waitFor(() => expect(first.addedTargets).toContainEqual(['/project/config/mini.ts']))
    const queuedUpdate = owner.updateDependencies()
    const closing = owner.close()
    expect(owner.close()).toBe(closing)
    await Promise.all([closing, reloading, queuedUpdate])
    expect(load).toHaveBeenCalledOnce()
    expect(first.close).toHaveBeenCalledOnce()
    expect(mocks.watch).toHaveBeenCalledOnce()
  })

  it('reloads after a ready dependency group is created following an empty configuration', async () => {
    const config = { inlineConfig: {}, configFileDependencies: ['/project/vite.config.ts'] }
    const initial = createWatcher()
    const owner = createClassicConfigWatcher(config, vi.fn())
    try {
      await owner.updateDependencies()
      config.configFileDependencies = []
      await owner.updateDependencies()
      expect(initial.updatedTargets.at(-1)).toEqual([])
      expect(initial.close).not.toHaveBeenCalled()
      config.configFileDependencies = ['/project/config/mini.ts']
      const load = vi.fn(async () => {})
      await owner.reload(load, () => false)
      expect(load).toHaveBeenCalledTimes(2)
      expect(initial.updatedTargets.at(-1)).toEqual(['/project/config/mini.ts'])
      expect(owner.hasPendingChanges).toBe(false)
    }
    finally {
      await owner.close()
    }
  })

  it('uses the host native bridge and reconciles saves made before provider registration', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'classic-config-native-'))
    const configFile = path.join(directory, 'vite.config.ts')
    await writeFile(configFile, 'CONFIG-A')
    const config = { inlineConfig: {}, configFileDependencies: [configFile] }
    const listeners = new Set<(change: { event: 'create' | 'update' | 'delete', file: string }) => void>()
    const registration = { ready: Promise.resolve('registered' as const), cancel: vi.fn(), close: vi.fn(async () => {}) }
    const bridge = {
      addTargets: vi.fn(),
      subscribe: vi.fn((listener: (change: { event: 'create' | 'update' | 'delete', file: string }) => void) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }),
      createRegistration: vi.fn(() => registration),
    }
    const owner = createClassicConfigWatcher(config, vi.fn(), () => bridge as never)
    try {
      await owner.prepareDependencies()
      // 模拟 provider 创建期间的配置保存。
      await writeFile(configFile, 'CONFIG-B-extended')
      await owner.updateDependencies()
      expect(owner.hasPendingChanges).toBe(true)
      expect(registration.close).toHaveBeenCalledOnce()
      expect(bridge.addTargets).toHaveBeenCalledWith([expect.stringContaining('vite.config.ts')])
      const listener = vi.fn()
      owner.subscribe(listener)
      // 指纹漂移已标记待重载，订阅时先回放一次。
      expect(listener).toHaveBeenCalledOnce()
      for (const current of [...listeners]) {
        current({ event: 'update', file: configFile })
        current({ event: 'update', file: path.join(directory, 'unrelated.ts') })
      }
      expect(listener).toHaveBeenCalledTimes(2)
      await owner.reload(async () => {}, () => false)
      expect(owner.hasPendingChanges).toBe(false)
      expect(mocks.watch).not.toHaveBeenCalled()
    }
    finally {
      await owner.close()
      await rm(directory, { recursive: true, force: true })
    }
    expect(listeners.size).toBe(0)
  })
})
