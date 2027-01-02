import type { Stats } from 'node:fs'
import type { ViteDevServer } from 'vite'
import { EventEmitter } from 'node:events'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createViteInputRegistration } from './index'

const mocks = vi.hoisted(() => ({ lstat: vi.fn(), readdir: vi.fn(), realpath: vi.fn(), stat: vi.fn() }))
vi.mock('node:fs/promises', () => mocks)

const cleanups: Array<() => Promise<void>> = []
beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
})
afterEach(async () => {
  for (const close of cleanups.splice(0)) {
    await close()
  }
  vi.useRealTimers()
})

function setup(ignored: ViteDevServer['watcher']['options']['ignored']) {
  const root = path.resolve('registration-ignore-fixture')
  const generated = path.join(root, 'generated')
  const entries = new Map([
    [root, ['entry.js', 'ignored.js', 'keep.generated.js', 'generated']],
    [generated, ['output.js']],
  ])
  const directoryStats = { isDirectory: () => true, isFile: () => false, isSymbolicLink: () => false } as Stats
  const fileStats = { isDirectory: () => false, isFile: () => true, isSymbolicLink: () => false } as Stats
  mocks.lstat.mockImplementation(async file => entries.has(file) ? directoryStats : fileStats)
  mocks.readdir.mockImplementation(async file => entries.get(file) ?? [])
  mocks.realpath.mockImplementation(async file => file)
  const watched: Record<string, string[]> = { '.': ['entry.js', 'ignored.js', 'keep.generated.js'] }
  const watcher = Object.assign(new EventEmitter(), {
    options: { cwd: root, ignored },
    getWatched: () => watched,
  })
  const server = { watcher, config: { root, server: { watch: watcher.options }, experimental: {} } } as unknown as ViteDevServer
  return { root, generated, watched, watcher, server }
}

async function expectRegistered(server: ViteDevServer) {
  const registration = createViteInputRegistration(server, [server.config.root])
  cleanups.push(registration.close)
  let state: string | undefined
  void registration.ready.then(value => state = value)
  await vi.advanceTimersByTimeAsync(0)
  expect(state).toBe('registered')
  expect(server.watcher.listenerCount('error')).toBe(0)
}

it('does not wait for an absolute ignored directory when the watcher uses cwd', async () => {
  const root = path.resolve('registration-ignore-fixture')
  const { server, generated } = setup(path.join(root, 'generated'))
  await expectRegistered(server)
  expect(mocks.readdir).not.toHaveBeenCalledWith(generated)
})

it('passes absolute paths and stats to ignored callbacks when the watcher uses cwd', async () => {
  const root = path.resolve('registration-ignore-fixture')
  const expectedGenerated = path.join(root, 'generated').replaceAll('\\', '/')
  const ignored = vi.fn((file: string, stats?: Stats) => file === expectedGenerated && stats?.isDirectory() === true)
  const { server, generated } = setup(ignored)
  await expectRegistered(server)
  expect(ignored).toHaveBeenCalledWith(expectedGenerated, expect.objectContaining({ isDirectory: expect.any(Function) }))
  expect(mocks.readdir).not.toHaveBeenCalledWith(generated)
})

it('normalizes negative text with cwd before interpreting ignored rules', async () => {
  const { server, watched } = setup(['**/*.js', '!**/keep.generated.js'])
  watched['.'] = []
  await expectRegistered(server)
})

it('only resolves directly matched inputs before searching unrelated watched paths for aliases', async () => {
  const { root, watched, server } = setup('**/generated/**')
  watched['.']!.unshift('unrelated.js')
  await expectRegistered(server)
  expect(mocks.realpath).not.toHaveBeenCalledWith(path.join(root, 'unrelated.js'))
})

it('checks physical identities in bounded groups and falls back to a differently named link', async () => {
  const { root, watched, server } = setup('**/generated/**')
  const files = Array.from({ length: 80 }, (_, i) => `input-${i}.js`)
  mocks.readdir.mockResolvedValue(files)
  watched['.'] = [...files, 'alias.js']
  const first = path.join(root, files[0]!)
  let seen = false
  let running = 0
  let peak = 0
  mocks.realpath.mockImplementation(async (file: string) => {
    peak = Math.max(peak, ++running)
    await Promise.resolve()
    running--
    if (file === first) {
      if (seen) {
        return `${first}.new`
      }
      seen = true
    }
    return file === path.join(root, 'alias.js') ? first : file
  })
  await expectRegistered(server)
  expect(peak).toBeGreaterThan(1)
  expect(peak).toBeLessThanOrEqual(32)
  expect(mocks.realpath).toHaveBeenCalledWith(path.join(root, 'alias.js'))
})
