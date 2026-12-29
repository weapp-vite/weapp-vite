import type { RolldownWatcherEvent } from 'rolldown'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createLogger } from 'vite'
import { expect, it, vi } from 'vitest'
import { buildWithManagedViteWatch, closeViteWatchResult } from './viteWatch'

it.each([false, true])('waits for the first Vite closeBundle before END (rejects: %s)', async (rejects) => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'weapp-vite-watch-close-')))
  const entry = path.join(root, 'entry.js')
  const gate = Promise.withResolvers<void>()
  const closing = Promise.withResolvers<void>()
  const failure = new Error('fixture closeBundle failure')
  const closeBundle = vi.fn(async () => {
    closing.resolve()
    await gate.promise
    if (rejects) {
      throw failure
    }
  })
  const logger = createLogger('info', { allowClearScreen: false })
  const info = vi.spyOn(logger, 'info').mockImplementation(() => {})
  await writeFile(entry, 'export const value = 1')
  const result = await buildWithManagedViteWatch({
    root,
    configFile: false,
    customLogger: logger,
    build: { watch: {}, outDir: path.join(root, 'dist'), rolldownOptions: { input: { main: entry } } },
    plugins: [{ name: 'async-close-fixture', closeBundle }],
  })
  if (!('on' in result)) {
    await rm(root, { recursive: true, force: true })
    throw new Error('Expected Vite build to return a watcher')
  }
  const end = vi.fn()
  const ended = Promise.withResolvers<void>()
  const observedClose = vi.fn()
  result.on('event', async (event) => {
    if (event.code === 'BUNDLE_END') {
      await closeViteWatchResult(event.result).then(() => observedClose(), observedClose)
    }
    if (event.code === 'END') {
      end()
      ended.resolve()
    }
  })
  try {
    await closing.promise
    expect(closeBundle).toHaveBeenCalledOnce()
    expect(observedClose).not.toHaveBeenCalled()
    expect(end).not.toHaveBeenCalled()
    gate.resolve()
    await ended.promise
    if (!rejects) {
      expect(info.mock.calls.some(([line]) => line.includes('built in'))).toBe(true)
    }
    if (rejects) {
      expect(observedClose).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: expect.stringContaining('async-close-fixture') }))
    }
    else {
      expect(observedClose).toHaveBeenCalledExactlyOnceWith()
    }
    expect(closeBundle).toHaveBeenCalledOnce()
  }
  finally {
    gate.resolve()
    await result.close()
    await rm(root, { recursive: true, force: true })
  }
})

it('closes a failed build result when the controller owns its first close', async () => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'weapp-vite-watch-error-')))
  const entry = path.join(root, 'entry.js')
  const gate = Promise.withResolvers<void>()
  const startBuild = Promise.withResolvers<void>()
  const closeStarted = Promise.withResolvers<void>()
  const errorLogged = Promise.withResolvers<void>()
  const closeBundle = vi.fn(() => {
    closeStarted.resolve()
    return gate.promise
  })
  const logger = createLogger('info', { allowClearScreen: false })
  const logged = vi.spyOn(logger, 'error').mockImplementation(() => errorLogged.resolve())
  await writeFile(entry, 'export const value = 1')
  const watcher = await buildWithManagedViteWatch({
    root,
    configFile: false,
    customLogger: logger,
    build: { watch: {}, outDir: path.join(root, 'dist'), rolldownOptions: { input: { main: entry } } },
    plugins: [{
      name: 'failed-build-fixture',
      async generateBundle() {
        await startBuild.promise
        throw new Error('fixture generateBundle failed')
      },
      closeBundle,
    }],
  })
  if (!('on' in watcher)) {
    await rm(root, { recursive: true, force: true })
    throw new Error('Expected Vite build to return a watcher')
  }
  const failed = Promise.withResolvers<Extract<RolldownWatcherEvent, { code: 'ERROR' }>>()
  let controllerClosing: Promise<void> | undefined
  const originalEmit = watcher.emit
  watcher.emit = function (event, ...args) {
    const payload = args[0] as RolldownWatcherEvent | undefined
    if (event === 'event' && payload?.code === 'ERROR' && payload.result && !controllerClosing) {
      controllerClosing = closeViteWatchResult(payload.result)
    }
    return originalEmit.call(this, event, ...args)
  }
  watcher.on('event', (event) => {
    if (event.code === 'ERROR') {
      failed.resolve(event)
    }
  })
  try {
    startBuild.resolve()
    await Promise.all([errorLogged.promise, closeStarted.promise])
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('fixture generateBundle failed'), expect.anything())
    expect(closeBundle).toHaveBeenCalledOnce()
    expect(controllerClosing).toBeDefined()
    const closing = controllerClosing!
    const finished = vi.fn()
    void closing.then(finished, finished)
    expect(finished).not.toHaveBeenCalled()
    gate.resolve()
    const event = await failed.promise
    expect(event.error.message).toContain('fixture generateBundle failed')
    expect(event.result).toBeDefined()
    expect(closeViteWatchResult(event.result)).toBe(closing)
    await expect(event.result.close()).resolves.toBeUndefined()
    await expect(closing).resolves.toBeUndefined()
    expect(closeBundle).toHaveBeenCalledOnce()
  }
  finally {
    gate.resolve()
    await watcher.close()
    await rm(root, { recursive: true, force: true })
  }
})
