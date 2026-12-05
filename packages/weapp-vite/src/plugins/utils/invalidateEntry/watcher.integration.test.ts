import type { CompilerContext } from '../../../context'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { afterEach, expect, it, vi } from 'vitest'
import { ensureSidecarWatcher } from './watcher'

const invalidate = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('./sidecar', () => ({ invalidateEntryForSidecar: invalidate }))

const cleanups: (() => Promise<unknown>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.reverse()) {
    await cleanup()
  }
  cleanups.length = 0
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  invalidate.mockClear()
})

const sidecarWatchModes = process.platform === 'darwin' ? [true] as const : [true, false] as const
it.each(sidecarWatchModes)('discovers existing and newly created sidecars with the default backend (polling: %s)', async (usePolling) => {
  vi.stubEnv('VITEST', '')
  vi.stubEnv('NODE_ENV', 'development')
  vi.stubEnv('WEAPP_VITE_DISABLE_SIDECAR_WATCH', '0')
  const root = await mkdtemp(path.join(os.tmpdir(), 'weapp-sidecar-'))
  cleanups.push(() => rm(root, { recursive: true, force: true }))
  const source = path.join(root, 'src')
  const nested = path.join(source, 'native')
  const output = path.join(source, 'dist')
  const modules = path.join(source, 'node_modules')
  await Promise.all([nested, output, modules].map(directory => mkdir(directory, { recursive: true })))
  const existing = path.join(nested, 'sitemap.json')
  await writeFile(existing, '{"desc":"initial"}')
  const unrelated = path.join(nested, 'unrelated.js')
  const generated = path.join(output, 'generated.json')
  const dependency = path.join(modules, 'dependency.json')
  await Promise.all([
    writeFile(unrelated, 'export {}'),
    writeFile(generated, '{}'),
    writeFile(dependency, '{}'),
  ])
  const owners = new Map<string, { close: () => Promise<void> | void }>()
  const context = {
    configService: {
      isDev: true,
      cwd: root,
      outDir: output,
      relativeCwd: (file: string) => path.relative(root, file),
      inlineConfig: { server: { watch: { usePolling, interval: 10 } } },
    },
    runtimeState: { watcher: { sidecarWatcherMap: owners } },
    moduleGraphService: { hasModule: () => false },
  } as unknown as CompilerContext
  ensureSidecarWatcher(context, source)
  cleanups.push(async () => {
    for (const owner of owners.values()) {
      await owner.close()
    }
  })
  expect(owners.size).toBe(1)
  const eventPath = (file: string) => file.replaceAll('\\', '/')
  // 初始扫描与首次写入可能竞争：重复保存直到观察到稳定的 update 通知。
  await expect.poll(async () => {
    await writeFile(existing, `{"desc":"changed-${invalidate.mock.calls.length}"}`)
    return invalidate.mock.calls.length
  }, { interval: 300, timeout: 15_000 }).toBeGreaterThan(0)
  expect(invalidate.mock.calls).toContainEqual([context, eventPath(existing), 'update', expect.objectContaining({ isActive: expect.any(Function) })])
  invalidate.mockClear()
  await Promise.all([
    writeFile(unrelated, 'export default 1'),
    writeFile(generated, '{"changed":true}'),
    writeFile(dependency, '{"changed":true}'),
  ])
  await delay(300)
  const touched = invalidate.mock.calls.map(call => String(call[1]))
  expect(touched).not.toContain(eventPath(unrelated))
  expect(touched).not.toContain(eventPath(generated))
  expect(touched).not.toContain(eventPath(dependency))
  const created = path.join(nested, 'new-page.axml')
  await writeFile(created, '<view>new native page</view>')
  await expect.poll(() => invalidate.mock.calls).toContainEqual([context, eventPath(created), 'create', expect.objectContaining({ isActive: expect.any(Function) })])
  await rm(created)
  await expect.poll(() => invalidate.mock.calls).toContainEqual([context, eventPath(created), 'delete', expect.objectContaining({ isActive: expect.any(Function) })])
}, 20_000)
