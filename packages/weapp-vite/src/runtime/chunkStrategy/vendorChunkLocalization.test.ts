import type { OutputAsset, OutputBundle, OutputChunk, PluginContext } from 'rolldown'
import { Buffer } from 'node:buffer'
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'
import MagicString from 'magic-string'
import { posix as path } from 'pathe'
import { describe, expect, it } from 'vitest'
import { syncOutputChunkSourceMapAssets } from '../../utils/outputChunk'
import { applyVendorChunkLocalization } from './index'

const VENDOR_RUNTIME = 'weapp-vendors/request-globals-web-apis-runtime.js'
const VENDOR_FETCH = 'weapp-vendors/request-globals-web-apis-fetch.js'
const VENDOR_GENERIC = 'weapp-vendors/acme-runtime.js'
const VENDOR_WEVU = 'weapp-vendors/wevu-watch.js'
const VENDOR_APP_PRELUDE = 'weapp-vendors/web-runtime-app-prelude.js'
const MAIN_PAGE = 'pages/index/index.js'
const PKG_PAGE = 'pkg/pages/index/index.js'
const PKG_A_PAGE = 'pkg-a/pages/index/index.js'
const PKG_B_PAGE = 'pkg-b/pages/index/index.js'

function createChunk(
  fileName: string,
  code: string,
  options: { imports?: string[], dynamicImports?: string[], isEntry?: boolean } = {},
): OutputChunk {
  return {
    type: 'chunk',
    code,
    fileName,
    name: path.basename(fileName, '.js'),
    modules: {},
    imports: options.imports ?? [],
    dynamicImports: options.dynamicImports ?? [],
    exports: [],
    isEntry: options.isEntry ?? false,
    facadeModuleId: null,
    isDynamicEntry: false,
    moduleIds: [],
    map: null,
    sourcemapFileName: `${fileName}.map`,
    preliminaryFileName: fileName,
  }
}

function createPluginContext(emitted: Array<{ fileName: string, source: string }>) {
  return {
    pluginName: 'test',
    meta: {
      rollupVersion: '0',
      rolldownVersion: '0',
      watchMode: false,
    },
    emitFile: (file: { type: 'asset', fileName?: string, source: unknown }) => {
      if (file.type === 'asset' && file.fileName) {
        emitted.push({ fileName: file.fileName, source: String(file.source) })
        return file.fileName
      }
      return ''
    },
    * getModuleIds() {},
    getModuleInfo: () => null,
    addWatchFile: () => {},
    load: async () => {
      throw new Error('未实现')
    },
    parse: () => {
      throw new Error('未实现')
    },
    resolve: async () => null,
    fs: {} as any,
    getFileName: () => '',
    error: (error: any) => {
      throw (error instanceof Error ? error : new Error(String(error)))
    },
    warn: () => {},
    info: () => {},
    debug: () => {},
  } as unknown as PluginContext
}

function apply(bundle: OutputBundle, subPackageRoots: string[], emittedChunkSources?: ReadonlyMap<string, string>, usage = false) {
  const emitted: Array<{ fileName: string, source: string }> = []
  const localized: string[] = []
  const chunks: Array<{ fileName: string, chunk: OutputChunk }> = []
  applyVendorChunkLocalization.call(createPluginContext(emitted), bundle, {
    emittedChunkSources,
    subPackageRoots,
    usage,
    onEmitChunk: (fileName, chunk) => chunks.push({ fileName, chunk }),
    onLocalize: detail => localized.push(detail.sourceFileName),
  })
  return { emitted, localized, chunks }
}

describe('applyVendorChunkLocalization', () => {
  it.each(['maps/fixture.map', 'data:application/json;base64,e30='])('preserves sourceMappingURL text in a relocated vendor string (%s)', (url) => {
    const sourceMapText = `exports.value = \`//# sourceMappingURL=${url}\`;`
    const vendor = createChunk(VENDOR_GENERIC, `require("../main-shared.js");${sourceMapText}`, { imports: ['main-shared.js'] })
    const page = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}");${sourceMapText}`, {
      isEntry: true,
      imports: [VENDOR_GENERIC],
    })

    const app = createChunk('app.js', 'require("./main-shared.js")', { isEntry: true, imports: ['main-shared.js'] })
    const shared = createChunk('main-shared.js', 'exports.ready = true')
    const { emitted } = apply({ 'app.js': app, 'main-shared.js': shared, [VENDOR_GENERIC]: vendor, [PKG_PAGE]: page }, ['pkg'])

    expect(emitted).toEqual([{ fileName: `pkg/${VENDOR_GENERIC}`, source: `require("../../main-shared.js");${sourceMapText}` }])
    expect(page.code).toBe(`require("../../${VENDOR_GENERIC}");${sourceMapText}`)
  })

  it.each(['referencedFiles', 'implicitlyLoadedBefore', 'importedScriptsByUrl'] as const)('keeps a vendor referenced by main-package %s', (field) => {
    const vendor = createChunk(VENDOR_GENERIC, 'exports.value = 1')
    const page = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}")`, { isEntry: true, imports: [VENDOR_GENERIC] })
    const app = createChunk('app.js', 'App({})', { isEntry: true })
    Object.assign(app, field === 'importedScriptsByUrl'
      ? { viteMetadata: { importedScripts: new Set(), importedScriptsByUrl: new Set([VENDOR_GENERIC]) } }
      : { [field]: [VENDOR_GENERIC] })
    const bundle = { 'app.js': app, [VENDOR_GENERIC]: vendor, [PKG_PAGE]: page }

    expect(apply(bundle, ['pkg']).emitted).toEqual([])
    expect(bundle[VENDOR_GENERIC]).toBe(vendor)
  })

  it('retains the original map referenced by a sibling vendor section after both vendors move', () => {
    const firstMap = `${VENDOR_GENERIC}.map`
    const secondMap = `${VENDOR_FETCH}.map`
    const asset = (fileName: string, value: unknown): OutputAsset => ({
      type: 'asset',
      fileName,
      names: [],
      originalFileNames: [],
      source: JSON.stringify(value),
    })
    const bundle: OutputBundle = {
      [VENDOR_GENERIC]: createChunk(VENDOR_GENERIC, `exports.value = 1\n//# sourceMappingURL=${path.basename(firstMap)}`),
      [VENDOR_FETCH]: createChunk(VENDOR_FETCH, `exports.value = 2\n//# sourceMappingURL=${path.basename(secondMap)}`),
      [firstMap]: asset(firstMap, { version: 3, sections: [{ offset: { line: 0, column: 0 }, url: path.basename(secondMap) }] }),
      [secondMap]: asset(secondMap, { version: 3, names: [], sources: ['../src/acme.ts'], mappings: 'AAAA' }),
      [PKG_PAGE]: createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}");require("../../../${VENDOR_FETCH}")`, {
        isEntry: true,
        imports: [VENDOR_GENERIC, VENDOR_FETCH],
      }),
    }

    const { emitted } = apply(bundle, ['pkg'])
    expect(emitted.some(file => file.fileName === `pkg/${secondMap}`)).toBe(true)
    const localized = emitted.find(file => file.fileName === `pkg/${firstMap}`)!
    const sectionUrl = JSON.parse(localized.source).sections[0].url
    expect(bundle[path.join(path.dirname(localized.fileName), sectionUrl)]).toBeDefined()
  })

  it('rebases sources in an inline source map written as a block comment', () => {
    const map = { version: 3, names: [], sources: ['../src/acme.ts'], mappings: 'AAAA' }
    const inline = Buffer.from(JSON.stringify(map)).toString('base64')
    const vendor = createChunk(VENDOR_GENERIC, `exports.value = 1\n/*# sourceMappingURL=data:application/json;base64,${inline} */`)
    const page = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}")`, { isEntry: true, imports: [VENDOR_GENERIC] })

    const { emitted } = apply({ [VENDOR_GENERIC]: vendor, [PKG_PAGE]: page }, ['pkg'])
    const code = emitted.find(file => file.fileName === `pkg/${VENDOR_GENERIC}`)!.source
    const payload = code.match(/base64,([^\s*]+)/u)![1]!
    expect(JSON.parse(Buffer.from(payload, 'base64').toString('utf8')).sources).toEqual(['../../src/acme.ts'])
  })

  it.each(['ordinary.js', 'weapp-vendors/wevu-watch.js', 'weapp-vendors/web-runtime-app-prelude.js'])('uses the same consumer rules for %s in usage mode', (dependency) => {
    const page = createChunk(PKG_PAGE, `require("../../../${dependency}")`, { isEntry: true, imports: [dependency] })
    const bundle: OutputBundle = { [PKG_PAGE]: page, [dependency]: createChunk(dependency, 'exports.ready = true') }

    const result = apply(bundle, ['pkg'], undefined, true)

    expect(result.emitted.map(file => file.fileName)).toEqual([`pkg/${dependency}`])
    expect(bundle[dependency]).toBeUndefined()
    expect(page.imports).toEqual([`pkg/${dependency}`])
  })

  it.each(['', '.map'])('keeps the source dependency when the target%s is occupied', (extension) => {
    const dependency = createChunk(VENDOR_GENERIC, 'exports.ready = true')
    dependency.map = new MagicString(dependency.code).generateMap({ source: '../src/vendor.ts' }) as OutputChunk['map']
    const page = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}")`, { isEntry: true, imports: [VENDOR_GENERIC] })
    const target = `pkg/${VENDOR_GENERIC}${extension}`
    const bundle: OutputBundle = {
      [PKG_PAGE]: page,
      [VENDOR_GENERIC]: dependency,
      [target]: { type: 'asset', fileName: target, source: 'occupied', names: [], originalFileNames: [] },
    }

    expect(apply(bundle, ['pkg'], undefined, true).emitted).toEqual([])
    expect(bundle[VENDOR_GENERIC]).toBe(dependency)
    expect(bundle[target]).toMatchObject({ source: 'occupied' })
    expect(page.imports).toEqual([VENDOR_GENERIC])
  })
  it('moves a vendor chunk consumed by one sub-package into that sub-package', () => {
    const vendor = createChunk(VENDOR_RUNTIME, 'export const fetch = 1')
    const pkgPage = createChunk(PKG_PAGE, `const runtime = require("../../../${VENDOR_RUNTIME}");Page({})`, {
      imports: [VENDOR_RUNTIME],
      isEntry: true,
    })
    const mainPage = createChunk(MAIN_PAGE, 'Page({})', { isEntry: true })
    const bundle: OutputBundle = {
      [VENDOR_RUNTIME]: vendor,
      [PKG_PAGE]: pkgPage,
      [MAIN_PAGE]: mainPage,
    }

    const result = apply(bundle, ['pkg'])

    expect(result.localized).toEqual([VENDOR_RUNTIME])
    expect(bundle[VENDOR_RUNTIME]).toBeUndefined()
    expect(result.emitted).toEqual([{
      fileName: `pkg/${VENDOR_RUNTIME}`,
      source: 'export const fetch = 1',
    }])
    expect(pkgPage.code).toContain(`require("../../${VENDOR_RUNTIME}")`)
    expect(pkgPage.imports).toEqual([`pkg/${VENDOR_RUNTIME}`])
    expect(mainPage.code).toBe('Page({})')
    expect(result.chunks[0]?.chunk.fileName).toBe(`pkg/${VENDOR_RUNTIME}`)
  })

  it.each(['../../../weapp-vendors/./request-globals-web-apis-fetch.js', '..\\..\\..\\weapp-vendors\\request-globals-web-apis-fetch.js'])('localizes a polyfill with a noncanonical post-processing require (%s)', (specifier) => {
    const vendor = createChunk(VENDOR_FETCH, 'exports.fetch = () => 1')
    const requirePath = JSON.stringify(specifier)
    const pkgPage = createChunk(PKG_PAGE, `const { fetch } = require(${requirePath}); Page({ fetch })`, {
      isEntry: true,
    })
    const bundle: OutputBundle = { [PKG_PAGE]: pkgPage, [VENDOR_FETCH]: vendor }

    const result = apply(bundle, ['pkg'])

    expect(result.emitted.map(file => file.fileName)).toEqual([`pkg/${VENDOR_FETCH}`])
    expect(bundle[VENDOR_FETCH]).toBeUndefined()
    expect(pkgPage.code).toContain(`require("../../${VENDOR_FETCH}")`)
  })

  it.each([false, true])('preserves dynamic edges and detects a separate synchronous require (%s)', (hasStaticRequire) => {
    const vendor = createChunk(VENDOR_FETCH, 'exports.fetch = () => 1')
    vendor.isDynamicEntry = true
    const pkgPage = createChunk(PKG_PAGE, `const load = () => Promise.resolve().then(() => require("../../../${VENDOR_FETCH}"))`, {
      dynamicImports: [VENDOR_FETCH],
      isEntry: true,
    })
    if (hasStaticRequire) {
      pkgPage.code += `\nconst immediate = require("../../../${VENDOR_FETCH}")`
    }
    const bundle: OutputBundle = { [PKG_PAGE]: pkgPage, [VENDOR_FETCH]: vendor }

    expect(apply(bundle, ['pkg']).localized).toEqual([VENDOR_FETCH])
    expect(pkgPage.code).toContain(`require("../../${VENDOR_FETCH}")`)
    expect(pkgPage.dynamicImports).toEqual([`pkg/${VENDOR_FETCH}`])
    expect(pkgPage.imports).toEqual(hasStaticRequire ? [`pkg/${VENDOR_FETCH}`] : [])
  })

  it.each([VENDOR_RUNTIME, VENDOR_RUNTIME.slice(0, -3)])('keeps a vendor chunk referenced from the main package as %s', (request) => {
    const vendor = createChunk(VENDOR_RUNTIME, 'export const fetch = 1')
    const mainPage = createChunk(MAIN_PAGE, `const runtime = require("../../${request}");Page({})`, {
      isEntry: true,
    })
    const pkgPage = createChunk(PKG_PAGE, 'Page({})', { isEntry: true })
    const bundle: OutputBundle = {
      [VENDOR_RUNTIME]: vendor,
      [MAIN_PAGE]: mainPage,
      [PKG_PAGE]: pkgPage,
    }

    const result = apply(bundle, ['pkg'])

    expect(result.localized).toEqual([])
    expect(bundle[VENDOR_RUNTIME]).toBe(vendor)
    expect(result.emitted).toEqual([])
  })

  it('keeps a vendor chunk shared by multiple sub-packages', () => {
    const vendor = createChunk(VENDOR_RUNTIME, 'export const fetch = 1')
    const pkgAPage = createChunk(PKG_A_PAGE, `require("../../../${VENDOR_RUNTIME}")`, {
      imports: [VENDOR_RUNTIME],
      isEntry: true,
    })
    const pkgBPage = createChunk(PKG_B_PAGE, `require("../../../${VENDOR_RUNTIME}")`, {
      imports: [VENDOR_RUNTIME],
      isEntry: true,
    })
    const bundle: OutputBundle = {
      [VENDOR_RUNTIME]: vendor,
      [PKG_A_PAGE]: pkgAPage,
      [PKG_B_PAGE]: pkgBPage,
    }

    const result = apply(bundle, ['pkg-a', 'pkg-b'])

    expect(result.localized).toEqual([])
    expect(bundle[VENDOR_RUNTIME]).toBe(vendor)
  })

  it('moves a transitively imported vendor closure while keeping relative imports valid', () => {
    const fetchChunk = createChunk(VENDOR_FETCH, 'export const fetch = 1')
    const runtimeChunk = createChunk(VENDOR_RUNTIME, `const fetch = require("./request-globals-web-apis-fetch.js")`, {
      imports: [VENDOR_FETCH],
    })
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_RUNTIME}")`, {
      imports: [VENDOR_RUNTIME],
      isEntry: true,
    })
    const bundle: OutputBundle = {
      [VENDOR_RUNTIME]: runtimeChunk,
      [VENDOR_FETCH]: fetchChunk,
      [PKG_PAGE]: pkgPage,
    }

    const result = apply(bundle, ['pkg'])

    expect(result.localized.sort()).toEqual([VENDOR_FETCH, VENDOR_RUNTIME].sort())
    expect(result.emitted.map(file => file.fileName).sort()).toEqual([
      `pkg/${VENDOR_FETCH}`,
      `pkg/${VENDOR_RUNTIME}`,
    ].sort())
    const emittedRuntime = result.chunks.find(item => item.fileName === `pkg/${VENDOR_RUNTIME}`)!.chunk
    expect(emittedRuntime.imports).toEqual([`pkg/${VENDOR_FETCH}`])
    expect(emittedRuntime.code).toContain('./request-globals-web-apis-fetch.js')
  })

  it('keeps the chunk when a root intermediary is not movable', () => {
    const vendor = createChunk(VENDOR_RUNTIME, 'export const fetch = 1')
    const common = createChunk('common.js', `require("./${VENDOR_RUNTIME}")`, {
      imports: [VENDOR_RUNTIME],
    })
    const pkgPage = createChunk(PKG_PAGE, 'require("../../common.js")', {
      imports: ['common.js'],
      isEntry: true,
    })
    const bundle: OutputBundle = {
      [VENDOR_RUNTIME]: vendor,
      'common.js': common,
      [PKG_PAGE]: pkgPage,
    }

    const result = apply(bundle, ['pkg'])

    expect(result.localized).toEqual([])
    expect(result.emitted).toEqual([])
    expect(bundle[VENDOR_RUNTIME]).toBe(vendor)
    expect(common.code).toContain(`require("./${VENDOR_RUNTIME}")`)
  })

  it('moves a generic framework vendor chunk with its reference metadata', () => {
    const vendor = createChunk(VENDOR_GENERIC, 'export const runtime = 1', {
      imports: [VENDOR_FETCH],
    })
    ;(vendor as any).implicitlyLoadedBefore = [VENDOR_FETCH]
    ;(vendor as any).referencedFiles = [VENDOR_FETCH]
    ;(vendor as any).viteMetadata = {
      importedAssets: [VENDOR_FETCH],
      importedChunks: new Set([VENDOR_FETCH]),
      importedScripts: new Map([[VENDOR_FETCH, 'script']]),
    }
    const fetchChunk = createChunk(VENDOR_FETCH, 'export const fetch = 1')
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}")`, {
      imports: [VENDOR_GENERIC],
      isEntry: true,
    })
    const bundle: OutputBundle = {
      [VENDOR_GENERIC]: vendor,
      [VENDOR_FETCH]: fetchChunk,
      [PKG_PAGE]: pkgPage,
    }

    const result = apply(bundle, ['pkg'])

    expect(result.localized.sort()).toEqual([VENDOR_GENERIC, VENDOR_FETCH].sort())
    const emittedVendor = result.chunks.find(item => item.fileName === `pkg/${VENDOR_GENERIC}`)!.chunk
    expect(emittedVendor.imports).toEqual([`pkg/${VENDOR_FETCH}`])
    expect((emittedVendor as any).implicitlyLoadedBefore).toEqual([`pkg/${VENDOR_FETCH}`])
    expect((emittedVendor as any).referencedFiles).toEqual([`pkg/${VENDOR_FETCH}`])
    expect((emittedVendor as any).viteMetadata.importedAssets).toEqual([`pkg/${VENDOR_FETCH}`])
    expect((emittedVendor as any).viteMetadata.importedChunks).toEqual(new Set([`pkg/${VENDOR_FETCH}`]))
    expect((emittedVendor as any).viteMetadata.importedScripts).toEqual(new Map([[`pkg/${VENDOR_FETCH}`, 'script']]))
    expect((vendor as any).viteMetadata.importedChunks).toEqual(new Set([VENDOR_FETCH]))
  })

  it('moves the framework hoisted vendors chunk consumed by one sub-package', () => {
    const vendors = createChunk('vendors.js', 'exports.dayjs = 1')
    const pkgPage = createChunk(PKG_PAGE, 'const vendors = require("../../vendors.js")', {
      imports: ['vendors.js'],
      isEntry: true,
    })
    const mainPage = createChunk(MAIN_PAGE, 'Page({})', { isEntry: true })
    const bundle: OutputBundle = {
      'vendors.js': vendors,
      [PKG_PAGE]: pkgPage,
      [MAIN_PAGE]: mainPage,
    }

    const result = apply(bundle, ['pkg'])

    expect(result.localized).toEqual(['vendors.js'])
    expect(bundle['vendors.js']).toBeUndefined()
    expect(result.emitted).toEqual([{
      fileName: 'pkg/vendors.js',
      source: 'exports.dayjs = 1',
    }])
    expect(pkgPage.code).toContain('require("../../vendors.js")')
    expect(pkgPage.imports).toEqual(['pkg/vendors.js'])
  })

  it('keeps a manually named vendor chunk at the root', () => {
    const manualVendor = createChunk('manual-dayjs.js', 'exports.dayjs = 1')
    const pkgPage = createChunk(PKG_PAGE, 'const dayjs = require("../../manual-dayjs.js")', {
      imports: ['manual-dayjs.js'],
      isEntry: true,
    })
    const bundle: OutputBundle = {
      'manual-dayjs.js': manualVendor,
      [PKG_PAGE]: pkgPage,
    }

    const result = apply(bundle, ['pkg'])

    // 无法判定用户自定义 chunk 是否为纯 vendor，保持原有位置。
    expect(result.localized).toEqual([])
    expect(bundle['manual-dayjs.js']).toBe(manualVendor)
  })

  it('keeps startup and name-indexed vendor chunks in the root package', () => {
    const appPrelude = createChunk(VENDOR_APP_PRELUDE, 'export const prelude = 1')
    const wevuRuntime = createChunk(VENDOR_WEVU, 'export const watch = 1')
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_APP_PRELUDE}");require("../../../${VENDOR_WEVU}")`, {
      imports: [VENDOR_APP_PRELUDE, VENDOR_WEVU],
      isEntry: true,
    })
    const bundle: OutputBundle = {
      [VENDOR_APP_PRELUDE]: appPrelude,
      [VENDOR_WEVU]: wevuRuntime,
      [PKG_PAGE]: pkgPage,
    }

    const result = apply(bundle, ['pkg'])

    expect(result.localized).toEqual([])
    expect(result.emitted).toEqual([])
    expect(bundle[VENDOR_APP_PRELUDE]).toBe(appPrelude)
    expect(bundle[VENDOR_WEVU]).toBe(wevuRuntime)
  })

  it('moves the source map asset with the localised chunk', () => {
    const vendorCode = `export const fetch = 1\n//# sourceMappingURL=${VENDOR_RUNTIME}.map`
    const vendor = createChunk(VENDOR_RUNTIME, vendorCode)
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_RUNTIME}")`, {
      imports: [VENDOR_RUNTIME],
      isEntry: true,
    })
    const sourceMap: OutputAsset = {
      type: 'asset',
      fileName: `${VENDOR_RUNTIME}.map`,
      source: JSON.stringify(new MagicString(vendorCode).generateMap({
        hires: true,
        includeContent: true,
        source: '../../node_modules/acme-runtime/dist/index.js',
      })),
      names: [],
      originalFileNames: [],
    }
    const bundle: OutputBundle = {
      [VENDOR_RUNTIME]: vendor,
      [`${VENDOR_RUNTIME}.map`]: sourceMap,
      [PKG_PAGE]: pkgPage,
    }

    const result = apply(bundle, ['pkg'])

    expect(bundle[`${VENDOR_RUNTIME}.map`]).toBeUndefined()
    expect(result.emitted.map(file => file.fileName)).toEqual([
      `pkg/${VENDOR_RUNTIME}`,
      `pkg/${VENDOR_RUNTIME}.map`,
    ])
    expect(result.chunks[0]?.chunk.sourcemapFileName).toBe(`pkg/${VENDOR_RUNTIME}.map`)

    const emittedMap = JSON.parse(result.emitted.find(file => file.fileName === `pkg/${VENDOR_RUNTIME}.map`)!.source)
    expect(emittedMap.sources).toEqual(['../../../node_modules/acme-runtime/dist/index.js'])

    const localizedCode = result.emitted.find(file => file.fileName === `pkg/${VENDOR_RUNTIME}`)!.source
    expect(localizedCode).toContain('//# sourceMappingURL=request-globals-web-apis-runtime.js.map')
    expect(localizedCode).not.toContain('sourceMappingURL=weapp-vendors/')
  })

  it.each([
    { hasMapMetadata: true, shared: false },
    { hasMapMetadata: false, shared: false },
    { hasMapMetadata: false, shared: true },
    { hasMapMetadata: false, shared: false, blockComment: true },
  ])('rebases an external source map from its own directory (%j)', ({ hasMapMetadata, shared, blockComment }) => {
    const mapFileName = 'maps/acme-runtime.js.map'
    const vendor = createChunk(VENDOR_GENERIC, [
      'const shared = require("../shared.js")',
      'module.exports = shared.value',
      blockComment ? `/*# sourceMappingURL=../${mapFileName} */` : `//# sourceMappingURL=../${mapFileName}`,
    ].join('\n'))
    // 外置映射可以和 JS 分处不同目录，`sources` 相对的是映射文件自身。
    vendor.sourcemapFileName = hasMapMetadata ? mapFileName : null
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}")`, {
      imports: [VENDOR_GENERIC],
      isEntry: true,
    })
    const sourceMap: OutputAsset = {
      type: 'asset',
      fileName: mapFileName,
      source: JSON.stringify({
        version: 3,
        names: [],
        // 源码与映射同处 `maps/`，路径不以 `../` 开头，不会掩盖目录基准差异。
        sources: ['src/acme-runtime.js'],
        sourcesContent: ['export const runtime = 1'],
        mappings: 'AAAA',
      }),
      names: [],
      originalFileNames: [],
    }
    const bundle: OutputBundle = {
      'shared.js': createChunk('shared.js', 'exports.value = 1'),
      [VENDOR_GENERIC]: vendor,
      [mapFileName]: sourceMap,
      [`${VENDOR_GENERIC}.map`]: { ...sourceMap, fileName: `${VENDOR_GENERIC}.map`, source: 'other asset' },
      [PKG_PAGE]: pkgPage,
      ...(shared ? { 'app.js': createChunk('app.js', 'App({})\n//# sourceMappingURL=maps/acme-runtime.js.map?v=2#generated', { isEntry: true }) } : {}),
    }

    const result = apply(bundle, ['pkg'])

    expect(result.emitted.map(file => file.fileName)).toEqual([
      `pkg/${VENDOR_GENERIC}`,
      `pkg/${VENDOR_GENERIC}.map`,
    ])
    const emittedMap = JSON.parse(result.emitted.find(file => file.fileName === `pkg/${VENDOR_GENERIC}.map`)!.source)
    expect(emittedMap.sources).toEqual(['../../maps/src/acme-runtime.js'])
    const emittedVendor = result.emitted.find(file => file.fileName === `pkg/${VENDOR_GENERIC}`)!.source
    const mapUrl = `sourceMappingURL=${path.basename(VENDOR_GENERIC)}.map`
    expect(emittedVendor).toContain(blockComment ? `/*# ${mapUrl} */` : `//# ${mapUrl}`)
    expect(bundle[mapFileName]).toBe(shared ? sourceMap : undefined)
    expect(bundle[`${VENDOR_GENERIC}.map`]).toMatchObject({ source: 'other asset' })
  })

  it('rebases a hidden sectioned source map from its own directory when the vendor is unchanged', () => {
    const mapFileName = 'maps/acme-runtime.js.map'
    const vendor = createChunk(VENDOR_GENERIC, 'export const runtime = 1')
    // 隐藏映射没有 JS 内引用；映射与 JS 分处不同目录时按映射文件自身重定基。
    vendor.sourcemapFileName = mapFileName
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}")`, {
      imports: [VENDOR_GENERIC],
      isEntry: true,
    })
    const sourceMap: OutputAsset = {
      type: 'asset',
      fileName: mapFileName,
      source: JSON.stringify({
        version: 3,
        sections: [{
          offset: { line: 0, column: 0 },
          map: {
            version: 3,
            names: [],
            sources: ['src/acme-runtime.js'],
            mappings: 'AAAA',
          },
        }],
      }),
      names: [],
      originalFileNames: [],
    }
    const bundle: OutputBundle = {
      [VENDOR_GENERIC]: vendor,
      [mapFileName]: sourceMap,
      [PKG_PAGE]: pkgPage,
    }

    const result = apply(bundle, ['pkg'])

    expect(result.emitted.map(file => file.fileName)).toEqual([
      `pkg/${VENDOR_GENERIC}`,
      `pkg/${VENDOR_GENERIC}.map`,
    ])
    const emittedMap = JSON.parse(result.emitted.find(file => file.fileName === `pkg/${VENDOR_GENERIC}.map`)!.source)
    expect(emittedMap.sections[0].map.sources).toEqual(['../../maps/src/acme-runtime.js'])
  })

  it('keeps a vendor chunk whose rewritten code cannot compose a sectioned source map', () => {
    const vendorCode = [
      'const dep = require("../miniprogram_npm/external-dep/index")',
      'export const runtime = 1',
      `//# sourceMappingURL=${VENDOR_GENERIC}.map`,
    ].join('\n')
    const vendor = createChunk(VENDOR_GENERIC, vendorCode)
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}")`, {
      imports: [VENDOR_GENERIC],
      isEntry: true,
    })
    const sectionedMap: OutputAsset = {
      type: 'asset',
      fileName: `${VENDOR_GENERIC}.map`,
      source: JSON.stringify({
        version: 3,
        sections: [{
          offset: { line: 0, column: 0 },
          map: {
            version: 3,
            names: [],
            sources: ['../../node_modules/acme-runtime/dist/index.js'],
            mappings: 'AAAA',
          },
        }],
      }),
      names: [],
      originalFileNames: [],
    }
    const bundle: OutputBundle = {
      [VENDOR_GENERIC]: vendor,
      [`${VENDOR_GENERIC}.map`]: sectionedMap,
      [PKG_PAGE]: pkgPage,
    }

    const result = apply(bundle, ['pkg'])

    // 代码需要改写但分段映射无法组合，保留原 chunk 和原映射，避免写出悬空引用。
    expect(result.localized).toEqual([])
    expect(result.emitted).toEqual([])
    expect(bundle[VENDOR_GENERIC]).toBe(vendor)
    expect(bundle[`${VENDOR_GENERIC}.map`]).toBe(sectionedMap)
    expect(pkgPage.code).toContain(`require("../../../${VENDOR_GENERIC}")`)
  })

  it('rebases an inline sectioned source map when a usage dependency moves', () => {
    const map = {
      version: 3,
      sections: [{
        offset: { line: 0, column: 0 },
        map: {
          version: 3,
          names: [],
          sources: ['../src/acme-runtime.ts'],
          mappings: 'AAAA',
        },
      }],
    }
    const inline = Buffer.from(JSON.stringify(map)).toString('base64')
    const vendor = createChunk(VENDOR_GENERIC, `export const runtime = 1\n//# sourceMappingURL=data:application/json;base64,${inline}`)
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}")`, {
      imports: [VENDOR_GENERIC],
      isEntry: true,
    })
    const result = apply({ [VENDOR_GENERIC]: vendor, [PKG_PAGE]: pkgPage }, ['pkg'], undefined, true)
    const emitted = result.emitted.find(file => file.fileName === `pkg/${VENDOR_GENERIC}`)!.source
    const encoded = emitted.match(/base64,(\S+)$/u)![1]!
    const emittedMap = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'))
    expect(emittedMap.sections[0].map.sources).toEqual(['../../src/acme-runtime.ts'])
  })

  it.each(['chunk', 'inline', 'external'])('keeps a usage dependency when its importer has an indexed %s source map beside another movable dependency', (kind) => {
    const vendor = createChunk(VENDOR_GENERIC, 'export const runtime = 1')
    const page = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}");\nglobalThis.answer = 1`, {
      imports: [VENDOR_GENERIC],
      isEntry: true,
    })
    const map = {
      version: 3,
      sections: [{
        offset: { line: 0, column: 44 },
        map: { version: 3, names: [], sources: ['../../src/page.ts'], mappings: 'AAAA' },
      }],
    }
    const originalCode = page.code
    const bundle: OutputBundle = {
      [VENDOR_GENERIC]: vendor,
      [PKG_PAGE]: page,
      [VENDOR_FETCH]: createChunk(VENDOR_FETCH, 'exports.value = 2'),
      'pkg/pages/other/index.js': createChunk('pkg/pages/other/index.js', `require("../../../${VENDOR_FETCH}")`, {
        imports: [VENDOR_FETCH],
        isEntry: true,
      }),
    }
    if (kind === 'chunk') {
      page.map = map as any
    }
    else if (kind === 'inline') {
      page.code += `\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')}`
    }
    else {
      bundle[`${PKG_PAGE}.map`] = {
        type: 'asset',
        fileName: `${PKG_PAGE}.map`,
        source: JSON.stringify(map),
        names: [],
        originalFileNames: [],
      }
    }
    const result = apply(bundle, ['pkg'], undefined, true)
    expect(result.emitted.map(file => file.fileName)).toEqual([`pkg/${VENDOR_FETCH}`])
    expect(bundle[VENDOR_GENERIC]).toBe(vendor)
    expect(page.code.startsWith(originalCode)).toBe(true)
    expect(page.imports).toEqual([VENDOR_GENERIC])
  })

  it.each([false, true])('publishes the composed importer map after rewriting a usage dependency (custom URL: %s)', (custom) => {
    const vendor = createChunk(VENDOR_GENERIC, 'exports.runtime = 1')
    const originalCode = `require("../../../${VENDOR_GENERIC}");globalThis.answer = 1`
    const mapFileName = custom ? 'maps/page.map' : `${PKG_PAGE}.map`
    const page = createChunk(PKG_PAGE, custom ? `${originalCode}\n//# sourceMappingURL=../../../maps/page.map` : originalCode, { imports: [VENDOR_GENERIC], isEntry: true })
    const originalColumn = originalCode.indexOf('globalThis')
    const sourceMap = new MagicString(originalCode).generateMap({ source: '../src/page.ts', hires: true })
    const bundle: OutputBundle = {
      [VENDOR_GENERIC]: vendor,
      [PKG_PAGE]: page,
      [mapFileName]: {
        type: 'asset',
        fileName: mapFileName,
        source: sourceMap.toString(),
        names: [],
        originalFileNames: [],
      },
    }

    expect(apply(bundle, ['pkg'], undefined, true).emitted).toHaveLength(1)
    expect(page.code.indexOf('globalThis')).toBeLessThan(originalColumn)
    expect(syncOutputChunkSourceMapAssets(bundle)).toBe(1)
    const position = originalPositionFor(new TraceMap(String((bundle[mapFileName] as OutputAsset).source)), { line: 1, column: page.code.indexOf('globalThis') })
    expect(position).toMatchObject({ source: '../src/page.ts', line: 1, column: originalColumn })
  })

  it('emits a hidden source map asset without inventing a sourceMappingURL comment', () => {
    const vendor = createChunk(VENDOR_GENERIC, 'export const runtime = 1')
    vendor.map = {
      version: 3,
      names: [],
      sources: ['../../node_modules/acme-runtime/dist/index.js'],
      mappings: 'AAAA',
    } as any
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}")`, {
      imports: [VENDOR_GENERIC],
      isEntry: true,
    })
    const bundle: OutputBundle = {
      [VENDOR_GENERIC]: vendor,
      [PKG_PAGE]: pkgPage,
    }

    const result = apply(bundle, ['pkg'])

    expect(result.emitted.map(file => file.fileName)).toEqual([
      `pkg/${VENDOR_GENERIC}`,
      `pkg/${VENDOR_GENERIC}.map`,
    ])
    const localizedCode = result.emitted.find(file => file.fileName === `pkg/${VENDOR_GENERIC}`)!.source
    // 隐藏映射本就依赖构建器写出 `.map`，搬迁不能补出原产物没有的引用注释。
    expect(localizedCode).not.toContain('sourceMappingURL=')
    const emittedMap = JSON.parse(result.emitted.find(file => file.fileName === `pkg/${VENDOR_GENERIC}.map`)!.source)
    expect(emittedMap.sources).toEqual(['../../../node_modules/acme-runtime/dist/index.js'])
  })

  it('rewrites only the module specifier when moving a vendor', () => {
    const bundle: OutputBundle = {
      'shared.js': createChunk('shared.js', 'exports.value = 1'),
      [VENDOR_GENERIC]: createChunk(VENDOR_GENERIC, 'const shared = require("../shared.js"); module.exports = { label: "../shared.js", value: shared.value };', { imports: ['shared.js'] }),
      [PKG_PAGE]: createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}")`, { imports: [VENDOR_GENERIC], isEntry: true }),
    }

    const { emitted } = apply(bundle, ['pkg'])
    const output = emitted.find(file => file.fileName === `pkg/${VENDOR_GENERIC}`)!

    expect(output.source).toContain('require("../../shared.js")')
    expect(output.source).toContain('label: "../shared.js"')
  })

  it('rewrites only the importer module reference when moving a vendor', () => {
    const bundle: OutputBundle = {
      [VENDOR_GENERIC]: createChunk(VENDOR_GENERIC, 'export const runtime = 1'),
      [PKG_PAGE]: createChunk(PKG_PAGE, `const label = "../../../${VENDOR_GENERIC}"; const dep = require("../../../${VENDOR_GENERIC}");Page({ label, dep })`, { imports: [VENDOR_GENERIC], isEntry: true }),
    }

    apply(bundle, ['pkg'])

    const pageCode = (bundle[PKG_PAGE] as OutputChunk).code
    // 引用者页面同样可能携带与导入路径同值的业务数据，只能更新 require 目标。
    expect(pageCode).toContain(`require("../../${VENDOR_GENERIC}")`)
    expect(pageCode).toContain(`label = "../../../${VENDOR_GENERIC}"`)
  })

  it('moves a vendor whose valid inline source map needs no edits', () => {
    const map = { version: 3, names: [], sources: ['/src/acme.ts'], mappings: 'AAAA' }
    const inline = Buffer.from(JSON.stringify(map)).toString('base64')
    const vendorCode = `exports.runtime = 1\n//# sourceMappingURL=data:application/json;charset=utf-8;base64,${inline}`
    const vendor = createChunk(VENDOR_GENERIC, vendorCode)
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}")`, {
      imports: [VENDOR_GENERIC],
      isEntry: true,
    })

    const result = apply({ [VENDOR_GENERIC]: vendor, [PKG_PAGE]: pkgPage }, ['pkg'])

    expect(result.emitted).toEqual([{ fileName: `pkg/${VENDOR_GENERIC}`, source: vendorCode }])
    expect(pkgPage.code).toContain(`require("../../${VENDOR_GENERIC}")`)
  })

  it('keeps a chunk with an unparseable inline source map', () => {
    const vendorCode = 'export const fetch = 1\n//# sourceMappingURL=data:application/json;base64,%%%%'
    const vendor = createChunk(VENDOR_FETCH, vendorCode)
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_FETCH}")`, {
      imports: [VENDOR_FETCH],
      isEntry: true,
    })
    const bundle: OutputBundle = {
      [VENDOR_FETCH]: vendor,
      [PKG_PAGE]: pkgPage,
    }

    // 搬迁会改变 chunk 相对源码的位置，无法解析映射时应保留原 chunk。
    const result = apply(bundle, ['pkg'], undefined, true)

    // 无法解析的内联映射无法重定基，但也不能因此丢弃已编译代码或额外落盘 `.map`。
    expect(result.emitted).toEqual([])
    expect(bundle[VENDOR_FETCH]).toBe(vendor)
    expect(pkgPage.code).toContain(`require("../../../${VENDOR_FETCH}")`)
  })

  it.each([
    ['an unparsable source map asset', 'not-json'],
    ['an asset that parses to a non-source-map', '{"version":3}'],
  ])('keeps %s when the localized chunk is unchanged', (_label, assetSource) => {
    const vendor = createChunk(VENDOR_FETCH, `export const fetch = 1\n//# sourceMappingURL=request-globals-web-apis-fetch.js.map`)
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_FETCH}")`, {
      imports: [VENDOR_FETCH],
      isEntry: true,
    })
    const sourceMap: OutputAsset = {
      type: 'asset',
      fileName: `${VENDOR_FETCH}.map`,
      source: assetSource,
      names: [],
      originalFileNames: [],
    }
    const bundle: OutputBundle = {
      [VENDOR_FETCH]: vendor,
      [`${VENDOR_FETCH}.map`]: sourceMap,
      [PKG_PAGE]: pkgPage,
    }

    const result = apply(bundle, ['pkg'])

    expect(result.emitted.map(file => file.fileName)).toEqual([
      `pkg/${VENDOR_FETCH}`,
      `pkg/${VENDOR_FETCH}.map`,
    ])
    expect(result.emitted.find(file => file.fileName === `pkg/${VENDOR_FETCH}.map`)!.source).toBe(assetSource)
    expect(result.chunks[0]?.chunk.sourcemapFileName).toBe(`pkg/${VENDOR_FETCH}.map`)
  })

  it('leaves vendor chunks already emitted under a sub-package root untouched', () => {
    const localizedVendor = createChunk(`pkg/${VENDOR_GENERIC}`, 'export const runtime = 1')
    const pkgPage = createChunk(PKG_PAGE, `require("../../${VENDOR_GENERIC}")`, {
      imports: [`pkg/${VENDOR_GENERIC}`],
      isEntry: true,
    })
    const mainPage = createChunk(MAIN_PAGE, 'Page({})', { isEntry: true })
    const bundle: OutputBundle = {
      [`pkg/${VENDOR_GENERIC}`]: localizedVendor,
      [PKG_PAGE]: pkgPage,
      [MAIN_PAGE]: mainPage,
    }

    const result = apply(bundle, ['pkg'])

    expect(result.localized).toEqual([])
    expect(result.emitted).toEqual([])
    expect(bundle[`pkg/${VENDOR_GENERIC}`]).toBe(localizedVendor)
  })

  it.each([true, false])('uses module references in emitted scripts to protect a vendor (with require=%s)', (referencesVendor) => {
    const vendor = createChunk(VENDOR_GENERIC, 'export const runtime = 1')
    const pkgPage = createChunk(PKG_PAGE, `require("../../../${VENDOR_GENERIC}")`, {
      imports: [VENDOR_GENERIC],
      isEntry: true,
    })
    const mainPage = createChunk(MAIN_PAGE, 'Page({})', { isEntry: true })
    const sharedCopySource = referencesVendor
      ? 'if (typeof module === "undefined") return; module.exports = require("./acme-runtime")'
      : `module.exports = ${JSON.stringify(VENDOR_GENERIC)}`
    const bundle: OutputBundle = {
      [VENDOR_GENERIC]: vendor,
      [PKG_PAGE]: pkgPage,
      [MAIN_PAGE]: mainPage,
    }

    const result = apply(bundle, ['pkg'], new Map([['weapp-vendors/copied.js', sharedCopySource]]))

    // asset 形式的共享复制块不参与 chunk 图，搬迁后其相对引用无法同步更新。
    expect(result.localized).toEqual(referencesVendor ? [] : [VENDOR_GENERIC])
    expect(bundle[VENDOR_GENERIC]).toBe(referencesVendor ? vendor : undefined)
  })

  it('returns early without sub-package roots or chunk outputs', () => {
    const vendor = createChunk(VENDOR_RUNTIME, 'export const fetch = 1')
    const bundle: OutputBundle = { [VENDOR_RUNTIME]: vendor }

    expect(apply(bundle, []).emitted).toEqual([])
    expect(apply({ 'asset.png': { type: 'asset', fileName: 'asset.png', source: '' } as OutputAsset }, ['pkg']).emitted).toEqual([])
  })

  it('requires a plugin context before touching the bundle', () => {
    const bundle: OutputBundle = {
      [VENDOR_RUNTIME]: createChunk(VENDOR_RUNTIME, 'export const fetch = 1'),
    }
    // 直接调用时函数体处于无 this 的严格模式上下文，等同于缺少 PluginContext。
    const applyWithoutContext = applyVendorChunkLocalization as unknown as (
      bundle: OutputBundle,
      options: { subPackageRoots: string[] },
    ) => void

    expect(() => applyWithoutContext(bundle, { subPackageRoots: ['pkg'] }))
      .toThrow('applyVendorChunkLocalization 需要 PluginContext。')
  })
})
