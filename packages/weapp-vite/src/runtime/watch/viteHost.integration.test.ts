import type { InlineConfig, ServerOptions } from 'vite'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'vite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveWatchIdentity } from './fileWatcher/paths'
import { compileIgnored } from './ignored'
import { createViteWatchBridge, createWatchTargetRawObserver } from './nativeWatch'
import { createDevWatchIgnored } from './options'

describe('Vite host watcher contract', () => {
  let workspace: string
  let root: string
  let external: string
  let publicDir: string
  let host: Awaited<ReturnType<typeof createServer>>

  async function startHost(watch: ServerOptions['watch'] = { usePolling: true, interval: 25 }) {
    host = await createServer({ root, configFile: false, publicDir, cacheDir: '.cache', build: { emptyOutDir: false }, server: { middlewareMode: true, ws: false, watch } })
    await vi.waitFor(() => expect(host.watcher.getWatched()[root]).toContain('src'))
  }

  beforeEach(async () => {
    workspace = await realpath(await mkdtemp(path.join(tmpdir(), 'weapp-watch-contract-')))
    root = path.join(workspace, 'project')
    external = path.join(workspace, 'external')
    publicDir = path.join(external, 'shared', 'assets')
    await mkdir(path.join(root, 'src'), { recursive: true })
    await mkdir(publicDir, { recursive: true })
  })
  afterEach(async () => {
    await host?.close()
    await rm(workspace, { recursive: true, force: true })
  })

  it('compiles the effective Vite defaults, including its cache directory', async () => {
    await startHost()
    const patterns = host.watcher.options.ignored
    expect(patterns).toEqual(['**/.git/**', '**/node_modules/**', '**/test-results/**', `${host.config.cacheDir}/**`])
    const ignored = compileIgnored(patterns, host.watcher.options.cwd)
    for (const name of ['.git/config', 'node_modules/pkg/index.js', 'test-results/log', '.cache/deps/a.js']) {
      expect(ignored(path.join(root, name)), name).toBe(true)
    }
    expect(ignored(path.join(root, 'src/app.ts'))).toBe(false)
  })

  it.each(['unwatch/add', 'delete/recreate'])('still delivers a new file after directory %s', async (mode) => {
    await startHost()
    const dir = path.join(root, 'src')
    const bridge = createViteWatchBridge(host)
    const changes = vi.fn()
    bridge.bridge.subscribe(changes)
    try {
      if (mode === 'unwatch/add') {
        await host.watcher.unwatch(dir)
        host.watcher.add(dir)
      }
      else {
        await rm(dir, { recursive: true })
        await vi.waitFor(() => expect(host.watcher.getWatched()[root]).not.toContain('src'))
        await mkdir(dir)
      }
      await vi.waitFor(() => expect(host.watcher.getWatched()[root]).toContain('src'))
      const file = path.join(dir, 'app.ts')
      await writeFile(file, 'export const restored = true')
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith({ event: 'create', file: resolveWatchIdentity(file) }))
    }
    finally {
      bridge.dispose()
    }
  })

  it('keeps delivering changes from an external publicDir after releasing a supplemental ancestor', async () => {
    await startHost()
    const file = path.join(publicDir, 'logo.svg')
    const changes = vi.fn()
    host.watcher.on('all', changes)
    const bridge = createViteWatchBridge(host)
    try {
      await vi.waitFor(() => expect(host.watcher.getWatched()).toHaveProperty([publicDir]))
      expect(host.watcher.getWatched()).not.toHaveProperty([external])
      bridge.bridge.addTargets([external])
      await vi.waitFor(() => expect(host.watcher.getWatched()[external]).toContain('shared'))
      bridge.dispose()

      await writeFile(file, '<svg/>')
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith('add', file, expect.anything()))
      await writeFile(file, '<svg><circle r="1"/></svg>')
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith('change', file, expect.anything()))
    }
    finally {
      bridge.dispose()
      host.watcher.off('all', changes)
    }
  })

  it.each([
    { input: 'publicDir', syncPath: 'dist/weapp', publicDir: 'dist/weapp/public', source: 'dist/weapp/public/logo.svg' },
    { input: 'srcRoot', syncPath: 'src/workbench', publicDir: false as const, source: 'src/workbench/pages/index.ts' },
  ])('delivers $input edits under a platform sync directory', async ({ syncPath, publicDir, source }) => {
    const syncRoot = path.join(root, syncPath)
    const outDir = path.join(syncRoot, 'code')
    const file = path.join(root, source)
    const publishedConfig = path.join(syncRoot, 'project.config.json')
    const inlineConfig: InlineConfig = { publicDir }
    const config = {
      cwd: root,
      multiPlatform: { enabled: true, targets: [], projectConfigRoot: 'configs' },
      absoluteSrcRoot: path.join(root, 'src'),
      absolutePluginOutputRoot: undefined,
      configFilePath: undefined,
      projectConfigPath: path.join(root, 'configs', 'weapp', 'project.config.json'),
      configFileDependencies: [],
      inlineConfig,
    }
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, 'before')
    await writeFile(publishedConfig, '{}')
    const ignored = createDevWatchIgnored(root, outDir, undefined, [], config)
    host = await createServer({
      ...inlineConfig,
      root,
      configFile: false,
      build: { outDir, emptyOutDir: false },
      server: { middlewareMode: true, ws: false, watch: { usePolling: true, interval: 25, ignored } },
    })
    const bridge = createViteWatchBridge(host)
    const changes = vi.fn()
    bridge.bridge.subscribe(changes)
    try {
      await vi.waitFor(() => expect(host.watcher.getWatched()[path.dirname(file)] ?? []).toContain(path.basename(file)))
      expect(host.watcher.getWatched()[syncRoot]).not.toContain('project.config.json')
      await writeFile(file, 'after the initial build')
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith({ event: 'update', file: resolveWatchIdentity(file) }))
    }
    finally {
      bridge.dispose()
    }
  })

  it('delivers new files after registering a child of a released supplemental directory', async () => {
    const parent = path.join(workspace, 'supplemental')
    const child = path.join(parent, 'child')
    await mkdir(child, { recursive: true })
    await startHost()
    const first = createViteWatchBridge(host)
    const second = createViteWatchBridge(host)
    const changes = vi.fn()
    try {
      first.bridge.addTargets([parent])
      await vi.waitFor(() => expect(host.watcher.getWatched()).toHaveProperty([child]))
      first.dispose()
      second.bridge.subscribe(changes)
      second.bridge.addTargets([child])
      await vi.waitFor(() => expect(host.watcher.getWatched()[workspace]).toContain('supplemental'))
      const file = path.join(child, 'app.ts')
      await writeFile(file, 'export {}')
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith({ event: 'create', file: resolveWatchIdentity(file) }))
    }
    finally {
      first.dispose()
      second.dispose()
    }
  })

  it('preserves a borrowed file when its supplemental directory owner closes with finite depth', async () => {
    const parent = path.join(workspace, 'supplemental')
    const file = path.join(parent, 'app.ts')
    await mkdir(parent)
    await writeFile(file, 'export const value = 1')
    await startHost({ usePolling: true, interval: 25, depth: 0 })
    const first = createViteWatchBridge(host)
    const second = createViteWatchBridge(host)
    const changes = vi.fn()
    try {
      first.bridge.addTargets([parent])
      await vi.waitFor(() => expect(host.watcher.getWatched()[parent]).toContain('app.ts'))
      second.bridge.subscribe(changes)
      second.bridge.addTargets([file])
      first.dispose()
      await rm(file)
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith({ event: 'delete', file: resolveWatchIdentity(file) }))
      await writeFile(file, 'export const value = 2')
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith({ event: 'create', file: resolveWatchIdentity(file) }))
    }
    finally {
      first.dispose()
      second.dispose()
    }
  })

  it.each([0, 1])('restores a released directory within the new watch depth %s', async (depth) => {
    const parent = path.join(workspace, 'supplemental')
    const deep = path.join(parent, 'deep')
    const deeper = path.join(deep, 'deeper')
    await mkdir(deeper, { recursive: true })
    await startHost({ usePolling: true, interval: 25, depth })
    const first = createViteWatchBridge(host)
    const second = createViteWatchBridge(host)
    const changes = vi.fn()
    try {
      first.bridge.addTargets([deep])
      await vi.waitFor(() => expect(host.watcher.getWatched()).toHaveProperty([deep]))
      first.dispose()
      second.bridge.subscribe(changes)
      second.bridge.addTargets([parent])
      await vi.waitFor(() => expect(host.watcher.getWatched()[workspace]).toContain('supplemental'))
      const outside = path.join(depth === 0 ? deep : deeper, 'out-of-depth.ts')
      const inside = path.join(depth === 0 ? parent : deep, 'in-depth.ts')
      await writeFile(outside, 'export {}')
      await writeFile(inside, 'export {}')
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith({ event: 'create', file: resolveWatchIdentity(inside) }))
      await new Promise(resolve => setTimeout(resolve, 150))
      expect(changes).not.toHaveBeenCalledWith({ event: 'create', file: resolveWatchIdentity(outside) })

      second.bridge.addTargets([path.dirname(outside)])
      await vi.waitFor(() => expect(host.watcher.getWatched()[path.dirname(outside)]).toContain('out-of-depth.ts'))
      await writeFile(outside, 'export const enabled = true')
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith({ event: 'update', file: resolveWatchIdentity(outside) }))
    }
    finally {
      first.dispose()
      second.dispose()
    }
  })

  it.each(['project root', 'external envDir'])('limits bundledDev handoff to registered inputs under %s', async (location) => {
    const envDir = location === 'external envDir' ? path.join(external, 'env') : false
    const parent = path.join(envDir || root, 'src')
    const child = path.join(parent, 'pages')
    const inside = path.join(child, 'index.ts')
    const env = envDir && path.join(envDir, '.env.development.local')
    await mkdir(child, { recursive: true })
    await writeFile(inside, 'export const value = 0')
    if (env) {
      await writeFile(env, 'EXAMPLE=first')
    }
    await writeFile(path.join(root, 'index.html'), '<!doctype html><title>Watcher fixture</title>')
    host = await createServer({
      root,
      configFile: false,
      publicDir: false,
      envDir,
      experimental: { bundledDev: true },
      server: { middlewareMode: true, ws: false, hmr: false, watch: { usePolling: true, interval: 25, depth: 1 } },
    })
    const first = createViteWatchBridge(host)
    const second = createViteWatchBridge(host)
    const changes = vi.fn()
    const hostEvents = vi.fn()
    host.watcher.on('all', hostEvents)
    try {
      first.bridge.addTargets([parent])
      await vi.waitFor(() => expect(host.watcher.getWatched()[child] ?? []).toContain('index.ts'))
      first.dispose()
      second.bridge.subscribe(changes)
      second.bridge.addTargets([child])
      await vi.waitFor(() => expect(host.watcher.getWatched()[path.dirname(parent)] ?? []).toContain('src'))
      await vi.waitFor(() => expect(host.watcher.getWatched()[child] ?? []).toContain('index.ts'))
      await writeFile(inside, 'export const value = 123')
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith({ event: 'update', file: resolveWatchIdentity(inside) }))
      const outside = path.join(parent, 'extra.ts')
      await writeFile(outside, 'export {}')
      await vi.waitFor(() => expect(hostEvents).toHaveBeenCalledWith('add', outside, expect.anything()))
      expect(changes).not.toHaveBeenCalledWith({ event: 'create', file: resolveWatchIdentity(outside) })
      if (env) {
        await writeFile(env, 'EXAMPLE=changed')
        await vi.waitFor(() => expect(changes).toHaveBeenCalledWith({ event: 'update', file: resolveWatchIdentity(env) }))
      }
    }
    finally {
      first.dispose()
      second.dispose()
      host.watcher.off('all', hostEvents)
    }
  })

  it('filters native raw events with the effective host ignored patterns', async () => {
    const parent = path.join(workspace, 'supplemental')
    await mkdir(parent)
    await startHost({ usePolling: false, useFsEvents: false, ignored: '**/ignored.ts' })
    const changes = vi.fn()
    const observer = createWatchTargetRawObserver(host.watcher, changes, host)
    const raw = vi.fn()
    host.watcher.on('raw', raw)
    try {
      observer.add([parent])
      await vi.waitFor(() => expect(host.watcher.getWatched()).toHaveProperty([parent]))
      const ignored = path.join(parent, 'ignored.ts')
      const visible = path.join(parent, 'visible.ts')
      await writeFile(ignored, 'export {}')
      // Chokidar omits ignored files before emitting raw events. Inject the host-native event
      // to verify the supplemental observer still applies the effective host ignore patterns.
      host.watcher.emit('raw', 'rename', path.basename(ignored), { watchedPath: parent })
      expect(raw).toHaveBeenCalledWith('rename', path.basename(ignored), { watchedPath: parent })
      expect(changes).not.toHaveBeenCalledWith({ event: 'update', file: resolveWatchIdentity(ignored) })

      await writeFile(visible, 'export {}')
      host.watcher.emit('raw', 'rename', path.basename(visible), { watchedPath: parent })
      expect(raw).toHaveBeenCalledWith('rename', path.basename(visible), { watchedPath: parent })
      expect(changes).toHaveBeenCalledWith({ event: 'update', file: resolveWatchIdentity(visible) })
      expect(changes).not.toHaveBeenCalledWith({ event: 'update', file: resolveWatchIdentity(ignored) })
    }
    finally {
      observer.dispose()
      host.watcher.off('raw', raw)
    }
  })
})
