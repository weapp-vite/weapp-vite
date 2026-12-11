import type { NativeChunk } from './utils/nativeFixture'
import { Buffer } from 'node:buffer'
import { readdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'
import { APP_PRELUDE_REQUIRE_MARKER, WEAPP_VITE_INJECTED_API_IDENTIFIER } from '@weapp-core/constants'
import { describe, expect, it } from 'vitest'
import { buildFixture, createFixtureRoot, execute } from './utils/nativeFixture'

async function readVendorSourceMap(root: string, vendorCode: string, vendorFileName: string) {
  const match = vendorCode.match(/\/\/[#@]\s*sourceMappingURL=(\S+)/u)
  expect(match).not.toBeNull()
  const mapFileName = path.posix.normalize(path.posix.join(path.posix.dirname(vendorFileName), match![1]))
  const mapDir = path.posix.dirname(mapFileName)
  const source = await readFile(path.join(root, 'dist', mapFileName), 'utf8')
  return {
    mapFileName,
    mapDir,
    map: JSON.parse(source) as { sources: string[] },
  }
}

/** 只按 emitted 文件的 sourceMappingURL 解析源码路径，避免用内存态掩盖发布结果。 */
async function expectSourceMapResolvesTo(root: string, mapDir: string, sources: string[], expectedSource: string) {
  expect(sources.length).toBeGreaterThan(0)
  for (const source of sources) {
    const resolved = path.resolve(root, 'dist', mapDir, source)
    await expect(readFile(resolved, 'utf8')).resolves.toBe(expectedSource)
  }
}

function readInlineSourceMap(code: string) {
  const match = code.match(/\/\/[#@]\s*sourceMappingURL=data:application\/json(?:;charset=[^;,]*)?;base64,([a-z\d+/=]+)/iu)
  expect(match).not.toBeNull()
  return JSON.parse(Buffer.from(match![1], 'base64').toString('utf8')) as { sources: string[] }
}

describe('native sub-package vendor localization', () => {
  it('retains a vendor referenced by a compiler plugin during main package output', async () => {
    const root = await createFixtureRoot('weapp-native-compiler-output-vendor-')
    try {
      const files = await buildFixture(root, false, [], {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'Page({})',
        stableVendor: true,
        subPackagePageSource: 'import { acmeProbe } from "acme-runtime"; Page({ data: { acmeProbe } })',
        compilerPlugins: [{
          name: 'main-output-vendor',
          create: () => ({
            transformJavaScript({ fileName, code }) {
              if (fileName === 'app.js') {
                return { code: `${code}\nglobalThis.compilerProbe = require("./weapp-vendors/acme-runtime-index.js").acmeProbe;` }
              }
            },
          }),
        }],
      })
      expect((execute(files, []).context as any).compilerProbe).toBe('acme-runtime')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('emits vendor chunks used only by one sub-package inside that sub-package', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-vendor-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'globalThis.__mainVendorProbe = typeof atob',
        subPackagePageSource: 'globalThis.__pkgVendorProbe = typeof fetch',
      })

      const executed = execute(files, ['pages/index/index.js'])
      expect((executed.context as any).__mainVendorProbe).toBe('function')
      const mainFiles = new Set(executed.loaded)
      executed.load('pkg/pages/index/index.js')
      expect((executed.context as any).__pkgVendorProbe).toBe('function')
      const packageDependencies = [...executed.loaded].filter(file => !mainFiles.has(file) && file !== 'pkg/pages/index/index.js')
      expect(packageDependencies.length).toBeGreaterThan(0)
      expect(packageDependencies.every(file => file.startsWith('pkg/'))).toBe(true)
      expect([...files.keys()].some(file => file.includes('request-globals-') || file.endsWith('app.prelude.js'))).toBe(false)
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it.each([false, true])('places a packaged vendor according to sub-package and emitted script references (%s)', async (hasEmittedConsumer) => {
    const root = await createFixtureRoot('weapp-native-subpackage-generic-vendor-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        emittedAssets: hasEmittedConsumer
          ? (bundle) => {
              const vendor = Object.keys(bundle).find(fileName => fileName.startsWith('weapp-vendors/acme-'))
              expect(vendor).toBeDefined()
              return { 'consumer.js': `if (typeof module === "undefined") return; module.exports = require(${JSON.stringify(`./${vendor!.slice(0, -3)}`)}).acmeProbe` }
            }
          : undefined,
        normalSubPackage: true,
        pageSource: 'Page({})',
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          Page({ data: {} })`,
      })

      const rootVendorFiles = [...files.keys()].filter(fileName => fileName.startsWith('weapp-vendors/acme-'))
      expect(rootVendorFiles).toHaveLength(hasEmittedConsumer ? 1 : 0)
      const subPackageVendorFiles = [...files.keys()].filter(fileName => fileName.startsWith('pkg/weapp-vendors/acme-'))
      expect(subPackageVendorFiles).toHaveLength(hasEmittedConsumer ? 0 : 1)

      const pkgPageCode = files.get('pkg/pages/index/index.js')
      expect(pkgPageCode).toContain(hasEmittedConsumer
        ? 'require("../../../weapp-vendors/acme-'
        : 'require("../../weapp-vendors/acme-')

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__pkgAcmeProbe).toBe('acme-runtime')
      if (hasEmittedConsumer) {
        expect(executed.load('consumer.js')).toBe('acme-runtime')
      }
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('lowers scripts generated during production finalization to ES5', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-final-es5-')
    try {
      const files = await buildFixture(root, false, [], {
        appPreludeMode: 'require',
        appPreludeSource: 'globalThis.__preludeValue = globalThis.__probe?.value ?? 42',
        appSource: 'App({})',
        es5: true,
      })
      const prelude = files.get('app.prelude.js')!
      expect(prelude).toContain('__preludeValue')
      expect(prelude).not.toMatch(/\?\.|\?\?|=>|\b(?:const|let)\s/u)
      expect((execute(files, []).context as any).__preludeValue).toBe(42)
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('localizes the framework hoisted vendors chunk consumed by one sub-package', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-vendors-group-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'Page({})',
        subPackagePages: ['pages/index/index', 'pages/other/index'],
        sharedStrategy: 'hoist',
        // 覆盖 packages 生成的带哈希入口，让该依赖落到跨包共享策略的 `vendors` 分组。
        packages: { 'plain-vendor': 'export const plainProbe = "hashed"' },
        extraFiles: {
          'node_modules/plain-vendor/package.json': JSON.stringify({ name: 'plain-vendor', version: '0.0.0', main: 'index.js' }),
          'node_modules/plain-vendor/index.js': `exports.plainProbe = 'plain-vendor'`,
        },
        subPackagePageSource: `const { plainProbe } = require('plain-vendor')
          globalThis.__pkgPlainProbe = plainProbe
          Page({ data: {} })`,
      })

      expect(files.has('vendors.js')).toBe(false)
      expect(files.has('pkg/vendors.js')).toBe(true)
      const pkgPageCode = files.get('pkg/pages/index/index.js')
      expect(pkgPageCode).toContain('require("../../vendors.js")')
      expect(pkgPageCode).not.toContain('require("../../../vendors.js")')

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__pkgPlainProbe).toBe('plain-vendor')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('keeps platform api rewrite when a generic vendor is localized', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-platform-vendor-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'Page({})',
        sourceMap: true,
        injectWeapi: { enabled: true, replaceWx: true },
        subPackagePlatformVendor: true,
        subPackagePageSource: `const { platform } = require('wx-probe')
          globalThis.__pkgPlatform = platform
          Page({ data: {} })`,
      })

      const vendorFileName = [...files.keys()].find(fileName => fileName.startsWith('pkg/weapp-vendors/wx-probe-'))
      expect(vendorFileName).toBeDefined()
      const vendorCode = files.get(vendorFileName!)!
      // 下沉后仍由 generateBundle 完成平台 API 改写，不能把原始 wx 调用落盘。
      expect(vendorCode).not.toContain('wx.getSystemInfoSync')
      expect(vendorCode).toContain(`var ${WEAPP_VITE_INJECTED_API_IDENTIFIER} =`)
      expect(vendorCode).toContain(`${WEAPP_VITE_INJECTED_API_IDENTIFIER}.getSystemInfoSync()`)

      const { mapDir, map } = await readVendorSourceMap(root, vendorCode, vendorFileName!)
      expect(map.sources).toEqual(['../../../node_modules/wx-probe/dist/index-abcdef.js'])
      await expectSourceMapResolvesTo(root, mapDir, map.sources, 'exports.platform = wx.getSystemInfoSync().platform')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('rebases localized vendor source map sources to the sub-package directory', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-vendor-sourcemap-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'Page({})',
        sourceMap: true,
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          Page({ data: {} })`,
      })

      const vendorFileName = [...files.keys()].find(fileName => fileName.startsWith('pkg/weapp-vendors/acme-runtime-'))
      expect(vendorFileName).toBeDefined()
      const vendorCode = files.get(vendorFileName!)!

      const { mapFileName, mapDir, map } = await readVendorSourceMap(root, vendorCode, vendorFileName!)
      expect(mapFileName).toBe(`${vendorFileName}.map`)
      // 原目录的 `../../` 在新目录会指向 dist/node_modules，必须整体外移一层。
      expect(map.sources).not.toContain('../../node_modules/acme-runtime/dist/index-abcdef.js')
      expect(map.sources).toEqual(['../../../node_modules/acme-runtime/dist/index-abcdef.js'])
      await expectSourceMapResolvesTo(root, mapDir, map.sources, `export const acmeProbe = 'acme-runtime'`)
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it.each([true, 'inline'] as const)('preserves original positions after lowering a localized vendor to ES5 with sourcemap %s', async (sourceMap) => {
    const root = await createFixtureRoot('weapp-native-subpackage-vendor-es5-sourcemap-')
    try {
      const files = await buildFixture(root, false, [], {
        appSource: 'App({})',
        es5: true,
        normalSubPackage: true,
        pageSource: 'Page({})',
        sourceMap,
        stableVendor: true,
        subPackageVendorSource: [
          'globalThis.vendorSideEffect = globalThis.settings?.value ?? 7;',
          'export const acmeProbe = globalThis.vendorSideEffect + 2;',
          'globalThis.afterVendor = acmeProbe;',
        ].join('\n'),
        subPackagePageSource: 'import { acmeProbe } from "acme-runtime"; globalThis.result = acmeProbe; Page({})',
      })

      const fileName = [...files.keys()].find(file => file.startsWith('pkg/weapp-vendors/acme-runtime-'))!
      const code = files.get(fileName)!
      expect(code).not.toMatch(/\?\.|\?\?/u)
      const map = sourceMap === 'inline'
        ? readInlineSourceMap(code)
        : (await readVendorSourceMap(root, code, fileName)).map
      const lines = code.split('\n')
      const line = lines.findIndex(line => line.includes('afterVendor'))
      const column = lines[line]!.indexOf('afterVendor')
      expect(originalPositionFor(new TraceMap(map as ConstructorParameters<typeof TraceMap>[0]), { line: line + 1, column }))
        .toMatchObject({ source: expect.stringContaining('acme-runtime/dist/index-abcdef.js'), line: 3 })
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('keeps localized inline source maps inline and rebases the data url', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-vendor-inline-sourcemap-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'Page({})',
        sourceMap: 'inline',
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          Page({ data: {} })`,
      })

      const vendorFileName = [...files.keys()].find(fileName => fileName.startsWith('pkg/weapp-vendors/acme-runtime-'))
      expect(vendorFileName).toBeDefined()
      const vendorCode = files.get(vendorFileName!)!
      // 内联输出必须保持 data URL，不能额外引用外置 .map。
      expect(vendorCode).toContain('sourceMappingURL=data:application/json')
      expect(vendorCode).not.toMatch(/sourceMappingURL=(?!data:)\S+/u)

      const map = readInlineSourceMap(vendorCode)
      const mapDir = path.posix.dirname(vendorFileName!)
      expect(map.sources).toEqual(['../../../node_modules/acme-runtime/dist/index-abcdef.js'])
      await expectSourceMapResolvesTo(root, mapDir, map.sources, `export const acmeProbe = 'acme-runtime'`)

      const mapFiles = (await readdir(path.join(root, 'dist'), { recursive: true }))
        .map(fileName => fileName.replaceAll('\\', '/'))
        .filter(fileName => fileName.startsWith('pkg/weapp-vendors/') && fileName.endsWith('.map'))
      expect(mapFiles).toEqual([])
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('keeps request-global bindings on a localized vendor that reads a free global at init', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-auto-vendor-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        autoVendorFetch: true,
        autoWebRuntime: true,
        normalSubPackage: true,
        pageSource: 'Page({})',
        subPackagePageSource: `import { vendorProbe } from 'eventsource-parser'
          globalThis.__pkgAutoVendorProbe = vendorProbe
          Page({ data: {} })`,
      })

      const vendorFileName = [...files.keys()].find(fileName => fileName.startsWith('pkg/weapp-vendors/eventsource-parser-'))
      expect(vendorFileName).toBeDefined()
      const vendorCode = files.get(vendorFileName!)!
      // auto 模式只提前安装 eager 目标，非 eager 全局必须在消费作用域内绑定；
      // 搬迁发生在注入之后，下沉块才能带上自己的运行时与绑定。
      expect(vendorCode).toContain('typeof fetch')
      expect(vendorCode).toContain('var fetch =')
      expect([...files.keys()].some(fileName => fileName.startsWith('weapp-vendors/eventsource-parser-'))).toBe(false)

      // 安装器同样被下沉后，分包 prelude 必须按新路径解析，不能丢掉启动期安装。
      const pkgPrelude = files.get('pkg/app.prelude.js')
      expect(pkgPrelude).toContain('installWebRuntimeGlobals')
      expect(pkgPrelude).toMatch(/require\("\.\/weapp-vendors\/[^"]+"\)/u)
      expect(pkgPrelude).not.toMatch(/require\("\.\.\//u)
      expect(files.get('pkg/pages/index/index.js')).toContain(`/* ${APP_PRELUDE_REQUIRE_MARKER} */require("../../app.prelude.js")`)
      // 主包 prelude 不能反过来引用分包内的安装器。
      expect(files.get('app.prelude.js')?.trim()).toBe('')

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__pkgAutoVendorProbe).toBe('function')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('preserves source map paths that escape the project directory', async () => {
    const base = await createFixtureRoot('weapp-native-subpackage-ancestor-vendor-')
    const root = path.join(base, 'apps/demo')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        ancestorVendor: true,
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'Page({})',
        sourceMap: true,
        subPackagePageSource: `import { ancestorProbe } from 'ancestor-vendor'
          globalThis.__pkgAncestorProbe = ancestorProbe
          Page({ data: {} })`,
      })

      const vendorFileName = [...files.keys()].find(fileName => fileName.startsWith('pkg/weapp-vendors/ancestor-vendor-'))
      expect(vendorFileName).toBeDefined()
      const vendorCode = files.get(vendorFileName!)!

      const { mapDir, map } = await readVendorSourceMap(root, vendorCode, vendorFileName!)
      // 源码位于项目目录之外的祖先 node_modules，固定虚拟根会截断多出来的 `../`。
      expect(map.sources).toEqual(['../../../../../node_modules/ancestor-vendor/dist/index-abcdef.js'])
      await expectSourceMapResolvesTo(root, mapDir, map.sources, `export const ancestorProbe = 'ancestor-vendor'`)
    }
    finally {
      await rm(base, { recursive: true, force: true })
    }
  }, 600_000)

  it('keeps a localized vendor lazy require pointing at the root chunk after division', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-lazy-vendor-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        lazyVendor: true,
        normalSubPackage: true,
        pageSource: `import { sharedProbe } from 'lazy-shared'
          globalThis.__mainShared = sharedProbe
          Page({})`,
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe, lazyLoad } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          globalThis.__lazy = lazyLoad()
          Page({ data: {} })`,
        subPackageVendorSource: `export const acmeProbe = 'acme-runtime'
let counter = 0
const divisor = 2
export function lazyLoad() {
  counter++ / divisor
  return import('lazy-shared').then(module => module.sharedProbe)
}`,
      })

      const vendorFileName = [...files.keys()].find(fileName => fileName.startsWith('pkg/weapp-vendors/acme-runtime-'))
      expect(vendorFileName).toBeDefined()
      const vendorCode = files.get(vendorFileName!)!
      // 自增/自减后的除号是除法；懒加载的 require 必须同步到根级 chunk 的新相对路径。
      expect(vendorCode).toContain('counter++ / divisor')
      const lazyMatch = vendorCode.match(/require\("((?:\.\.\/)+weapp-vendors\/lazy-shared-[^"]+)"\)/u)
      expect(lazyMatch).not.toBeNull()
      expect(vendorCode).not.toContain('require("./lazy-shared-')
      const lazyTarget = path.posix.normalize(path.posix.join(path.posix.dirname(vendorFileName!), lazyMatch![1]))
      expect(files.has(lazyTarget)).toBe(true)

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__pkgAcmeProbe).toBe('acme-runtime')
      await expect((executed.context as any).__lazy).resolves.toBe('lazy-shared')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('keeps a lazy require after a division by an identifier named of', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-of-division-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        lazyVendor: true,
        normalSubPackage: true,
        pageSource: `import { sharedProbe } from 'lazy-shared'
          globalThis.__mainShared = sharedProbe
          Page({})`,
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe, lazyLoad, ratio } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          globalThis.__pkgRatio = ratio(4)
          globalThis.__lazy = lazyLoad()
          Page({ data: {} })`,
        subPackageVendorSource: `export const acmeProbe = 'acme-runtime'
export function ratio(of) {
  return of / 2
}
export function lazyLoad() {
  return import('lazy-shared').then(module => module.sharedProbe)
}`,
      })

      const vendorFileName = [...files.keys()].find(fileName => fileName.startsWith('pkg/weapp-vendors/acme-runtime-'))
      expect(vendorFileName).toBeDefined()
      const vendorCode = files.get(vendorFileName!)!
      // `of` 是普通形参名，其后的 `/` 是除法；词法扫描若按 for-of 关键字当成正则，
      // 会吞掉后面懒加载 require 的路径，搬迁后运行时报 MODULE_NOT_FOUND。
      expect(vendorCode).toContain('of / 2')
      const lazyMatch = vendorCode.match(/require\("((?:\.\.\/)+weapp-vendors\/lazy-shared-[^"]+)"\)/u)
      expect(lazyMatch).not.toBeNull()
      expect(vendorCode).not.toContain('require("./lazy-shared-')
      const lazyTarget = path.posix.normalize(path.posix.join(path.posix.dirname(vendorFileName!), lazyMatch![1]))
      expect(files.has(lazyTarget)).toBe(true)

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__pkgAcmeProbe).toBe('acme-runtime')
      expect((executed.context as any).__pkgRatio).toBe(2)
      await expect((executed.context as any).__lazy).resolves.toBe('lazy-shared')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('keeps a lazy require inside a template substitution pointing at the root chunk', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-template-lazy-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        lazyVendor: true,
        normalSubPackage: true,
        pageSource: `import { sharedProbe } from 'lazy-shared'
          globalThis.__mainShared = sharedProbe
          Page({})`,
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe, lazyLoad } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          globalThis.__lazy = lazyLoad()
          Page({ data: {} })`,
        subPackageVendorSource: `export const acmeProbe = 'acme-runtime'
export async function lazyLoad() {
  return \`probe-\${(await import('lazy-shared')).sharedProbe}\`
}`,
      })

      const vendorFileName = [...files.keys()].find(fileName => fileName.startsWith('pkg/weapp-vendors/acme-runtime-'))
      expect(vendorFileName).toBeDefined()
      const vendorCode = files.get(vendorFileName!)!
      // 模板替换表达式里的懒加载 require 同样是模块引用，必须改到根级 chunk 的新相对路径。
      expect(vendorCode).toContain('probe-')
      const lazyMatch = vendorCode.match(/require\("((?:\.\.\/)+weapp-vendors\/lazy-shared-[^"]+)"\)/u)
      expect(lazyMatch).not.toBeNull()
      expect(vendorCode).not.toContain('require("./lazy-shared-')
      const lazyTarget = path.posix.normalize(path.posix.join(path.posix.dirname(vendorFileName!), lazyMatch![1]))
      expect(files.has(lazyTarget)).toBe(true)

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__pkgAcmeProbe).toBe('acme-runtime')
      await expect((executed.context as any).__lazy).resolves.toBe('probe-lazy-shared')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('rebases a localized vendor npm reference and keeps a business literal untouched', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-npm-vendor-')
    const chunks: NativeChunk[] = []
    const vendorSource = [
      `import { npmProbe } from 'external-dep'`,
      `export const acmeProbe = 'acme-runtime'`,
      `export function loadDep() { return npmProbe }`,
      `export function readWith(require) { return require('../miniprogram_npm/external-dep/index') }`,
    ].join('\n')
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        emittedAssets: {
          'miniprogram_npm/external-dep/index.js': `module.exports = { npmProbe: 'npm-ok' }`,
        },
        external: ['external-dep'],
        normalSubPackage: true,
        npmMainPackageDependencies: ['external-dep'],
        pageSource: 'Page({})',
        sourceMap: true,
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe, loadDep, readWith } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          globalThis.__pkgNpmDep = loadDep()
          globalThis.__pkgBusinessArg = readWith(value => value)
          Page({ data: {} })`,
        subPackageVendorSource: vendorSource,
      })

      const vendorFileName = [...files.keys()].find(fileName => fileName.startsWith('pkg/weapp-vendors/acme-runtime-'))
      expect(vendorFileName).toBeDefined()
      const vendorCode = files.get(vendorFileName!)!
      // npm 本地根改写先写入相对引用，搬迁后真实模块引用必须外移一层。
      expect(vendorCode).toContain('require("../../miniprogram_npm/external-dep/index")')
      expect(vendorCode).not.toContain('require("../../../miniprogram_npm/external-dep/index")')
      // 业务函数的参数是数据，不能因为取值与被搬迁引用相同就被改写成新目录。
      // 同名形参的模块加载器判定由 rewrite.test.ts 的词法绑定用例覆盖；
      // 这里 Rolldown 会为与加载器同名的形参改名，构建产物只能验证字符串边界。
      expect(vendorCode).toContain('"../miniprogram_npm/external-dep/index"')

      const depMatch = vendorCode.match(/require\("((?:\.\.\/)+miniprogram_npm\/external-dep\/index)"\)/u)
      expect(depMatch).not.toBeNull()
      const depFile = `${path.posix.normalize(path.posix.join(path.posix.dirname(vendorFileName!), depMatch![1]))}.js`
      expect(files.has(depFile)).toBe(true)

      // 代码改写后仍要能把新位置组合回原映射，而不是留下悬空或被删除的 `.map`。
      const { mapDir, map } = await readVendorSourceMap(root, vendorCode, vendorFileName!)
      expect(map.sources).toEqual(['../../../node_modules/acme-runtime/dist/index-abcdef.js'])
      await expectSourceMapResolvesTo(root, mapDir, map.sources, vendorSource)

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__pkgAcmeProbe).toBe('acme-runtime')
      expect((executed.context as any).__pkgNpmDep).toBe('npm-ok')
      expect((executed.context as any).__pkgBusinessArg).toBe('../miniprogram_npm/external-dep/index')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('leaves a business method argument equal to the moved vendor path untouched', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-business-arg-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'Page({})',
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe } from 'acme-runtime'
          const catalog = { require: value => value }
          globalThis.__businessArg = catalog.require('../../../weapp-vendors/acme-runtime-index.js')
          globalThis.__pkgAcmeProbe = acmeProbe
          Page({ data: {} })`,
      })

      const vendorFileName = 'pkg/weapp-vendors/acme-runtime-index.js'
      expect(files.has(vendorFileName)).toBe(true)
      const pkgPageCode = files.get('pkg/pages/index/index.js')!
      expect(pkgPageCode).toContain('require("../../weapp-vendors/acme-runtime-index.js")')
      // 业务方法实参与被搬迁模块的旧路径同值，只允许改真实模块引用。
      expect(pkgPageCode).toContain('.require("../../../weapp-vendors/acme-runtime-index.js")')

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__businessArg).toBe('../../../weapp-vendors/acme-runtime-index.js')
      expect((executed.context as any).__pkgAcmeProbe).toBe('acme-runtime')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('keeps a vendor shared by the main package and a sub-package at the root', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-shared-vendor-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: `import { acmeProbe } from 'acme-runtime'
          globalThis.__mainAcmeProbe = acmeProbe
          Page({ data: {} })`,
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          Page({ data: {} })`,
      })

      // 主包入口可达时，vendor 必须留在主包；分包只能引用，不能反向要求主包引用分包。
      expect([...files.keys()].filter(fileName => fileName.startsWith('weapp-vendors/acme-')).length).toBe(1)
      expect([...files.keys()].filter(fileName => fileName.startsWith('pkg/weapp-vendors/acme-'))).toEqual([])
      expect(files.get('pages/index/index.js')).toContain('require("../../weapp-vendors/acme-')
      expect(files.get('pkg/pages/index/index.js')).toContain('require("../../../weapp-vendors/acme-')

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__mainAcmeProbe).toBe('acme-runtime')
      expect((executed.context as any).__pkgAcmeProbe).toBe('acme-runtime')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('keeps a vendor referenced by a duplicated shared chunk at the root', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-shared-copy-vendor-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        extraFiles: {
          'src/shared/util.ts': `import { acmeProbe } from 'acme-runtime'
            export const sharedProbe = acmeProbe + '-shared'`,
        },
        extraSubPackages: [
          {
            root: 'packageA',
            source: `import { acmeProbe } from 'acme-runtime'
              import { sharedProbe } from '../../../shared/util'
              globalThis.__sharedCopyA = acmeProbe + ':' + sharedProbe
              Page({})`,
          },
          {
            root: 'packageB',
            source: `import { sharedProbe } from '../../../shared/util'
              globalThis.__sharedCopyB = sharedProbe
              Page({})`,
          },
        ],
        pageSource: 'Page({})',
        sharedStrategy: 'duplicate',
        stableVendor: true,
      })

      // 共享复制块以 asset 落盘、不参与 chunk 图，搬迁后无法同步其相对引用。
      expect([...files.keys()].filter(fileName => fileName.startsWith('weapp-vendors/acme-')).length).toBe(1)
      expect([...files.keys()].filter(fileName => /(?:packageA|packageB)\/weapp-vendors\/acme-/u.test(fileName))).toEqual([])
      expect(files.get('packageA/weapp-shared/common.js')).toContain('require("../../weapp-vendors/acme-')
      expect(files.get('packageB/weapp-shared/common.js')).toContain('require("../../weapp-vendors/acme-')

      const executed = execute(files, [
        'pages/index/index.js',
        'packageA/pages/index/index.js',
        'packageB/pages/index/index.js',
      ])
      expect((executed.context as any).__sharedCopyA).toBe('acme-runtime:acme-runtime-shared')
      expect((executed.context as any).__sharedCopyB).toBe('acme-runtime-shared')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('localizes a vendor consumed by several pages of one sub-package', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-multi-page-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'Page({})',
        stableVendor: true,
        subPackagePages: ['pages/index/index', 'pages/other/other'],
        subPackagePageSource: `import { acmeProbe } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          Page({ data: {} })`,
      })

      // 同一分包的多个入口共享同一可达根，vendor 应下沉一份而不是按页面拆分。
      const subPackageVendorFiles = [...files.keys()].filter(fileName => fileName.startsWith('pkg/weapp-vendors/acme-'))
      expect(subPackageVendorFiles.length).toBe(1)
      expect(files.get('pkg/pages/index/index.js')).toContain('require("../../weapp-vendors/acme-')
      expect(files.get('pkg/pages/other/other.js')).toContain('require("../../weapp-vendors/acme-')

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js', 'pkg/pages/other/other.js'])
      expect((executed.context as any).__pkgAcmeProbe).toBe('acme-runtime')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('localizes exclusive vendors per sub-package and keeps a cross-sub-package vendor at the root', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-multi-vendor-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        extraSubPackages: [{
          root: 'beta',
          pages: ['pages/index/index'],
          source: `import { betaProbe } from 'beta-vendor'
            import { sharedProbe } from 'shared-vendor'
            globalThis.__betaProbe = betaProbe
            globalThis.__betaShared = sharedProbe
            Page({ data: {} })`,
        }],
        normalSubPackage: true,
        packages: {
          'beta-vendor': `export const betaProbe = 'beta-vendor'`,
          'shared-vendor': `export const sharedProbe = 'shared-vendor'`,
        },
        pageSource: `import { sharedProbe } from 'shared-vendor'
          globalThis.__mainShared = sharedProbe
          Page({ data: {} })`,
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          Page({ data: {} })`,
      })

      // pkg 独占的 vendor 只下沉到 pkg；beta 独占的只下沉到 beta。
      expect([...files.keys()].filter(fileName => fileName.startsWith('pkg/weapp-vendors/acme-')).length).toBe(1)
      expect([...files.keys()].filter(fileName => fileName.startsWith('weapp-vendors/acme-'))).toEqual([])
      expect([...files.keys()].filter(fileName => fileName.startsWith('beta/weapp-vendors/beta-vendor-')).length).toBe(1)
      expect([...files.keys()].filter(fileName => fileName.startsWith('weapp-vendors/beta-vendor-'))).toEqual([])
      // 两个分包与主包共同消费的 vendor 留在根，任何分区都不能独自占有。
      expect([...files.keys()].filter(fileName => fileName.startsWith('weapp-vendors/shared-vendor-')).length).toBe(1)
      expect([...files.keys()].filter(fileName => /^(?:pkg|beta)\/weapp-vendors\/shared-vendor-/u.test(fileName))).toEqual([])
      expect(files.get('pages/index/index.js')).toContain('require("../../weapp-vendors/shared-vendor-')
      expect(files.get('beta/pages/index/index.js')).toContain('require("../../../weapp-vendors/shared-vendor-')

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js', 'beta/pages/index/index.js'])
      expect((executed.context as any).__mainShared).toBe('shared-vendor')
      expect((executed.context as any).__pkgAcmeProbe).toBe('acme-runtime')
      expect((executed.context as any).__betaProbe).toBe('beta-vendor')
      expect((executed.context as any).__betaShared).toBe('shared-vendor')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('localizes a vendor into a nested sub-package root', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-nested-root-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        extraSubPackages: [{
          root: 'nested/pkg',
          pages: ['pages/index/index'],
          source: `import { acmeProbe } from 'acme-runtime'
            globalThis.__nestedAcmeProbe = acmeProbe
            Page({ data: {} })`,
        }],
        pageSource: 'Page({})',
        stableVendor: true,
      })

      // 分包 root 可含多段路径，前缀匹配必须按完整 root 判断而非首段。
      expect(files.has('nested/pkg/weapp-vendors/acme-runtime-index.js')).toBe(true)
      expect([...files.keys()].filter(fileName => fileName.startsWith('weapp-vendors/acme-'))).toEqual([])
      const nestedPageCode = files.get('nested/pkg/pages/index/index.js')!
      expect(nestedPageCode).toContain('require("../../weapp-vendors/acme-runtime-index.js")')

      const executed = execute(files, ['pages/index/index.js', 'nested/pkg/pages/index/index.js'])
      expect((executed.context as any).__nestedAcmeProbe).toBe('acme-runtime')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('localizes a vendor in a minified build', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-minified-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, true, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'Page({})',
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          Page({ data: {} })`,
      })

      // 压缩后的引用字面量仍是模块引用，搬迁与路径重定基必须同样生效。
      const vendorFileName = [...files.keys()].find(fileName => fileName.startsWith('pkg/weapp-vendors/acme-'))
      expect(vendorFileName).toBeDefined()
      expect(files.get('pkg/pages/index/index.js')).toContain('require("../../weapp-vendors/')
      expect(files.get('pkg/pages/index/index.js')).not.toContain('require("../../../weapp-vendors/')

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__pkgAcmeProbe).toBe('acme-runtime')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('keeps an independent sub-package self-contained when it consumes a vendor', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-independent-vendor-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        independent: true,
        pageSource: 'Page({})',
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          Page({ data: {} })`,
      })

      // 独立分包不能依赖主包文件：vendor 随分包整体打包，不留主包副本或跨包引用。
      expect([...files.keys()].filter(fileName => fileName.startsWith('weapp-vendors/'))).toEqual([])
      const pkgPageCode = files.get('pkg/pages/index/index.js')!
      expect(pkgPageCode).toContain('acme-runtime')
      expect(pkgPageCode).not.toContain('weapp-vendors/')
      expect(pkgPageCode).not.toMatch(/require\("(?:\.\.\/){3,}/u)

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__pkgAcmeProbe).toBe('acme-runtime')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)
})
