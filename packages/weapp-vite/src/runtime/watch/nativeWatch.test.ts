import type { ViteDevServer } from 'vite'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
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

it('skips host root targets and nested targets in one bridge batch', () => {
  const watcher = createWatcher()
  const projectRoot = path.resolve('/project')
  const bridge = createViteWatchBridge({ config: { root: projectRoot }, watcher } as unknown as Pick<ViteDevServer, 'watcher'> & Pick<ViteDevServer, 'config'>)
  try {
    bridge.bridge.addTargets([projectRoot, path.join(projectRoot, 'src'), '/shared', '/shared/nested', '/other'])
    expect(watcher.add).toHaveBeenCalledOnce()
    expect(watcher.add).toHaveBeenCalledWith([path.resolve('/shared'), path.resolve('/other')])
    bridge.bridge.addTargets(['/shared/nested'])
    expect(watcher.add).toHaveBeenCalledOnce()
  }
  finally {
    bridge.dispose()
  }
})
