import type { ViteDevServer } from 'vite'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { createDevViteServer } from '../../devLifecycle/vite'
import { createViteWatchBridge, createWatchTargetRawObserver } from './nativeWatch'

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

function createWatcher() {
  const watcher = new EventEmitter() as EventEmitter & { add: ReturnType<typeof vi.fn> }
  watcher.add = vi.fn()
  return watcher
}

it('reconciles raw directory changes for registered targets only once', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weapp-watch-raw-'))
  roots.push(root)
  const target = path.join(root, 'static')
  const outside = path.join(root, 'outside')
  const file = path.join(target, 'example.data')
  await mkdir(target)
  await mkdir(outside)
  await writeFile(file, 'data')
  const watcher = createWatcher()
  const onChange = vi.fn()
  const observer = createWatchTargetRawObserver(watcher as unknown as ViteDevServer['watcher'], onChange)
  try {
    observer.add([target])
    observer.add([target])
    expect(watcher.add).toHaveBeenCalledOnce()
    expect(watcher.add).toHaveBeenCalledWith([target])

    ;(watcher as EventEmitter).emit('raw', 'change', target)
    expect(onChange).toHaveBeenLastCalledWith({ event: 'update', file: target })
    onChange.mockClear()
    ;(watcher as EventEmitter).emit('raw', 'change', root)
    expect(onChange).toHaveBeenCalledOnce()
    onChange.mockClear()
    ;(watcher as EventEmitter).emit('raw', 'change', file)
    ;(watcher as EventEmitter).emit('raw', 'add', target)
    ;(watcher as EventEmitter).emit('raw', 'change', outside)
    expect(onChange).not.toHaveBeenCalled()

    observer.dispose()
    ;(watcher as EventEmitter).emit('raw', 'change', target)
    expect(onChange).not.toHaveBeenCalled()
  }
  finally {
    observer.dispose()
  }
})

it('registers host watch targets once through the direct Vite bridge', () => {
  const watcher = createWatcher()
  const bridge = createViteWatchBridge({ watcher } as unknown as Pick<ViteDevServer, 'watcher'> & Pick<ViteDevServer, 'config'>)
  try {
    bridge.bridge.addTargets(['/shared'])
    bridge.bridge.addTargets(['/shared'])
    expect(watcher.add).toHaveBeenCalledOnce()
    expect(watcher.add).toHaveBeenCalledWith([path.resolve('/shared')])
  }
  finally {
    bridge.dispose()
  }
})

it('does not re-register targets already covered by the host root', () => {
  const watcher = Object.assign(createWatcher(), {
    options: { cwd: '/project' },
    getWatched: vi.fn(() => ({ '/project': ['src'] })),
  })
  const bridge = createViteWatchBridge({
    watcher,
    config: { root: '/project', server: { watch: {} } },
  } as unknown as Pick<ViteDevServer, 'watcher'> & Pick<ViteDevServer, 'config'>)
  try {
    bridge.bridge.addTargets([
      '/project',
      '/project/src',
      '/external/static',
      '/external/static/images',
      '/external/static',
    ])
    expect(watcher.add).toHaveBeenCalledOnce()
    expect(watcher.add).toHaveBeenCalledWith(['/external/static'])
  }
  finally {
    bridge.dispose()
  }
})

it('does not re-register provider targets already covered by the host root', () => {
  const watcher = Object.assign(createWatcher(), {
    options: { cwd: '/project' },
    getWatched: vi.fn(() => ({ '/project': ['config-value.mjs'] })),
  })
  const onChange = vi.fn()
  const observer = createWatchTargetRawObserver(
    watcher as unknown as ViteDevServer['watcher'],
    onChange,
    {
      watcher,
      config: { root: '/project', server: { watch: {} } },
    } as unknown as Pick<ViteDevServer, 'watcher' | 'config'>,
  )
  try {
    observer.add(['/project/config-value.mjs'])
    expect(watcher.add).not.toHaveBeenCalled()
  }
  finally {
    observer.dispose()
  }
})

it('observes raw changes for an external directory already registered by the host', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weapp-watch-external-'))
  roots.push(root)
  const project = path.join(root, 'project')
  const external = path.join(root, 'external')
  await mkdir(project)
  await mkdir(external)
  const watcher = Object.assign(createWatcher(), {
    options: { cwd: root },
    getWatched: vi.fn(() => ({ [root]: ['project', 'external'], [external]: [] })),
  })
  const onChange = vi.fn()
  const observer = createWatchTargetRawObserver(
    watcher as unknown as ViteDevServer['watcher'],
    onChange,
    { watcher, config: { root: project, server: { watch: {} } } } as unknown as Pick<ViteDevServer, 'watcher' | 'config'>,
  )
  try {
    observer.add([external])
    expect(watcher.add).not.toHaveBeenCalled()
    ;(watcher as EventEmitter).emit('raw', 'change', external)
    expect(onChange).toHaveBeenCalledWith({ event: 'update', file: external })
  }
  finally {
    observer.dispose()
  }
})

it('keeps explicit registration available when the host watcher is disabled', () => {
  const watcher = Object.assign(createWatcher(), {
    options: { cwd: '/project' },
    getWatched: vi.fn(() => ({})),
  })
  const bridge = createViteWatchBridge({
    watcher,
    config: { root: '/project', server: { watch: null } },
  } as unknown as Pick<ViteDevServer, 'watcher'> & Pick<ViteDevServer, 'config'>)
  try {
    bridge.bridge.addTargets(['/project'])
    expect(watcher.add).toHaveBeenCalledOnce()
    expect(watcher.add).toHaveBeenCalledWith(['/project'])
  }
  finally {
    bridge.dispose()
  }
})

it('registers nested targets beyond the host watcher depth', () => {
  const watcher = Object.assign(createWatcher(), {
    options: { cwd: '/project', depth: 0 },
    getWatched: vi.fn(() => ({ '/project': ['src'] })),
  })
  const bridge = createViteWatchBridge({
    watcher,
    config: { root: '/project', server: { watch: { depth: 0 } } },
  } as unknown as Pick<ViteDevServer, 'watcher'> & Pick<ViteDevServer, 'config'>)
  try {
    bridge.bridge.addTargets(['/project/src'])
    expect(watcher.add).toHaveBeenCalledOnce()
    expect(watcher.add).toHaveBeenCalledWith(['/project/src'])
  }
  finally {
    bridge.dispose()
  }
})

it('delivers the first polling save after adding an already watched host root', async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'weapp-watch-bridge-')))
  roots.push(root)
  const source = path.join(root, 'source.js')
  await writeFile(source, 'export const value = 1')
  const server = await createDevViteServer({
    root,
    configFile: false,
    server: { watch: { usePolling: true, interval: 10 } },
  })
  const add = vi.spyOn(server.watcher, 'add')
  const bridge = createViteWatchBridge(server)
  const changes: Array<{ event: string, file: string }> = []
  const unsubscribe = bridge.bridge.subscribe(change => changes.push(change))
  try {
    bridge.bridge.addTargets([root, root])
    expect(add).not.toHaveBeenCalled()

    await writeFile(source, 'export const value = 2')
    await vi.waitFor(() => {
      expect(changes).toContainEqual({ event: 'update', file: source })
    }, { timeout: 3000, interval: 20 })
  }
  finally {
    unsubscribe()
    bridge.dispose()
    await server.close()
  }
})
