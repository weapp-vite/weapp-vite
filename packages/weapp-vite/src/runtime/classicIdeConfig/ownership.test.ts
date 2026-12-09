import fsNative from 'node:fs/promises'
import os from 'node:os'
import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'
import { afterEach, expect, it, vi } from 'vitest'
import { installIdeAssetWatch } from '../statefulHmr/assetWatch'
import { ClassicIdeConfigOwner } from './index'
import { classicIdeConfigLeasePath, ideAssetWatchLeasePath } from './leases'

const cleanup: Array<() => Promise<unknown>> = []
afterEach(async () => {
  vi.restoreAllMocks()
  for (const close of cleanup.splice(0).reverse()) {
    await close().catch(() => {})
  }
})

async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-mode-ownership-'))
  cleanup.push(() => fs.remove(root))
  const configPath = path.join(root, 'project.private.config.json')
  const original = '{ "setting": { "compileHotReLoad": true }, "watchOptions": { "ignore": ["user/**"] } }\r\n'
  await fs.writeFile(configPath, original)
  const classic = new ClassicIdeConfigOwner()
  cleanup.push(() => classic.close())
  return { configPath, outDir: path.join(root, 'dist'), original, classic }
}

it('rejects classic acquisition while an asset owner remains live without changing its bytes', async () => {
  const { classic, original, ...options } = await fixture()
  const restore = await installIdeAssetWatch(options)
  cleanup.push(restore)
  const installed = await fs.readFile(options.configPath, 'utf8')
  const failure = await classic.activate(options.configPath).catch((error: unknown) => error)
  expect(failure).toBeInstanceOf(Error)
  expect(await fs.readFile(options.configPath, 'utf8')).toBe(installed)
  await expect(classic.close()).rejects.toBe(failure)
  await restore()
  expect(await fs.readFile(options.configPath, 'utf8')).toBe(original)
})

it('rejects stateful acquisition while classic owns the configuration', async () => {
  const { classic, original, ...options } = await fixture()
  await classic.activate(options.configPath)
  const installed = await fs.readFile(options.configPath, 'utf8')
  await expect(installIdeAssetWatch(options)).rejects.toThrow('其他 owner')
  expect(await fs.readFile(options.configPath, 'utf8')).toBe(installed)
  expect(await fs.pathExists(ideAssetWatchLeasePath(options.configPath))).toBe(false)
  await classic.close()
  expect(await fs.readFile(options.configPath, 'utf8')).toBe(original)
})

it('serializes classic and asset acquisition: only one owner publishes and restores the original', async () => {
  const { classic, original, ...options } = await fixture()
  const rename = vi.spyOn(fsNative, 'rename')
  const [classicResult, assetResult] = await Promise.allSettled([classic.activate(options.configPath), installIdeAssetWatch(options)])
  expect([classicResult.status, assetResult.status].sort()).toEqual(['fulfilled', 'rejected'])
  expect(rename.mock.calls.filter(([, target]) => target === options.configPath)).toHaveLength(1)
  expect(await fs.pathExists(classicIdeConfigLeasePath(options.configPath))).toBe(classicResult.status === 'fulfilled')
  expect(await fs.pathExists(ideAssetWatchLeasePath(options.configPath))).toBe(assetResult.status === 'fulfilled')
  if (assetResult.status === 'fulfilled') {
    await assetResult.value()
  }
  else {
    await classic.close()
  }
  expect(await fs.readFile(options.configPath, 'utf8')).toBe(original)
})
