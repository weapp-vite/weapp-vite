import type { ViteDevServer } from 'vite'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { createDevViteServer } from '../../devLifecycle/vite'
import { resolveWatchIdentity } from './fileWatcher/paths'
import { addHostWatchTargets, createNativeWatchBridge, createViteWatchBridge, createWatchTargetRawObserver, releaseHostWatchTargets } from './nativeWatch'

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

function createWatcher() {
  return Object.assign(new EventEmitter(), { add: vi.fn(), unwatch: vi.fn() })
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
    expect(watcher.add).toHaveBeenCalledWith([resolveWatchIdentity(target)])

    ;(watcher as EventEmitter).emit('raw', 'change', target)
    expect(onChange).toHaveBeenLastCalledWith({ event: 'update', file: resolveWatchIdentity(target) })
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

it.each(['rename', 'created', 'modified', 'moved'])('resolves native raw %s against the watched directory', async (event) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weapp-raw-base-'))
  roots.push(root)
  const dir = path.join(root, 'nested')
  await mkdir(dir)
  const host = createWatcher()
  const change = vi.fn()
  const raw = createWatchTargetRawObserver(host as unknown as ViteDevServer['watcher'], change)
  try {
    raw.add([root])
    host.emit('raw', event, 'nested', { watchedPath: root })
    host.emit('raw', event, dir, {})
    expect(change.mock.calls).toEqual(Array.from({ length: 2 }, () => [{ event: 'update', file: resolveWatchIdentity(dir) }]))
    host.emit('raw', 'rename', 'retired.tmp', { watchedPath: dir })
    expect(change).toHaveBeenLastCalledWith({ event: 'update', file: resolveWatchIdentity(path.join(dir, 'retired.tmp')) })
  }
  finally {
    raw.dispose()
  }
})

it('deduplicates bridge, raw and direct registrations and forgets a deleted subtree', () => {
  const project = path.resolve('project')
  const external = path.resolve('external')
  const dir = path.join(external, 'nested')
  const watcher = createWatcher()
  const server = { watcher, config: { root: project } } as unknown as ViteDevServer
  const bridge = createViteWatchBridge(server)
  const raw = createWatchTargetRawObserver(server.watcher, vi.fn(), server)
  bridge.bridge.addTargets([project, dir])
  raw.add([dir])
  const watchedDir = resolveWatchIdentity(dir)
  expect(watcher.add.mock.calls).toEqual([[[watchedDir]]])
  watcher.emit('unlinkDir', external)
  raw.add([dir])
  bridge.bridge.addTargets([dir])
  expect(watcher.add.mock.calls).toEqual([[[watchedDir]], [[watchedDir]]])
  raw.dispose()
  expect(watcher.unwatch).not.toHaveBeenCalled()
  bridge.dispose()
  expect(watcher.unwatch).toHaveBeenCalledExactlyOnceWith([watchedDir])
  expect(watcher.listenerCount('unlinkDir')).toBe(0)
  addHostWatchTargets(server, [project, dir])
  addHostWatchTargets(server, [dir])
  expect(watcher.add).toHaveBeenCalledTimes(3)
})

it('checks only requested leaves and does not assume recursive coverage in bundled dev', async () => {
  const project = await mkdtemp(path.join(os.tmpdir(), 'weapp-watch-coverage-'))
  roots.push(project)
  const file = path.join(project, 'existing.js')
  await writeFile(file, '')
  const watcher = Object.assign(createWatcher(), { getWatched: () => ({ [project]: ['existing.js', ...Array.from({ length: 5000 }, (_, index) => String(index))] }) })
  const server = { watcher, config: { root: project, experimental: { bundledDev: true }, server: {} } } as unknown as ViteDevServer
  const stat = vi.spyOn(fs, 'statSync')
  try {
    const target = path.join(project, 'src')
    addHostWatchTargets(server, [file, target])
    expect(stat.mock.calls.map(([candidate]) => candidate)).toEqual([resolveWatchIdentity(file)])
    expect(watcher.add).toHaveBeenCalledExactlyOnceWith([resolveWatchIdentity(target)])
    server.config.server.watch = null
    addHostWatchTargets(server, [path.join(project, 'disabled')])
    expect(watcher.add).toHaveBeenCalledOnce()
  }
  finally {
    stat.mockRestore()
  }
})

it('registers an external ancestor of the project root to observe sibling env directories', async () => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'weapp-watch-parent-'))
  roots.push(parent)
  const project = path.join(parent, 'project')
  await mkdir(project)
  const watcher = Object.assign(createWatcher(), {
    options: { cwd: parent },
    getWatched: () => ({ [parent]: ['project'], [project]: [] }),
  })
  const server = { watcher, config: { root: project, server: {} } } as unknown as ViteDevServer

  addHostWatchTargets(server, [parent])

  expect(watcher.add).toHaveBeenCalledExactlyOnceWith([resolveWatchIdentity(parent)])
})

it.each([
  { depth: 0, expected: [['external/deep'], ['external']] },
  { depth: 1, expected: [['external/deep'], ['external/deep', 'external']] },
])('restores released child directories only when the new watch depth covers them', async ({ depth, expected }) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weapp-watch-depth-'))
  roots.push(root)
  const external = path.join(root, 'external')
  const deep = path.join(external, 'deep')
  await mkdir(deep, { recursive: true })
  const watcher = Object.assign(createWatcher(), {
    options: { cwd: root, depth },
    getWatched: () => ({}),
  })
  const server = { watcher, config: { root: path.join(root, 'project'), server: {} } } as unknown as ViteDevServer
  const owner = Symbol('depth')
  addHostWatchTargets(server, [deep], owner)
  releaseHostWatchTargets(server, owner)
  addHostWatchTargets(server, [external], owner)
  expect(watcher.add.mock.calls).toEqual(expected.map(paths => [paths.map(name => resolveWatchIdentity(path.join(root, name)))]))
})

it('registers host watch targets once through the direct Vite bridge', () => {
  const watcher = createWatcher()
  const bridge = createViteWatchBridge({ watcher } as unknown as Pick<ViteDevServer, 'watcher'> & Pick<ViteDevServer, 'config'>)
  const structural = vi.fn()
  const ordinary = vi.fn()
  const releaseStructural = bridge.bridge.subscribeNewInputs(structural)
  const releaseOrdinary = bridge.bridge.subscribe(ordinary)
  try {
    bridge.bridge.addTargets(['/shared'])
    bridge.bridge.addTargets(['/shared'])
    expect(watcher.add).toHaveBeenCalledOnce()
    expect(watcher.add).toHaveBeenCalledWith([resolveWatchIdentity('/shared')])

    watcher.emit('all', 'addDir', '/project/src/pages/added')
    watcher.emit('all', 'add', '/project/src/pages/added/index.ts')
    expect(structural.mock.calls).toEqual([
      [{ event: 'create', file: '/project/src/pages/added', kind: 'directory' }],
      [{ event: 'create', file: '/project/src/pages/added/index.ts', kind: 'file' }],
    ])
    expect(ordinary).toHaveBeenCalledExactlyOnceWith({ event: 'create', file: '/project/src/pages/added/index.ts' })
  }
  finally {
    releaseStructural()
    releaseOrdinary()
    bridge.dispose()
  }
})

it('delivers new host inputs through the structural subscription only', () => {
  const structural = vi.fn()
  const ordinary = vi.fn()
  const providerNewInputs = vi.fn()
  const bridge = createNativeWatchBridge({
    subscribeNewInputs(listener) {
      providerNewInputs.mockImplementation(listener)
      return () => providerNewInputs.mockReset()
    },
  })
  const releaseOrdinary = bridge.bridge.subscribe(ordinary)
  const releaseStructural = bridge.bridge.subscribeNewInputs(structural)
  bridge.dispatch({ event: 'create', file: '/project/src/pages/new/index.ts' })
  expect(ordinary).toHaveBeenCalledOnce()
  expect(structural).not.toHaveBeenCalled()
  expect(providerNewInputs).not.toHaveBeenCalled()
  providerNewInputs({ event: 'create', file: '/project/src/pages/provider/index.ts' })
  expect(structural).toHaveBeenCalledExactlyOnceWith({ event: 'create', file: '/project/src/pages/provider/index.ts' })
  bridge.dispatch({ event: 'update', file: '/project/src/pages/new/index.ts' })
  expect(structural).toHaveBeenCalledExactlyOnceWith({ event: 'create', file: '/project/src/pages/provider/index.ts' })
  releaseOrdinary()
  releaseStructural()
  bridge.dispatch({ event: 'create', file: '/project/src/pages/after-close/index.ts' })
  expect(structural).toHaveBeenCalledExactlyOnceWith({ event: 'create', file: '/project/src/pages/provider/index.ts' })
})

it('skips host root targets and nested targets in one bridge batch', () => {
  const watcher = createWatcher()
  const projectRoot = path.resolve('/project')
  const bridge = createViteWatchBridge({ config: { root: projectRoot }, watcher } as unknown as Pick<ViteDevServer, 'watcher'> & Pick<ViteDevServer, 'config'>)
  try {
    bridge.bridge.addTargets([projectRoot, path.join(projectRoot, 'src'), '/shared', '/shared/nested', '/other'])
    expect(watcher.add).toHaveBeenCalledOnce()
    expect(watcher.add).toHaveBeenCalledWith(expect.arrayContaining([resolveWatchIdentity('/shared'), resolveWatchIdentity('/other')]))
    bridge.bridge.addTargets(['/shared/nested'])
    expect(watcher.add).toHaveBeenCalledOnce()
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
    { watcher, config: { root: '/project', server: { watch: {} } } } as unknown as Pick<ViteDevServer, 'watcher' | 'config'>,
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
    expect(onChange).toHaveBeenCalledWith({ event: 'update', file: resolveWatchIdentity(external) })
  }
  finally {
    observer.dispose()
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
      expect(changes).toContainEqual({ event: 'update', file: resolveWatchIdentity(source) })
    }, { timeout: 3000, interval: 20 })
  }
  finally {
    unsubscribe()
    bridge.dispose()
    await server.close()
  }
})
