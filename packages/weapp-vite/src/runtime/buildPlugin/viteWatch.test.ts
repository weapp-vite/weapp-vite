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
  const failure = new Error('fixture closeBundle failure')
  const closeBundle = vi.fn(async () => {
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
    await vi.waitFor(() => expect(info.mock.calls.some(([line]) => line.includes('built in'))).toBe(true))
    expect(closeBundle).toHaveBeenCalledOnce()
    expect(observedClose).not.toHaveBeenCalled()
    expect(end).not.toHaveBeenCalled()
    gate.resolve()
    await ended.promise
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
