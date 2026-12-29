import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { afterEach, expect, it } from 'vitest'
import { loadHostRolldown, loadHostRolldownBuild, resolveHostRolldownRuntime, resolveViteHost } from './engine'

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function hostFixture(kind: 'vite' | 'vite-plus', source = 'export function dev() {} export function scan() {} export function rolldown() {}') {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'vite-host-engine-')))
  roots.push(root)
  const host = path.join(root, 'node_modules/vite')
  await mkdir(host, { recursive: true })
  const bundled = kind === 'vite-plus'
  await writeFile(path.join(host, 'package.json'), JSON.stringify({
    name: bundled ? '@voidzero-dev/vite-plus-core' : 'vite',
    version: bundled ? '1.0.0' : '8.3.1',
    type: 'module',
    exports: { './package.json': './package.json', ...(bundled ? { './rolldown/experimental': './engine.js', './rolldown/experimental/runtime': './runtime.js', './rolldown': './engine.js' } : {}) },
  }))
  const engine = bundled ? path.join(host, 'engine.js') : path.join(host, 'node_modules/rolldown/engine.js')
  if (!bundled) {
    await mkdir(path.dirname(engine), { recursive: true })
    await writeFile(path.join(path.dirname(engine), 'package.json'), JSON.stringify({
      name: 'rolldown',
      version: '1.2.11',
      type: 'module',
      exports: { '.': './engine.js', './experimental': './engine.js', './experimental/runtime': './runtime.js' },
    }))
  }
  await writeFile(engine, source)
  await writeFile(path.join(path.dirname(engine), 'runtime.js'), `export const host = ${JSON.stringify(kind)}`)
  return { importer: path.join(root, 'consumer.mjs'), engine, host }
}

it.each(['vite', 'vite-plus'] as const)('loads the exact %s engine module without requiring a flat dependency layout', async (kind) => {
  const { importer, engine } = await hostFixture(kind)
  const identity = resolveViteHost(importer)
  expect(identity.kind).toBe(kind)
  expect(identity.experimentalPath).toBe(engine)
  expect(resolveHostRolldownRuntime(importer)).toBe(path.join(path.dirname(engine), 'runtime.js'))
  expect(await loadHostRolldown(importer)).toBe(await import(pathToFileURL(engine).href))
  expect(await loadHostRolldownBuild(importer)).toBe(await import(pathToFileURL(engine).href))
})

it.each(['vite', 'vite-plus'] as const)('uses the %s CLI engine for plugins, runtime and output even with a separate workspace Vite', async (kind) => {
  const { engine, host } = await hostFixture(kind)
  const { importer, engine: workspaceEngine } = await hostFixture('vite')
  const cli = path.join(host, kind === 'vite' ? 'bin/vite.js' : 'dist/vite/bin/vite.js')
  await mkdir(path.dirname(cli), { recursive: true })
  await writeFile(cli, '')
  const original = process.argv
  try {
    process.argv = [process.execPath, cli, 'dev']
    const expected = await import(pathToFileURL(engine).href)
    expect(await loadHostRolldown()).toBe(expected)
    expect(await loadHostRolldownBuild()).toBe(expected)
    expect(resolveHostRolldownRuntime()).toBe(path.join(path.dirname(engine), 'runtime.js'))
    expect(resolveViteHost(importer).experimentalPath).toBe(workspaceEngine)
  }
  finally {
    process.argv = original
  }
})

it('respects the nearest package boundary and surfaces invalid CLI manifests', async () => {
  const { host } = await hostFixture('vite-plus')
  const nested = path.join(host, 'nested')
  const cli = path.join(nested, 'bin/vite.js')
  await mkdir(path.dirname(cli), { recursive: true })
  await writeFile(cli, '')
  const manifest = path.join(nested, 'package.json')
  const original = process.argv
  const fallback = resolveViteHost()
  try {
    process.argv = [process.execPath, cli]
    await writeFile(manifest, JSON.stringify({ name: 'unrelated', version: '1.0.0' }))
    expect(resolveViteHost()).toEqual(fallback)
    await writeFile(manifest, '{')
    expect(() => resolveViteHost()).toThrow(SyntaxError)
  }
  finally {
    process.argv = original
  }
})

it.each(['vite', 'vite-plus'] as const)('keeps the %s classic writer usable without the experimental entry', async (kind) => {
  const { importer, engine } = await hostFixture(kind)
  const directory = path.dirname(engine)
  const writer = path.join(directory, 'writer.js')
  await writeFile(writer, 'export function rolldown() { return "host-writer" }')
  const plus = kind === 'vite-plus'
  await writeFile(path.join(directory, 'package.json'), JSON.stringify({
    name: plus ? '@voidzero-dev/vite-plus-core' : 'rolldown',
    version: '1.0.0',
    type: 'module',
    exports: plus ? { './package.json': './package.json', './rolldown': './writer.js' } : { '.': './writer.js' },
  }))
  await expect(loadHostRolldown(importer)).rejects.toThrow()
  expect(await loadHostRolldownBuild(importer)).toBe(await import(pathToFileURL(writer).href))
})

it('reports missing host capabilities instead of silently loading the library engine', async () => {
  const { importer } = await hostFixture('vite-plus', 'export const scan = 1')
  await expect(loadHostRolldown(importer)).rejects.toThrow('vite-plus@1.0.0')
})
