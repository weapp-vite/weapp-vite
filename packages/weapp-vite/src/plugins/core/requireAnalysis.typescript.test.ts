import type { CorePluginState } from './helpers'
import { Buffer } from 'node:buffer'
import os from 'node:os'
import path from 'pathe'
import { parseAst } from 'rolldown/parseAst'
import { describe, expect, it, vi } from 'vitest'
import { createRequireAnalysisPlugin } from './requireAnalysis'

function createAnalysis() {
  const root = path.join(os.tmpdir(), 'weapp-vite-require-analysis', 'src')
  const relativePath = (id: string) => path.relative(root, id)
  const state = {
    ctx: {
      configService: {
        platform: 'weapp',
        relativeAbsoluteSrcRoot: relativePath,
        relativeOutputPath: relativePath,
        weappViteConfig: { chunks: { dynamicImports: 'native' } },
      },
      scanService: {
        subPackageMap: new Map([['feature', {}]]),
        independentSubPackageMap: new Map(),
      },
    },
    requireAsyncEmittedChunks: new Set(),
  } as unknown as CorePluginState
  const transform = createRequireAnalysisPlugin(state).transform!
  const handler = typeof transform === 'function' ? transform : transform.handler
  const parse = vi.fn(parseAst)
  const resolve = vi.fn(async (id: string) => ({ id }))
  return { root, handler, parse, resolve }
}

describe('require analysis before native TypeScript transforms', () => {
  it.each(['ts', undefined] as const)('parses raw TypeScript with module type %s when require analysis is needed', async (moduleType) => {
    const { root, handler, parse, resolve } = createAnalysis()
    const code = `
interface NavigationTrace { events: string[] }
const trace = { events: ['require'] } as NavigationTrace
const increment = (delta: number) => delta + trace.events.length
export { increment }
`
    const result = await handler.call(
      { parse, resolve } as any,
      code,
      path.join(root, 'page.ts'),
      moduleType ? { moduleType } as any : undefined,
    )

    expect(parse).toHaveBeenCalledWith(code, { lang: 'ts' })
    expect(result).toMatchObject({ code, ast: parse.mock.results[0]!.value, meta: { requireAsyncDependencies: [] } })
    expect(resolve).not.toHaveBeenCalled()
  })

  it('preserves async require, callback require and native import rewrites in raw TypeScript', async () => {
    const { root, handler, parse, resolve } = createAnalysis()
    const code = `
interface NavigationTrace { events: string[] }
const onLoaded = (value: NavigationTrace) => value.events.length
const promise: Promise<NavigationTrace> = require.async('./feature/async.ts')
require('./feature/callback.ts', onLoaded, console.error)
const nativeModule = import('./feature/native.ts')
`
    const result = await handler.call(
      { parse, resolve } as any,
      code,
      path.join(root, 'page.ts'),
      { moduleType: 'ts' } as any,
    )
    const marker = (file: string) => `__weapp_vite_require_async_target__${Buffer.from(file).toString('base64url')}`

    expect(parse).toHaveBeenCalledWith(code, { lang: 'ts' })
    expect(result).toMatchObject({
      code: expect.stringContaining(`const promise: Promise<NavigationTrace> = require.async(${JSON.stringify(marker('feature/async.js'))})`),
      meta: {
        requireAsyncDependencies: [
          { id: path.join(root, 'feature/async.ts'), fileName: 'feature/async.js' },
          { id: path.join(root, 'feature/callback.ts'), fileName: 'feature/callback.js' },
          { id: path.join(root, 'feature/native.ts'), fileName: 'feature/native.js' },
        ],
      },
    })
    expect(result).toMatchObject({ code: expect.stringContaining(`void require.async(${JSON.stringify(marker('feature/callback.js'))}).then(onLoaded, console.error)`) })
    expect(result).toMatchObject({ code: expect.stringContaining(`const nativeModule = require.async(${JSON.stringify(marker('feature/native.js'))})`) })
    expect(result).not.toHaveProperty('ast')
  })

  it.each(['raw', 'url', 'inline', 'type=style'])('preserves a resource import with ?%s across subpackages', async (query) => {
    const { root, handler, parse, resolve } = createAnalysis()
    const code = `export const load = () => import('./feature/data.js?${query}')`
    const result = await Reflect.apply(handler, { parse, resolve }, [code, path.join(root, 'loader.mts'), { moduleType: 'ts' }])
    expect(result).toMatchObject({ code, meta: { requireAsyncDependencies: [] } })
  })

  it('preserves a resource query added by the resolver', async () => {
    const { root, handler, parse, resolve } = createAnalysis()
    resolve.mockImplementationOnce(async id => ({ id: `${id}?raw` }))
    const code = `export const load = () => import('./feature/data.js')`
    const result = await Reflect.apply(handler, { parse, resolve }, [code, path.join(root, 'loader.mts'), { moduleType: 'ts' }])
    expect(result).toMatchObject({ code, meta: { requireAsyncDependencies: [] } })
  })

  it('uses the transformed module language even when its filename still ends in .ts', async () => {
    const { root, handler, parse, resolve } = createAnalysis()
    const code = 'export const value = "require"'
    const result = await handler.call(
      { parse, resolve } as any,
      code,
      path.join(root, 'page.ts'),
      { moduleType: 'js' } as any,
    )

    expect(parse).toHaveBeenCalledWith(code, { lang: 'js' })
    expect(result).toMatchObject({ code, ast: parse.mock.results[0]!.value })
  })

  it.each([
    'export const value = 42',
    'export const props = { value: { required: true }, requirements: [], requires: [] }',
    'export const prerequire = () => true',
    String.raw`import "\u0000weapp-vite:vue-style:page.vue?type=style"`,
    String.raw`export const label = "\u6d4b\u8bd5"`,
  ])('skips AST parsing for unrelated identifiers in %s', async (code) => {
    const { root, handler, parse, resolve } = createAnalysis()
    const result = await handler.call(
      { parse, resolve } as any,
      code,
      path.join(root, 'page.ts'),
      { moduleType: 'ts' } as any,
    )

    expect(parse).not.toHaveBeenCalled()
    expect(resolve).not.toHaveBeenCalled()
    expect(result).toEqual({
      code,
      map: null,
      meta: { requireAsyncDependencies: [] },
    })
  })

  it.each([
    'import /* webpackChunkName: "feature" */ ',
    'require /* lazy */ .async',
    'import // lazy\n',
    'import /* first */ /* second */ // lazy\u2028',
    String.raw`r\u0065quire.async`,
    String.raw`\u0072\u0065\u0071\u0075\u0069\u0072\u0065.async`,
    String.raw`requ\u{000069}re.async`,
  ])('keeps the async dependency for %s', async (callee) => {
    const { root, handler, parse, resolve } = createAnalysis()
    const code = `const nativeModule = ${callee}('./feature/native.ts')`
    const result = await handler.call(
      { parse, resolve } as any,
      code,
      path.join(root, 'page.ts'),
      { moduleType: 'ts' } as any,
    )
    const marker = (file: string) => `__weapp_vite_require_async_target__${Buffer.from(file).toString('base64url')}`

    expect(parse).toHaveBeenCalledWith(code, { lang: 'ts' })
    expect(resolve).toHaveBeenCalledWith(path.join(root, 'feature/native.ts'), path.join(root, 'page.ts'))
    const emitted = callee.startsWith('import') ? 'require.async' : callee
    expect(result).toMatchObject({
      code: expect.stringContaining(`const nativeModule = ${emitted}(${JSON.stringify(marker('feature/native.js'))})`),
      meta: {
        requireAsyncDependencies: [
          { id: path.join(root, 'feature/native.ts'), fileName: 'feature/native.js' },
        ],
      },
    })
  })

  it.each([
    ['page.vue', 'js', 'const mod = import("./feature/native.ts")'],
    ['loader.mts', 'ts', 'const mod: Promise<unknown> = import("./feature/native.ts")'],
    ['loader.cts', 'ts', 'const mod: Promise<unknown> = import("./feature/native.ts")'],
    ['loader.mjs', 'js', 'const mod = import("./feature/native.ts")'],
    ['loader.cjs', 'js', 'const mod = import("./feature/native.ts")'],
    ['view.tsx', 'tsx', 'const el = <view />; const mod = import("./feature/native.ts")'],
    ['view.jsx', 'jsx', 'const el = <view />; const mod = import("./feature/native.ts")'],
    ['page.vue?t=123', 'js', 'const mod = import("./feature/native.ts")'],
  ] as const)('matches filter and infers lang for %s', async (file, expectedLang, code) => {
    const { root, parse, resolve } = createAnalysis()
    const plugin = createRequireAnalysisPlugin({
      ctx: {
        configService: {
          platform: 'weapp',
          relativeAbsoluteSrcRoot: (id: string) => path.relative(root, id),
          relativeOutputPath: (id: string) => path.relative(root, id),
          weappViteConfig: { chunks: { dynamicImports: 'native' } },
        },
        scanService: {
          subPackageMap: new Map([['feature', {}]]),
          independentSubPackageMap: new Map(),
        },
      },
      requireAsyncEmittedChunks: new Set(),
    } as unknown as CorePluginState)
    const transform = plugin.transform as { filter?: { id?: RegExp }, handler: (...args: any[]) => Promise<any> }
    const fullId = path.join(root, file)
    expect(transform.filter?.id?.test(fullId)).toBe(true)

    const result = await transform.handler.call({ parse, resolve }, code, fullId, undefined)
    const marker = `__weapp_vite_require_async_target__${Buffer.from('feature/native.js').toString('base64url')}`
    expect(parse).toHaveBeenCalledWith(code, { lang: expectedLang })
    expect(result).toMatchObject({
      code: expect.stringContaining(`require.async(${JSON.stringify(marker)})`),
      meta: {
        requireAsyncDependencies: [
          { id: path.join(root, 'feature/native.ts'), fileName: 'feature/native.js' },
        ],
      },
    })
  })

  it.each([
    '\0weapp-vite:vue-style:%2Fproject%2Fsrc%2Fpage.vue?weapp-vite-vue&type=style&index=0&lang.css',
    'page.vue?weapp-vite-vue&type=style&index=0&lang.css',
    'page.vue?weapp-vite-vue&type=template&index=0',
    'page.ts?raw',
  ])('skips virtual and non-script sub-requests for %s', async (suffix) => {
    const { root, handler, parse, resolve } = createAnalysis()
    const id = suffix.startsWith('\0') ? suffix : path.join(root, suffix)
    const result = await handler.call(
      { parse, resolve } as any,
      '.page { content: "require"; }',
      id,
      undefined,
    )

    expect(result).toBeNull()
    expect(parse).not.toHaveBeenCalled()
    expect(resolve).not.toHaveBeenCalled()
  })
})
