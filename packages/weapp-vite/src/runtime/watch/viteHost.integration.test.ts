import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'vite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compileIgnored } from './ignored'
import { createViteWatchBridge } from './nativeWatch'

describe('Vite host watcher contract', () => {
  let workspace: string
  let root: string
  let external: string
  let publicDir: string
  let host: Awaited<ReturnType<typeof createServer>>
  beforeEach(async () => {
    workspace = await realpath(await mkdtemp(path.join(tmpdir(), 'weapp-watch-contract-')))
    root = path.join(workspace, 'project')
    external = path.join(workspace, 'external')
    publicDir = path.join(external, 'shared', 'assets')
    await mkdir(path.join(root, 'src'), { recursive: true })
    await mkdir(publicDir, { recursive: true })
    host = await createServer({ root, configFile: false, publicDir, cacheDir: '.cache', build: { emptyOutDir: false }, server: { middlewareMode: true, ws: false, watch: { usePolling: true, interval: 25 } } })
    await vi.waitFor(() => expect(host.watcher.getWatched()[root]).toContain('src'))
  })
  afterEach(async () => {
    await host?.close()
    await rm(workspace, { recursive: true, force: true })
  })

  it('compiles the effective Vite defaults, including its cache directory', () => {
    const patterns = host.watcher.options.ignored
    expect(patterns).toEqual(['**/.git/**', '**/node_modules/**', '**/test-results/**', `${host.config.cacheDir}/**`])
    const ignored = compileIgnored(patterns, host.watcher.options.cwd)
    for (const name of ['.git/config', 'node_modules/pkg/index.js', 'test-results/log', '.cache/deps/a.js']) {
      expect(ignored(path.join(root, name)), name).toBe(true)
    }
    expect(ignored(path.join(root, 'src/app.ts'))).toBe(false)
  })

  it.each(['unwatch/add', 'delete/recreate'])('still delivers a new file after directory %s', async (mode) => {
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
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith({ event: 'create', file }))
    }
    finally {
      bridge.dispose()
    }
  })

  it('keeps delivering changes from an external publicDir after releasing a supplemental ancestor', async () => {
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
})
