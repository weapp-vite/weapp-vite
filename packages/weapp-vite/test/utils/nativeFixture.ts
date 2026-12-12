import type { MiniProgramNetworkDefaults } from '@wevu/web-apis'
import type { OutputAsset, OutputBundle, OutputChunk } from 'rolldown'
import type { WeappAppPreludeMode, WeappInjectWebRuntimeGlobalsTarget } from '../../src/types'
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { vi } from 'vitest'
import { WEB_RUNTIME_INJECT_RESOLVED_ID } from '../../src/runtime/config/internal/injectRequestGlobals/nativeInject'
import { createTestCompilerContext } from '../utils'

export interface FixtureSubPackage {
  root: string
  pages?: string[]
  independent?: boolean
  source?: string
}

export interface FixtureOptions {
  independent?: boolean
  appSource?: string
  ancestorVendor?: boolean
  autoVendorFetch?: boolean
  autoWebRuntime?: boolean
  appPreludeMode?: WeappAppPreludeMode
  appPreludeSource?: string
  axios?: boolean
  compilerPlugins?: import('../../src/types/compilerPlugin').WeappCompilerPlugin[]
  emittedAssets?: Record<string, string> | ((bundle: OutputBundle) => Record<string, string>)
  es5?: boolean
  external?: string[]
  /** 额外写入项目根的源文件（相对项目根）。 */
  extraFiles?: Record<string, string>
  /** 额外分包；`normalSubPackage`/`independent` 之外的多分包场景。 */
  extraSubPackages?: FixtureSubPackage[]
  inject?: Record<string, string | [string, string]>
  injectWeapi?: boolean | { enabled?: boolean, replaceWx?: boolean, globalName?: string }
  globalTargets?: WeappInjectWebRuntimeGlobalsTarget[]
  lazyVendor?: boolean
  networkDefaults?: MiniProgramNetworkDefaults
  npmMainPackageDependencies?: string[]
  normalSubPackage?: boolean
  /** 名称到 ESM 源码的映射，用于构造任意第三方 vendor。 */
  packages?: Record<string, string>
  pageSource?: string
  sourceMap?: boolean | 'inline'
  stableVendor?: boolean
  /** `pkg` 分包内的页面列表，默认单页。 */
  subPackagePages?: string[]
  subPackagePageSource?: string
  subPackagePlatformVendor?: boolean
  subPackageVendorSource?: string
  /** 分包共享 chunk 策略；用于覆盖产物后处理与共享复制策略的组合。 */
  sharedStrategy?: 'hoist' | 'duplicate'
  targets?: WeappInjectWebRuntimeGlobalsTarget[]
  vue?: boolean
  webRuntimeEnabled?: boolean
  webRuntimeScope?: 'app-prelude' | 'top-level'
}

export type NativeChunk = Pick<OutputChunk, 'fileName' | 'moduleIds' | 'imports'>

export const streamPageSource = `import { probe, ready } from 'eventsource-parser/stream';
  globalThis.autoStreamProbe = probe;
  Page({ data: { ready } });`

export async function writeFixture(root: string, options: FixtureOptions = {}) {
  const { ancestorVendor, autoVendorFetch, external, independent, appSource, appPreludeMode, appPreludeSource, axios, extraFiles, extraSubPackages = [], lazyVendor, normalSubPackage, packages, pageSource, stableVendor, subPackagePages, subPackagePageSource, subPackagePlatformVendor, subPackageVendorSource, vue } = options
  const declaredSubPackages = [
    ...(independent || normalSubPackage
      ? [{
          root: 'pkg',
          pages: subPackagePages ?? ['pages/index/index'],
          ...(independent ? { independent: true } : {}),
          source: subPackagePageSource ?? streamPageSource,
        }]
      : []),
    ...extraSubPackages.map(subPackage => ({
      root: subPackage.root,
      pages: subPackage.pages ?? ['pages/index/index'],
      ...(subPackage.independent ? { independent: true } : {}),
      source: subPackage.source ?? subPackagePageSource ?? streamPageSource,
    })),
  ]
  const hasSubPackage = declaredSubPackages.length > 0
  const files = {
    'package.json': JSON.stringify({
      name: 'stream-global-order-fixture',
      private: true,
      dependencies: {
        'eventsource-parser': '*',
        ...(ancestorVendor ? { 'ancestor-vendor': '*' } : {}),
        ...(axios ? { axios: '*' } : {}),
        ...(stableVendor ? { 'acme-runtime': '*' } : {}),
        ...(lazyVendor ? { 'lazy-shared': '*' } : {}),
        ...(subPackagePlatformVendor ? { 'wx-probe': '*' } : {}),
        ...Object.fromEntries((external ?? []).map(dependency => [dependency, '*'])),
        ...Object.fromEntries(Object.keys(packages ?? {}).map(name => [name, '*'])),
      },
    }),
    'project.config.json': JSON.stringify({ appid: 'wxb3d842a4a7e3440d', compileType: 'miniprogram', miniprogramRoot: 'dist/', srcMiniprogramRoot: 'src/' }),
    'src/app.ts': appSource ?? 'App({})',
    ...(appPreludeMode
      ? {
          'src/app.prelude.ts': appPreludeSource ?? `globalThis.__nativePreludeFetchType = typeof fetch;
            globalThis.__nativePreludeUrl = new URL('https://example.com/a/../b').pathname;`,
        }
      : {}),
    'src/app.json': JSON.stringify({
      pages: ['pages/index/index'],
      ...(hasSubPackage
        ? {
            subPackages: declaredSubPackages.map(({ root, pages, independent: isIndependent }) => ({
              root,
              pages,
              ...(isIndependent ? { independent: true } : {}),
            })),
          }
        : {}),
    }),
    [`src/pages/index/index.${vue ? 'vue' : 'ts'}`]: pageSource ?? streamPageSource,
    'src/pages/index/index.json': '{}',
    'src/pages/index/index.wxml': '<view>{{ready}}</view>',
    'node_modules/eventsource-parser/package.json': JSON.stringify({
      name: 'eventsource-parser',
      version: '0.0.0',
      type: 'module',
      exports: autoVendorFetch
        ? { '.': './dist/index-abcdef.js', './stream': './stream.js' }
        : { './stream': './stream.js' },
    }),
    // 模拟第三方模块真实执行边界，不能让业务页先显式调用 installer 掩盖顺序问题。
    'node_modules/eventsource-parser/stream.js': `export class ParserStream extends TransformStream {}
      export const probe = new ParserStream();
      export const ready = probe instanceof ParserStream;`,
    ...(autoVendorFetch
      ? {
          // 模块初始化阶段直接读取自由变量 fetch；哈希入口触发 vendor chunk 拆分与下沉。
          'node_modules/eventsource-parser/dist/index-abcdef.js': `export const vendorProbe = typeof fetch`,
        }
      : {}),
    ...Object.fromEntries(Object.entries(packages ?? {}).flatMap(([name, source]) => [
      // 带哈希 dist 入口才会进入稳定 vendor 分组，与仓库真实第三方包一致。
      [`node_modules/${name}/package.json`, JSON.stringify({ name, version: '0.0.0', type: 'module', exports: './dist/index-abcdef.js' })],
      [`node_modules/${name}/dist/index-abcdef.js`, source],
    ])),
    ...(axios
      ? {
          'node_modules/axios/package.json': JSON.stringify({ name: 'axios', version: '0.0.0', type: 'module', exports: './index.js' }),
          'node_modules/axios/index.js': `const globalObject = globalThis
            export function axios() {}
            axios.Axios = function Axios() {}
            axios.defaults = { env: {
              get fetch() { return globalObject['fetch'] },
              get Request() { return globalObject['Request'] },
              get Response() { return globalObject['Response'] },
            } }
            export const probe = () => fetch()
            export default axios`,
        }
      : {}),
    ...(stableVendor
      ? {
          'node_modules/acme-runtime/package.json': JSON.stringify({ name: 'acme-runtime', version: '0.0.0', type: 'module', exports: './dist/index-abcdef.js' }),
          'node_modules/acme-runtime/dist/index-abcdef.js': subPackageVendorSource ?? `export const acmeProbe = 'acme-runtime'`,
        }
      : {}),
    ...(lazyVendor
      ? {
          'node_modules/lazy-shared/package.json': JSON.stringify({ name: 'lazy-shared', version: '0.0.0', type: 'module', exports: './dist/index-abcdef.js' }),
          'node_modules/lazy-shared/dist/index-abcdef.js': `export const sharedProbe = 'lazy-shared'`,
        }
      : {}),
    ...(subPackagePlatformVendor
      ? {
          'node_modules/wx-probe/package.json': JSON.stringify({ name: 'wx-probe', version: '0.0.0', main: './dist/index-abcdef.js' }),
          'node_modules/wx-probe/dist/index-abcdef.js': `exports.platform = wx.getSystemInfoSync().platform`,
        }
      : {}),
    ...Object.fromEntries(declaredSubPackages.flatMap(({ root, pages, source }) => pages.flatMap((page) => {
      const base = `src/${root}/${page}`
      return [
        [`${base}.ts`, source],
        [`${base}.json`, '{}'],
        [`${base}.wxml`, '<view>{{ready}}</view>'],
      ]
    }))),
    ...(extraFiles ?? {}),
  }
  for (const [file, source] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true })
    await writeFile(path.join(root, file), source)
  }
  if (ancestorVendor) {
    // 依赖位于项目目录之上的祖先 node_modules，模拟 mono-repo 里共享 vendor；
    // 使用带哈希的 dist 入口触发 vendor chunk 拆分，才能观察到发布出的 `.map`。
    const ancestorRoot = path.resolve(root, '../../node_modules/ancestor-vendor')
    await mkdir(path.join(ancestorRoot, 'dist'), { recursive: true })
    await writeFile(path.join(ancestorRoot, 'package.json'), JSON.stringify({ name: 'ancestor-vendor', version: '0.0.0', type: 'module', exports: './dist/index-abcdef.js' }))
    await writeFile(path.join(ancestorRoot, 'dist', 'index-abcdef.js'), `export const ancestorProbe = 'ancestor-vendor'`)
  }
}

export function execute(files: Map<string, string>, pages = ['pages/index/index.js'], globals: Record<string, unknown> = {}) {
  const Page = vi.fn()
  const Component = vi.fn()
  const context = vm.createContext({
    App: vi.fn(),
    Page,
    Component,
    Behavior: (definition: unknown) => definition,
    wx: {},
    console: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
    setTimeout,
    clearTimeout,
    ...globals,
  })
  const cache = new Map<string, { exports: unknown }>()
  const loaded = new Set<string>()
  // 与小程序 require 一致：无扩展名时按 `.js`、`/index.js` 依次解析。
  function resolveEmittedFile(resolved: string) {
    if (files.has(resolved)) {
      return resolved
    }
    for (const candidate of [`${resolved}.js`, `${resolved}/index.js`]) {
      if (files.has(candidate)) {
        return candidate
      }
    }
    return resolved
  }
  function load(file: string): unknown {
    const target = resolveEmittedFile(file)
    const cached = cache.get(target)
    if (cached) {
      return cached.exports
    }
    const code = files.get(target)
    if (code === undefined) {
      throw new Error(`Missing emitted module ${target}`)
    }
    const module = { exports: {} }
    cache.set(target, module)
    loaded.add(target)
    const require = (id: string) => load(path.posix.normalize(path.posix.join(path.posix.dirname(target), id)))
    vm.runInContext(`(function(require,module,exports) { ${code}\n })`, context, { filename: target })(require, module, module.exports)
    return module.exports
  }
  load('app.js')
  for (const page of pages) {
    load(page)
  }
  return { context, Page, Component, load, loaded }
}

const WEB_RUNTIME_MODULE_ID_RE = /[\\/]packages-runtime[\\/]web-apis[\\/](?:dist|src)[\\/]/u

export function isNativeBindingChunk(chunk: NativeChunk, moduleId = WEB_RUNTIME_INJECT_RESOLVED_ID) {
  return chunk.moduleIds.includes(moduleId)
    || (moduleId === WEB_RUNTIME_INJECT_RESOLVED_ID && chunk.moduleIds.some(id => WEB_RUNTIME_MODULE_ID_RE.test(id)))
}

export function hasNativeBindingDependency(
  chunks: NativeChunk[],
  entryFileName: string,
  moduleId = WEB_RUNTIME_INJECT_RESOLVED_ID,
) {
  const byFileName = new Map(chunks.map(chunk => [chunk.fileName, chunk]))
  const pending = [entryFileName]
  const visited = new Set<string>()
  while (pending.length > 0) {
    const fileName = pending.pop()!
    if (visited.has(fileName)) {
      continue
    }
    visited.add(fileName)
    const chunk = byFileName.get(fileName)
    if (!chunk) {
      continue
    }
    if (isNativeBindingChunk(chunk, moduleId)) {
      return true
    }
    pending.push(...chunk.imports)
  }
  return false
}

export async function buildFixture(
  root: string,
  minify: boolean,
  chunks: NativeChunk[],
  fixtureOptions: FixtureOptions = {},
) {
  const { appPreludeMode, autoWebRuntime, emittedAssets, external, globalTargets, inject, injectWeapi, networkDefaults, npmMainPackageDependencies, sharedStrategy, sourceMap, targets, vue, webRuntimeEnabled, webRuntimeScope = 'top-level' } = fixtureOptions
  const webRuntimeConfig = {
    enabled: webRuntimeEnabled ?? true,
    ...(targets ? { targets } : {}),
    ...(globalTargets ? { globalTargets } : {}),
    ...(networkDefaults ? { networkDefaults } : {}),
  }
  const appPreludeConfig = {
    mode: appPreludeMode ?? 'usage',
    ...(webRuntimeScope === 'app-prelude' ? { webRuntime: webRuntimeConfig } : {}),
  }
  await writeFixture(root, fixtureOptions)
  const fixture = await createTestCompilerContext({
    cwd: root,
    isDev: false,
    mode: 'production',
    inlineConfig: {
      configFile: false,
      publicDir: false,
      logLevel: 'silent',
      build: {
        minify,
        ...(sourceMap ? { sourcemap: sourceMap } : {}),
        ...(inject || external?.length
          ? {
              rolldownOptions: {
                ...(inject ? { transform: { inject } } : {}),
                ...(external?.length ? { external } : {}),
              },
            }
          : {}),
      },
      weapp: {
        srcRoot: 'src',
        compilerPlugins: fixtureOptions.compilerPlugins,
        autoRoutes: false,
        ...(fixtureOptions.es5 ? { es5: true } : {}),
        vue: { enable: vue ?? false },
        npm: {
          enable: false,
          ...(npmMainPackageDependencies?.length
            ? { mainPackage: { dependencies: npmMainPackageDependencies } }
            : {}),
        },
        ...(sharedStrategy ? { chunks: { sharedStrategy } } : {}),
        ...(injectWeapi ? { injectWeapi } : {}),
        // auto 模式由 package.json 依赖规则推导目标，空配置对象即默认规则；不启用 native appPrelude。
        ...(autoWebRuntime ? {} : { appPrelude: appPreludeConfig }),
        ...(autoWebRuntime
          ? { injectWebRuntimeGlobals: {} }
          : webRuntimeScope === 'top-level' ? { injectWebRuntimeGlobals: webRuntimeConfig } : {}),
      },
      plugins: [
        ...(inject
          ? [{
              name: 'native-web-runtime-user-bindings',
              resolveId(id: string) {
                return id.startsWith('virtual:user-') ? id : null
              },
              load(id: string) {
                if (id === 'virtual:user-fetch') {
                  return { code: `export default () => 'user fetch'`, moduleSideEffects: true }
                }
                if (id === 'virtual:user-request') {
                  return { code: `export class UserRequest { kind = 'user request' }`, moduleSideEffects: true }
                }
                if (id === 'virtual:user-response') {
                  return { code: `export class UserResponse { kind = 'user response' }`, moduleSideEffects: true }
                }
                if (id === 'virtual:user-atob') {
                  return { code: `globalThis.__nativeUserOverrideEvaluations = [...(globalThis.__nativeUserOverrideEvaluations ?? []), 'atob']; export default value => value`, moduleSideEffects: true }
                }
                return null
              },
            }]
          : []),
        ...(fixtureOptions.independent || fixtureOptions.extraSubPackages?.some(subPackage => subPackage.independent)
          ? [{
              name: 'capture-independent-web-runtime-dependencies',
              enforce: 'post',
              generateBundle: {
                order: 'post',
                handler(_options: unknown, bundle: OutputBundle) {
                  for (const output of Object.values(bundle)) {
                    if (output.type === 'chunk') {
                      chunks.push({ fileName: output.fileName, moduleIds: output.moduleIds, imports: output.imports })
                    }
                  }
                },
              },
            }]
          : []),
        ...(emittedAssets
          ? [{
              name: 'emit-native-fixture-assets',
              enforce: 'post',
              generateBundle: {
                order: 'post',
                handler(_options: unknown, bundle: OutputBundle) {
                  const assets = typeof emittedAssets === 'function' ? emittedAssets(bundle) : emittedAssets
                  for (const [fileName, source] of Object.entries(assets)) {
                    this.emitFile({ type: 'asset' as const, fileName, source })
                  }
                },
              },
            }]
          : []),
      ],
    },
  })
  try {
    const result = await fixture.ctx.buildService.build({ skipNpm: true })
    if (!result || 'close' in result) {
      throw new Error('Expected completed native build')
    }
    const outputs = (Array.isArray(result) ? result.flatMap(item => item.output) : result.output) as Array<OutputAsset | OutputChunk>
    for (const output of outputs) {
      if (output.type === 'chunk') {
        chunks.push({ fileName: output.fileName, moduleIds: output.moduleIds, imports: output.imports })
      }
    }
    return new Map(await Promise.all(outputs.filter(output => /\.[cm]?js$/u.test(output.fileName)).map(async (output) => {
      // 原生 writer 的实际文件是运行证据，不能只执行内存里尚未发布的 bundle。
      return [output.fileName, await readFile(path.join(root, 'dist', output.fileName), 'utf8')] as const
    })))
  }
  finally {
    await fixture.dispose()
  }
}

export async function readEmittedJavaScript(root: string) {
  const distRoot = path.join(root, 'dist')
  const fileNames = (await readdir(distRoot, { recursive: true }))
    .map(fileName => fileName.replace(/\\/g, '/'))
    .filter(fileName => fileName.endsWith('.js'))
  return new Map(await Promise.all(fileNames.map(async fileName => [
    fileName,
    await readFile(path.join(distRoot, fileName), 'utf8'),
  ] as const)))
}

export async function createFixtureRoot(prefix: string) {
  return mkdtemp(path.join(os.tmpdir(), prefix))
}
