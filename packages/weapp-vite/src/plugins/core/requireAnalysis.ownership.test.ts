import type { CorePluginState } from './helpers'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'pathe'
import { rolldown } from 'rolldown'
import { build as viteBuild } from 'vite'
import { expect, it } from 'vitest'
import { getNativeAsyncImporters } from '../../moduleGraph/nativeAsync'
import { resetTakeImportRegistry, resolveSharedChunkName } from '../../runtime/chunkStrategy'
import { createRequireAnalysisPlugin } from './requireAnalysis'

it('keeps cached async importers on an unrelated watch edit and retires only removed edges', async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'native-watch-')))
  const relative = (id: string) => path.relative(root, id)
  const state = {
    ctx: {
      configService: { relativeOutputPath: relative, relativeAbsoluteSrcRoot: relative, platform: 'weapp' },
      scanService: { subPackageMap: new Map() },
    },
    requireAsyncEmittedChunks: new Set<string>(),
  } as unknown as CorePluginState
  const page = path.join(root, 'page.js')
  const bridge = path.join(root, 'bridge.js')
  const lazy = path.join(root, 'lazy.js')
  const source = 'export const load = () => require.async("./lazy.js")'
  await writeFile(page, 'import { load } from "./bridge.js"; globalThis.open = load')
  await writeFile(bridge, source)
  await writeFile(lazy, 'export const value = "lazy-content"')
  const watcher = await viteBuild({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [createRequireAnalysisPlugin(state)],
    build: {
      minify: false,
      watch: { chokidar: { usePolling: true, interval: 50 } },
      rolldownOptions: { input: page, output: { entryFileNames: 'page.js', format: 'cjs' } },
    },
  })
  if (!('on' in watcher)) {
    throw new Error('Expected a watch build')
  }
  const readPage = () => readFile(path.join(root, 'dist/page.js'), 'utf8')
  try {
    await expect.poll(readPage).toContain('require.async(')
    await writeFile(page, 'import { load } from "./bridge.js"; globalThis.update = load')
    await expect.poll(readPage).toContain('globalThis.update')
    expect(getNativeAsyncImporters(state, lazy)).toEqual(new Set([bridge]))
    await writeFile(bridge, 'export const load = () => "removed"')
    await expect.poll(readPage).toContain('removed')
    expect(getNativeAsyncImporters(state, lazy)).toBeUndefined()
    await writeFile(bridge, source)
    await expect.poll(readPage).toContain('require.async(')
    expect(getNativeAsyncImporters(state, lazy)).toEqual(new Set([bridge]))
  }
  finally {
    await watcher.close()
    await rm(root, { recursive: true, force: true })
  }
}, 20_000)

it.each(['duplicate', 'hoist'] as const)('keeps a native main entry accessible when its static users are in one subpackage (%s)', async (strategy) => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'native-owner-')))
  const relative = (id: string) => path.relative(root, id)
  const state = {
    ctx: {
      configService: { relativeOutputPath: relative, relativeAbsoluteSrcRoot: relative, platform: 'weapp', isDev: true },
      scanService: { subPackageMap: new Map([['a', {}], ['b', {}]]) },
    },
    requireAsyncEmittedChunks: new Set<string>(),
  } as unknown as CorePluginState
  const plugin = createRequireAnalysisPlugin(state)
  const sources = {
    'a/first': `import { value } from '../lazy.js'; export const one = value()`,
    'a/second': `import { value } from '../lazy.js'; export const two = value()`,
    'b/page': `export const load = () => require.async('../lazy.js')`,
    'home': `export const load = () => require.async('./lazy.js')`,
    'lazy': `export function value() { return 'native-owner' }`,
  }
  const target = path.join(root, 'lazy.js')
  const inputs = ['a/first', 'a/second', 'b/page', 'home']
  try {
    for (const [id, code] of Object.entries(sources)) {
      const file = path.join(root, `${id}.js`)
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, code)
    }
    const build = async () => {
      resetTakeImportRegistry({ preserveSharedChunkNameCache: true })
      const bundle = await rolldown({
        input: Object.fromEntries(inputs.map(id => [id, path.join(root, `${id}.js`)])),
        plugins: [plugin],
      })
      try {
        const { output } = await bundle.generate({
          format: 'cjs',
          chunkFileNames: '[name].js',
          codeSplitting: {
            groups: [{
              debugName: 'native-shared',
              name: (id, ctx) => resolveSharedChunkName({ id, ctx, relativeAbsoluteSrcRoot: relative, subPackageRoots: ['a', 'b'], strategy }),
            }],
          },
        })
        return output.filter(file => file.type === 'chunk')
      }
      finally {
        await bundle.close()
      }
    }
    const chunks = await build()
    const lazy = chunks.find(chunk => chunk.fileName === 'lazy.js')
    expect(lazy).toBeDefined()
    expect(lazy!.imports.some(file => file.startsWith('a/'))).toBe(false)
    expect(chunks.find(chunk => chunk.fileName === 'home.js')?.code).toContain('require.async("./lazy.js")')
    expect(getNativeAsyncImporters(state, target)).toEqual(new Set([path.join(root, 'b/page.js'), path.join(root, 'home.js')]))
    for (const id of ['home', 'b/page']) {
      await writeFile(path.join(root, `${id}.js`), 'export const load = false')
    }
    const next = await build()
    expect(getNativeAsyncImporters(state, target)).toBeUndefined()
    expect(next.find(chunk => chunk.moduleIds.some(id => id.replaceAll('\\', '/') === target))?.fileName).toBe('a/common.js')
  }
  finally {
    resetTakeImportRegistry()
    await rm(root, { recursive: true, force: true })
  }
})
