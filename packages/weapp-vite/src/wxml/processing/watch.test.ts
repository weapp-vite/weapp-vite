import type { ViteDevServer } from 'vite'
import type { CompilerContext } from '../../context'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer as createViteServer } from 'vite'
import { expect, it, onTestFinished, vi } from 'vitest'
import { createRuntimeState } from '../../runtime/runtimeState'
import { normalizeFsResolvedId } from '../../utils/resolvedId'
import { beginWxmlDependencies } from './dependencies'
import { bindWxmlDependencyWatch, ownsExternalWxmlWatch } from './watch'

function createHost() {
  return Object.assign(new EventEmitter(), {
    add: vi.fn(),
    unwatch: vi.fn(),
    getWatched: vi.fn(() => ({})),
    options: {},
  })
}

function createServer(watcher: ReturnType<typeof createHost>, disabled = false) {
  return {
    config: {
      root: '/project',
      server: { watch: disabled ? null : {} },
      experimental: {},
      logger: { error: vi.fn() },
    },
    watcher,
  } as unknown as ViteDevServer
}

function createContext() {
  return {
    runtimeState: createRuntimeState(),
    configService: { cwd: '/project', outDir: '/project/dist', inlineConfig: {} },
  } as unknown as CompilerContext
}

function registerExternal(ctx: CompilerContext, files: string[], incremental = false) {
  const transaction = beginWxmlDependencies(ctx, 'main', incremental)
  for (const file of files) {
    transaction.template(`template-${file}`)(file)
  }
  transaction.commit()
}

function fixture(disabled = false) {
  const watcher = createHost()
  const server = createServer(watcher, disabled)
  const ctx = createContext()
  const internal = '/project/rules.json'
  const external = '/inputs/rules.json'
  registerExternal(ctx, [internal, external])
  const onChange = vi.fn()
  const close = bindWxmlDependencyWatch(ctx, server, onChange)
  return {
    watcher,
    server,
    ctx,
    internal,
    external,
    onChange,
    close,
    emit(event: 'add' | 'change' | 'unlink', file: string) {
      watcher.emit('all', event, file)
    },
  }
}

describe('WXML dependency watcher ownership', () => {
  it('rolls back dependency observation and ownership when host registration throws', () => {
    const ctx = createContext()
    const external = '/inputs/rules.json'
    registerExternal(ctx, [external])
    const unrelated = vi.fn()
    ctx.runtimeState.wxmlProcessing.listeners.add(unrelated)
    const failure = new Error('host watcher add failed')
    const failing = createHost()
    failing.add.mockImplementation(() => {
      throw failure
    })
    expect(() => bindWxmlDependencyWatch(ctx, createServer(failing), vi.fn())).toThrow(failure)
    expect(ctx.runtimeState.wxmlProcessing.listeners).toEqual(new Set([unrelated]))
    expect(ownsExternalWxmlWatch(ctx, external)).toBe(false)

    const watcher = createHost()
    const close = bindWxmlDependencyWatch(ctx, createServer(watcher), vi.fn())
    try {
      expect(ownsExternalWxmlWatch(ctx, external)).toBe(true)
    }
    finally {
      void close()
    }
  })

  it('leaves root dependencies with the host through publication, removal and teardown', async () => {
    const watcher = createHost()
    const ctx = createContext()
    registerExternal(ctx, ['/project/rules.json'])
    const close = bindWxmlDependencyWatch(ctx, createServer(watcher), vi.fn())
    try {
      await close.ready
      // 缺失输入保留订阅以等待恢复，但不能反复创建与宿主根监听重叠的异步注册。
      for (const files of [['/project/missing-rules.json'], [], ['/project/rules.json']]) {
        for (const listener of ctx.runtimeState.wxmlProcessing.listeners) {
          listener(files)
        }
      }
    }
    finally {
      await close()
    }
    expect(watcher.add).not.toHaveBeenCalled()
  })

  it('registers only external parents and maps host events for exact inputs', async () => {
    const { watcher, ctx, internal, external, onChange, close, emit } = fixture()
    await close.ready
    expect(watcher.add).toHaveBeenCalledExactlyOnceWith(['/inputs'])
    expect(ownsExternalWxmlWatch(ctx, external)).toBe(true)
    expect(ownsExternalWxmlWatch(ctx, internal)).toBe(false)
    expect(ownsExternalWxmlWatch(ctx, '/inputs/unrelated.json')).toBe(false)
    emit('unlink', external)
    emit('add', external)
    emit('change', '/inputs/unrelated.json')
    expect(onChange.mock.calls.map(([event]) => event)).toEqual([
      { event: 'delete', file: external },
      { event: 'create', file: external },
    ])
    await close()
    expect(watcher.unwatch).toHaveBeenCalledWith(['/inputs'])
    expect(watcher.listenerCount('all')).toBe(0)
  })

  it('stops accepting released dependencies and disposes only its own subscription once', async () => {
    const { watcher, ctx, external, onChange, close, emit } = fixture()
    await close.ready
    const unrelated = vi.fn()
    ctx.runtimeState.wxmlProcessing.listeners.add(unrelated)
    registerExternal(ctx, ['/inputs/next.json'])
    emit('change', external)
    emit('change', '/inputs/next.json')
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ event: 'update', file: '/inputs/next.json' })
    await close()
    await close()
    expect(watcher.listenerCount('all')).toBe(0)
    expect(ctx.runtimeState.wxmlProcessing.listeners).toEqual(new Set([unrelated]))
    expect(ownsExternalWxmlWatch(ctx, '/inputs/next.json')).toBe(false)
    emit('change', '/inputs/next.json')
    expect(onChange).toHaveBeenCalledOnce()
  })

  it('preserves previous owners on incremental registration and registers a parent once', async () => {
    const { watcher, ctx, external, onChange, close, emit } = fixture()
    await close.ready
    try {
      const next = '/inputs/next.json'
      registerExternal(ctx, [next], true)
      expect(ownsExternalWxmlWatch(ctx, external)).toBe(true)
      expect(ownsExternalWxmlWatch(ctx, next)).toBe(true)
      emit('change', external)
      emit('change', next)
      expect(onChange).toHaveBeenCalledTimes(2)
      expect(watcher.add.mock.calls.map(([targets]) => targets)).toEqual([['/inputs']])
    }
    finally {
      await close()
    }
  })

  it('respects disabled host watching', async () => {
    const { watcher, close } = fixture(true)
    await close.ready
    expect(watcher.add).not.toHaveBeenCalled()
    await close()
  })

  it('delivers saves for an external dependency below the host watch depth', async () => {
    const container = await realpath(await mkdtemp(path.join(tmpdir(), 'wxml-watch-depth-')))
    onTestFinished(() => rm(container, { recursive: true, force: true }))
    const root = path.join(container, 'project')
    const publicDir = path.join(container, 'shared')
    const nested = path.join(publicDir, 'templates')
    const template = path.join(nested, 'fragment.wxml')
    await mkdir(root)
    await mkdir(nested, { recursive: true })
    await writeFile(template, '<view>before</view>')
    const server = await createViteServer({
      root,
      publicDir,
      configFile: false,
      envDir: false,
      server: { middlewareMode: true, ws: false, watch: { depth: 0, usePolling: true, interval: 25 } },
    })
    onTestFinished(() => server.close())

    await vi.waitFor(() => expect(server.watcher.getWatched()[nested]).toEqual([]))
    const ctx = createContext()
    registerExternal(ctx, [template])
    const onChange = vi.fn()
    const close = bindWxmlDependencyWatch(ctx, server, onChange)
    onTestFinished(close)

    await vi.waitFor(() => expect(server.watcher.getWatched()[nested]).toContain('fragment.wxml'))
    await expect(close.ready).resolves.toBe('ready')
    await writeFile(template, '<view>after save</view>')
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith({
      event: 'update',
      file: normalizeFsResolvedId(template),
    }))
  })

  it('recovers a save that lands while a newly added external parent is still registering', async () => {
    const container = await mkdtemp(path.join(tmpdir(), 'wxml-add-window-'))
    const outside = path.join(container, 'inputs')
    const file = path.join(outside, 'late.json')
    await mkdir(outside, { recursive: true })
    await writeFile(file, 'before')
    const watcher = createHost()
    let watched: Record<string, string[]> = {}
    watcher.getWatched.mockImplementation(() => watched)
    const server = createServer(watcher)
    server.config.root = '/project'
    const ctx = createContext()
    registerExternal(ctx, ['/project/rules.json'])
    const onChange = vi.fn()
    const close = bindWxmlDependencyWatch(ctx, server, onChange)
    try {
      await close.ready
      registerExternal(ctx, [file], true)
      expect(watcher.add).toHaveBeenCalledWith([normalizeFsResolvedId(outside)])
      // 等首次签名落盘后再保存，模拟“目录仍登记中发生的保存”。
      await new Promise(resolve => setTimeout(resolve, 20))
      await writeFile(file, 'after-save')
      watched = { [outside]: ['late.json'] }
      await expect.poll(() => onChange.mock.calls.length, { timeout: 2000, interval: 10 }).toBe(1)
      expect(onChange).toHaveBeenCalledWith({ event: 'update', file: normalizeFsResolvedId(file) })
    }
    finally {
      await close()
      await rm(container, { recursive: true, force: true })
    }
  })
})
