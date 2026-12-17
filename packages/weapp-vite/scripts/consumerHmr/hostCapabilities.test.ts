import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { probeConsumerHmrHost } from './hostCapabilities.mjs'

const roots: string[] = []
const engine = 'export function dev() {} export function scan() {} export class DevEngine { renderPatch() {} }'

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function installHost(name: string, source = engine, omit?: 'experimental' | 'runtime') {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'consumer-hmr-host-')))
  roots.push(root)
  const compiler = path.join(root, 'node_modules/weapp-vite')
  const vite = path.join(compiler, 'node_modules/vite')
  const plus = name === '@voidzero-dev/vite-plus-core'
  const directory = plus ? vite : path.join(vite, 'node_modules/rolldown')
  await mkdir(directory, { recursive: true })
  await writeFile(path.join(compiler, 'package.json'), '{"name":"weapp-vite"}')
  const identity = { name, version: '8.4.0', type: 'module' }
  if (!plus) {
    await writeFile(path.join(vite, 'package.json'), JSON.stringify(identity))
  }
  const entry = plus ? './rolldown/experimental' : './experimental'
  await writeFile(path.join(directory, 'package.json'), JSON.stringify({
    ...identity,
    name: plus ? name : 'rolldown',
    exports: {
      './package.json': './package.json',
      ...(omit === 'experimental' ? {} : { [entry]: './engine.js' }),
      ...(omit === 'runtime' ? {} : { [`${entry}/runtime`]: './runtime.js' }),
    },
  }))
  await writeFile(path.join(directory, 'engine.js'), source)
  await writeFile(path.join(directory, 'runtime.js'), 'export class DevRuntime {}')
  // 顶层工具链不代表编译器宿主，Vite+ 也不能借用公开 Rolldown 补齐私有导出。
  await mkdir(path.join(root, 'node_modules/vite'))
  await writeFile(path.join(root, 'node_modules/vite/package.json'), '{"name":"unrelated-vite","version":"1.0.0"}')
  await mkdir(path.join(root, 'node_modules/rolldown'))
  await writeFile(path.join(root, 'node_modules/rolldown/package.json'), JSON.stringify({
    name: 'rolldown',
    type: 'module',
    exports: { './experimental': './engine.js', './experimental/runtime': './engine.js' },
  }))
  await writeFile(path.join(root, 'node_modules/rolldown/engine.js'), engine)
  return path.join(compiler, 'package.json')
}

it.each(['vite', '@voidzero-dev/vite-plus-core'])('uses the compiler-resolved %s independently of the wv launcher', async (name) => {
  expect(await probeConsumerHmrHost(await installHost(name))).toBeUndefined()
  expect(await probeConsumerHmrHost(await installHost(name, engine.replace('renderPatch', 'registerClient')))).toBe('renderPatch')
  expect(await probeConsumerHmrHost(await installHost(name, engine, 'experimental'))).toBe('experimental')
  expect(await probeConsumerHmrHost(await installHost(name, engine, 'runtime'))).toBe('experimental/runtime')
})

it.each(['dev', 'scan'])('requires the installed experimental %s export even with renderPatch', async (method) => {
  expect(await probeConsumerHmrHost(await installHost('vite', engine.replace(`function ${method}`, 'function absent')))).toBe('experimental')
})

it('does not pass a broken engine as an old host', async () => {
  await expect(probeConsumerHmrHost(await installHost('vite', 'throw new Error("broken engine")'))).rejects.toThrow('broken engine')
  await expect(probeConsumerHmrHost(await installHost('other'))).rejects.toThrow('Unsupported compiler host')
})
