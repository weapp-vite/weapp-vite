import type { OutputAsset, OutputBundle, OutputChunk, PluginContext } from 'rolldown'
import MagicString from 'magic-string'
import { posix as path } from 'pathe'
import { describe, expect, it } from 'vitest'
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

function apply(bundle: OutputBundle, subPackageRoots: string[]) {
  const emitted: Array<{ fileName: string, source: string }> = []
  const localized: string[] = []
  const chunks: Array<{ fileName: string, chunk: OutputChunk }> = []
  applyVendorChunkLocalization.call(createPluginContext(emitted), bundle, {
    subPackageRoots,
    onEmitChunk: (fileName, chunk) => chunks.push({ fileName, chunk }),
    onLocalize: detail => localized.push(detail.sourceFileName),
  })
  return { emitted, localized, chunks }
}

describe('applyVendorChunkLocalization', () => {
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

  it('keeps a vendor chunk referenced from the main package', () => {
    const vendor = createChunk(VENDOR_RUNTIME, 'export const fetch = 1')
    const mainPage = createChunk(MAIN_PAGE, `const runtime = require("../../${VENDOR_RUNTIME}");Page({})`, {
      imports: [VENDOR_RUNTIME],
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
    expect((emittedVendor as any).viteMetadata.importedChunks).toEqual(new Set([`pkg/${VENDOR_FETCH}`]))
    expect((emittedVendor as any).viteMetadata.importedScripts).toEqual(new Map([[`pkg/${VENDOR_FETCH}`, 'script']]))
    expect((vendor as any).viteMetadata.importedChunks).toEqual(new Set([VENDOR_FETCH]))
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
})
