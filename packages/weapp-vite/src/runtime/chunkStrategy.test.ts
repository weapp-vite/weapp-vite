import type { OutputAsset, OutputBundle, OutputChunk, PluginContext } from 'rolldown'
import type { SharedChunkDuplicatePayload } from './chunkStrategy'
import { Buffer } from 'node:buffer'
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'
import MagicString from 'magic-string'
import { posix as path } from 'pathe'
import { afterEach, describe, expect, it } from 'vitest'
import { __clearSharedChunkDiagnosticsForTest, applyRuntimeChunkLocalization, applySharedChunkStrategy, DEFAULT_SHARED_CHUNK_STRATEGY, markTakeModuleImporter, resetTakeImportRegistry, resolveSharedChunkName, SHARED_CHUNK_VIRTUAL_PREFIX, SUB_PACKAGE_SHARED_DIR } from './chunkStrategy'

const ROOT = '/project/src'

interface ImportGraphNode {
  importers?: string[]
  dynamicImporters?: string[]
}

type ImportGraph = Record<string, string[] | ImportGraphNode | undefined | null>

function createCtx(graph: ImportGraph) {
  return {
    getModuleInfo: (id: string) => {
      if (id in graph) {
        const node = graph[id]
        if (Array.isArray(node)) {
          return { importers: node, dynamicImporters: [] }
        }
        return {
          importers: node?.importers ?? [],
          dynamicImporters: node?.dynamicImporters ?? [],
        }
      }
      return { importers: [], dynamicImporters: [] }
    },
  }
}

afterEach(() => {
  __clearSharedChunkDiagnosticsForTest()
})

function relativeAbsoluteSrcRoot(id: string) {
  return id.replace(`${ROOT}/`, '')
}

describe('resolveSharedChunkName', () => {
  it('routes root-level shared logic consumed by one sub-package into that sub-package', () => {
    const graph: ImportGraph = {
      [`${ROOT}/utils.ts`]: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageA/bar.ts`],
    }
    const result = resolveSharedChunkName({
      id: `${ROOT}/utils.ts`,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'hoist',
    })

    expect(result).toBe('packageA/common')
  })

  it('tracks transitive consumers through main-directory intermediates under hoist', () => {
    const graph: ImportGraph = {
      [`${ROOT}/utils.ts`]: [`${ROOT}/shared/helperA.ts`, `${ROOT}/shared/helperB.ts`],
      [`${ROOT}/shared/helperA.ts`]: [`${ROOT}/packageA/foo.ts`],
      [`${ROOT}/shared/helperB.ts`]: [`${ROOT}/packageA/bar.ts`],
    }
    const result = resolveSharedChunkName({
      id: `${ROOT}/utils.ts`,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'hoist',
    })

    expect(result).toBe('packageA/common')
  })

  it('keeps root common when the main package also consumes the module', () => {
    const graph: ImportGraph = {
      [`${ROOT}/utils.ts`]: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageA/bar.ts`, `${ROOT}/pages/index/index.ts`],
    }
    const result = resolveSharedChunkName({
      id: `${ROOT}/utils.ts`,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'hoist',
    })

    expect(result).toBe('common')
  })

  it('duplicate 策略将其他普通分包的动态引用纳入复制范围', () => {
    const graph: ImportGraph = {
      [`${ROOT}/utils.ts`]: {
        importers: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageA/bar.ts`],
        dynamicImporters: [`${ROOT}/packageB/pages/other.ts`],
      },
    }
    const result = resolveSharedChunkName({
      id: `${ROOT}/utils.ts`,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'duplicate',
    })

    expect(result).toBe(`${SHARED_CHUNK_VIRTUAL_PREFIX}/packageA+packageB/common`)
  })

  it('hoist 策略会阻止其他分包动态引用分包内的模块', () => {
    const graph: ImportGraph = {
      [`${ROOT}/packageA/utils.ts`]: {
        importers: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageA/bar.ts`],
        dynamicImporters: [`${ROOT}/packageB/pages/other.ts`],
      },
    }

    expect(() => resolveSharedChunkName({
      id: `${ROOT}/packageA/utils.ts`,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'hoist',
    })).toThrow('[分包]')
  })

  it('keeps cached shared chunk names across dev rebuild registry resets', () => {
    const moduleId = `${ROOT}/utils.ts`
    const fullGraph: ImportGraph = {
      [moduleId]: [`${ROOT}/pages/foo.ts`, `${ROOT}/pages/bar.ts`],
    }
    const incrementalGraph: ImportGraph = {
      [moduleId]: [`${ROOT}/pages/foo.ts`],
    }

    const initialResult = resolveSharedChunkName({
      id: moduleId,
      ctx: createCtx(fullGraph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
    })

    resetTakeImportRegistry({ preserveSharedChunkNameCache: true })

    const incrementalResult = resolveSharedChunkName({
      id: moduleId,
      ctx: createCtx(incrementalGraph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
    })

    expect(initialResult).toBe('common')
    expect(incrementalResult).toBe('common')
  })

  it('take directive forces shared chunk per requesting sub-package', () => {
    const moduleId = `${ROOT}/utils.ts`
    const importerId = `${ROOT}/packageA/foo.ts`
    const graph: ImportGraph = {
      [moduleId]: [importerId],
      [importerId]: [],
    }

    markTakeModuleImporter(moduleId, importerId)
    const result = resolveSharedChunkName({
      id: moduleId,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
    })

    expect(result).toBe(`${SHARED_CHUNK_VIRTUAL_PREFIX}/packageA/common`)
  })

  it('hoist 将单分包单静态引用的 vendor 内联', () => {
    const moduleId = `${ROOT}/node_modules/pkg/index.js`
    const importerId = `${ROOT}/packageA/pages/index.ts`
    const result = resolveSharedChunkName({
      id: moduleId,
      ctx: createCtx({
        [moduleId]: [importerId],
      }),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'hoist',
      isVendor: id => id === moduleId,
    })

    expect(result).toBeUndefined()
  })

  it('hoist 将主包单动态引用的 vendor 留在根 vendors 桶', () => {
    const moduleId = `${ROOT}/node_modules/pkg/index.js`
    const importerId = `${ROOT}/pages/index.ts`
    const result = resolveSharedChunkName({
      id: moduleId,
      ctx: createCtx({
        [moduleId]: {
          importers: [],
          dynamicImporters: [importerId],
        },
      }),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'hoist',
      isVendor: id => id === moduleId,
    })

    expect(result).toBe('vendors')
  })

  it('hoist 将同一页面静态与动态引用的 vendor 留在分包 vendors 桶', () => {
    const moduleId = `${ROOT}/node_modules/pkg/index.js`
    const importerId = `${ROOT}/packageA/pages/index.ts`
    const result = resolveSharedChunkName({
      id: moduleId,
      ctx: createCtx({
        [moduleId]: {
          importers: [importerId],
          dynamicImporters: [importerId],
        },
      }),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'hoist',
      isVendor: id => id === moduleId,
    })

    expect(result).toBe('packageA/vendors')
  })

  it('hoist 将单分包动态引用的 vendor 留在分包 vendors 桶', () => {
    const moduleId = `${ROOT}/node_modules/pkg/index.js`
    const importerId = `${ROOT}/packageA/pages/index.ts`
    const result = resolveSharedChunkName({
      id: moduleId,
      ctx: createCtx({
        [moduleId]: {
          importers: [],
          dynamicImporters: [importerId],
        },
      }),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'hoist',
      isVendor: id => id === moduleId,
    })

    expect(result).toBe('packageA/vendors')
  })

  it('routes hoisted vendor take chunks into the sub-package vendor bucket', () => {
    const moduleId = `${ROOT}/node_modules/pkg/index.js`
    const importerId = `${ROOT}/packageA/foo.ts`
    const graph: ImportGraph = {
      [moduleId]: [importerId],
      [importerId]: [],
    }

    markTakeModuleImporter(moduleId, importerId)
    const result = resolveSharedChunkName({
      id: moduleId,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'hoist',
      isVendor: id => id === moduleId,
    })

    expect(result).toBe(`${SHARED_CHUNK_VIRTUAL_PREFIX}/packageA/vendors`)
  })

  it('在策略为 hoist 时会提炼到主包', () => {
    const graph: ImportGraph = {
      [`${ROOT}/utils.ts`]: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageB/bar.ts`],
    }
    const result = resolveSharedChunkName({
      id: `${ROOT}/utils.ts`,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'hoist',
    })

    expect(result).toBe('common')
  })

  it('默认策略会将跨分包模块提炼到主包', () => {
    const graph: ImportGraph = {
      [`${ROOT}/utils.ts`]: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageB/bar.ts`],
    }
    const result = resolveSharedChunkName({
      id: `${ROOT}/utils.ts`,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
    })

    expect(result).toBe('common')
  })

  it('path 模式会校验只有一个静态引用方时的跨包动态引用', () => {
    const moduleId = `${ROOT}/packageA/shared.ts`

    expect(() => resolveSharedChunkName({
      id: moduleId,
      ctx: createCtx({
        [moduleId]: {
          importers: [`${ROOT}/packageA/pages/foo.ts`],
          dynamicImporters: [`${ROOT}/pages/index/index.ts`],
        },
      }),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'duplicate',
      sharedMode: 'path',
    })).toThrow('[分包]')
  })

  it('hoist 策略会根据模块所在分包生成对应的 common chunk', () => {
    const graph: ImportGraph = {
      [`${ROOT}/packageA/utils.ts`]: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageA/bar.ts`],
    }

    const result = resolveSharedChunkName({
      id: `${ROOT}/packageA/utils.ts`,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
    })

    expect(result).toBe('packageA/common')
  })

  it('hoist 策略会阻止跨分包引用分包内的模块', () => {
    const graph: ImportGraph = {
      [`${ROOT}/packageA/utils.ts`]: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageB/bar.ts`],
      [`${ROOT}/packageA/foo.ts`]: [],
      [`${ROOT}/packageB/bar.ts`]: [],
    }

    expect(() => resolveSharedChunkName({
      id: `${ROOT}/packageA/utils.ts`,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
    })).toThrow('[分包]')
  })

  it('still hoists when main package participates', () => {
    const graph: ImportGraph = {
      [`${ROOT}/utils.ts`]: [`${ROOT}/packageA/foo.ts`, `${ROOT}/app.ts`],
      [`${ROOT}/packageA/foo.ts`]: [],
      [`${ROOT}/app.ts`]: [],
    }
    const result = resolveSharedChunkName({
      id: `${ROOT}/utils.ts`,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA'],
      strategy: 'duplicate',
    })

    expect(result).toBe('common')
  })

  it('ignores pseudo main importers that are only referenced by sub-packages', () => {
    const graph: ImportGraph = {
      [`${ROOT}/utils.ts`]: [
        `${ROOT}/packageA/foo.ts`,
        `${ROOT}/packageB/bar.ts`,
        `${ROOT}/action/test2.ts`,
      ],
      [`${ROOT}/packageA/foo.ts`]: [],
      [`${ROOT}/packageB/bar.ts`]: [],
      [`${ROOT}/action/test2.ts`]: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageB/bar.ts`],
    }

    const result = resolveSharedChunkName({
      id: `${ROOT}/utils.ts`,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'duplicate',
    })

    expect(result).toBe(`${SHARED_CHUNK_VIRTUAL_PREFIX}/packageA+packageB/common`)
  })

  it.each([
    { left: ['pkg/a', 'other'], right: ['pkg_a', 'other'] },
    { left: ['a', 'b+c'], right: ['a+b', 'c'] },
    { left: ['a_b', 'c'], right: ['a', 'b_c'] },
    { left: ['pkg/a', 'other'], right: ['pkg~002fa', 'other'] },
  ])('distinguishes consumer roots $left from $right regardless of importer order', ({ left, right }) => {
    const subPackageRoots = [...new Set([...left, ...right])]
    const resolveName = (module: string, consumerRoots: string[], take = false) => {
      const id = `${ROOT}/${module}.ts`
      const importers = consumerRoots.map(root => `${ROOT}/${root}/page.ts`)
      if (take) {
        for (const importer of importers) {
          markTakeModuleImporter(id, importer)
        }
      }
      return resolveSharedChunkName({
        id,
        ctx: createCtx({ [id]: importers }),
        relativeAbsoluteSrcRoot,
        subPackageRoots,
        strategy: take ? 'hoist' : 'duplicate',
      })
    }

    const leftName = resolveName('left', left)
    const rightName = resolveName('right', right)

    expect(leftName).toMatch(/^weapp_shared_virtual\/.+\/common$/)
    expect(rightName).toMatch(/^weapp_shared_virtual\/.+\/common$/)
    expect(leftName).not.toBe(rightName)
    // Rolldown 会将 `+` 转成 `_`，但不能让原来不同的组名在转换后重合。
    expect(leftName?.replaceAll('+', '_')).not.toBe(rightName?.replaceAll('+', '_'))
    expect(resolveName('leftReordered', [...left].reverse())).toBe(leftName)
    expect(resolveName('takeLeft', left, true)).toBe(leftName)
    expect(resolveName('takeRight', right, true)).toBe(rightName)
  })

  it('forceDuplicatePatterns allow overriding missing importer graphs', () => {
    const graph: ImportGraph = {
      [`${ROOT}/utils.ts`]: [
        `${ROOT}/packageA/foo.ts`,
        `${ROOT}/packageB/bar.ts`,
        `${ROOT}/action/test2.ts`,
      ],
      [`${ROOT}/packageA/foo.ts`]: [],
      [`${ROOT}/packageB/bar.ts`]: [],
      // 说明：test2.ts 故意不记录 importers，用于覆盖缺失导入图的场景
    }

    const result = resolveSharedChunkName({
      id: `${ROOT}/utils.ts`,
      ctx: createCtx(graph),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'duplicate',
      forceDuplicateTester: (relativeId, _absoluteId) => relativeId.startsWith('action/'),
    })

    expect(result).toBe(`${SHARED_CHUNK_VIRTUAL_PREFIX}/packageA+packageB/common`)
  })
})

describe('applySharedChunkStrategy', () => {
  it('duplicates shared chunks into each sub-package and rewrites importers', () => {
    const sharedFileName = `${SHARED_CHUNK_VIRTUAL_PREFIX}/packageA+packageB/common.js`
    const sharedChunk: OutputChunk = {
      type: 'chunk',
      code: '// shared chunk',
      fileName: sharedFileName,
      name: 'common',
      modules: {},
      imports: [],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sharedFileName}.map`,
      preliminaryFileName: sharedFileName,
    }

    const importerAFile = 'packageA/index.js'
    const importerBFile = 'packageB/index.js'
    const importerACode = `const shared = require('../${sharedFileName}');`
    const importerBCode = `const shared = require('../${sharedFileName}');`
    const importerA: OutputChunk = {
      type: 'chunk',
      code: importerACode,
      fileName: importerAFile,
      name: 'packageA/pages/index',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${importerAFile}.map`,
      preliminaryFileName: importerAFile,
    }

    const importerB: OutputChunk = {
      type: 'chunk',
      code: importerBCode,
      fileName: importerBFile,
      name: 'packageB/pages/home',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${importerBFile}.map`,
      preliminaryFileName: importerBFile,
    }

    const bundle: OutputBundle = {
      [sharedFileName]: sharedChunk,
      [importerAFile]: importerA,
      [importerBFile]: importerB,
    }

    const emitted: Array<{ fileName: string, source: string }> = []
    const duplicateEvents: SharedChunkDuplicatePayload[] = []
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (file: { type: 'asset', fileName?: string, source: any }) => {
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applySharedChunkStrategy.call(pluginContext, bundle, {
      strategy: 'duplicate',
      subPackageRoots: ['packageA', 'packageB'],
      onDuplicate: (event) => {
        duplicateEvents.push(event)
      },
    })

    const packageAChunkName = `packageA/${SUB_PACKAGE_SHARED_DIR}/common.js`
    const packageBChunkName = `packageB/${SUB_PACKAGE_SHARED_DIR}/common.js`

    expect(emitted.map(file => file.fileName)).toEqual(
      expect.arrayContaining([packageAChunkName, packageBChunkName]),
    )
    expect(bundle[sharedFileName]).toBeUndefined()

    const importerAChunk = bundle[importerAFile]
    const importerBChunk = bundle[importerBFile]
    expect(importerAChunk?.type).toBe('chunk')
    expect(importerBChunk?.type).toBe('chunk')

    if (importerAChunk?.type === 'chunk') {
      expect(importerAChunk.imports).toContain(packageAChunkName)
      const importPattern = new RegExp(`require\\((['\`])(?:\\.\\/|\\.\\.\\/)${SUB_PACKAGE_SHARED_DIR}/common.js\\1\\)`)
      expect(importerAChunk.code).toMatch(importPattern)
    }

    if (importerBChunk?.type === 'chunk') {
      expect(importerBChunk.imports).toContain(packageBChunkName)
      const importPattern = new RegExp(`require\\((['\`])(?:\\.\\/|\\.\\.\\/)${SUB_PACKAGE_SHARED_DIR}/common.js\\1\\)`)
      expect(importerBChunk.code).toMatch(importPattern)
    }

    expect(duplicateEvents).toHaveLength(1)
    expect(duplicateEvents[0].sharedFileName).toBe(sharedFileName)
    expect(duplicateEvents[0].duplicates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fileName: packageAChunkName,
          importers: expect.arrayContaining([importerAFile]),
        }),
        expect.objectContaining({
          fileName: packageBChunkName,
          importers: expect.arrayContaining([importerBFile]),
        }),
      ]),
    )
    const expectedChunkBytes = Buffer.byteLength(sharedChunk.code, 'utf8')
    expect(duplicateEvents[0].chunkBytes).toBe(expectedChunkBytes)
    expect(duplicateEvents[0].redundantBytes).toBe(expectedChunkBytes)
    expect(duplicateEvents[0].ignoredMainImporters).toBeUndefined()
  })

  it('does not fallback to main package when virtual shared chunk only has subpackage importers', () => {
    const sharedFileName = `${SHARED_CHUNK_VIRTUAL_PREFIX}/subpackages_item+subpackages_user/common.js`
    const sharedChunk: OutputChunk = {
      type: 'chunk',
      code: 'const runtime = require("../../rolldown-runtime.js");const root = require("../../common.js");',
      fileName: sharedFileName,
      name: 'common',
      modules: {},
      imports: ['rolldown-runtime.js', 'common.js'],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sharedFileName}.map`,
      preliminaryFileName: sharedFileName,
    }

    const importerItemFile = 'subpackages/item/index.js'
    const importerUserFile = 'subpackages/user/index.js'
    const importerItem: OutputChunk = {
      type: 'chunk',
      code: `const shared = require('../../${sharedFileName}');`,
      fileName: importerItemFile,
      name: 'subpackages/item/index',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${importerItemFile}.map`,
      preliminaryFileName: importerItemFile,
    }

    const importerUser: OutputChunk = {
      type: 'chunk',
      code: `const shared = require('../../${sharedFileName}');`,
      fileName: importerUserFile,
      name: 'subpackages/user/index',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${importerUserFile}.map`,
      preliminaryFileName: importerUserFile,
    }

    const bundle: OutputBundle = {
      [sharedFileName]: sharedChunk,
      [importerItemFile]: importerItem,
      [importerUserFile]: importerUser,
    }

    const emitted: Array<{ fileName: string, source: string }> = []
    const duplicateEvents: SharedChunkDuplicatePayload[] = []
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (file: { type: 'asset', fileName?: string, source: any }) => {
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applySharedChunkStrategy.call(pluginContext, bundle, {
      strategy: 'duplicate',
      subPackageRoots: ['subpackages/item', 'subpackages/user'],
      onDuplicate: event => duplicateEvents.push(event),
    })

    const itemSharedFile = `subpackages/item/${SUB_PACKAGE_SHARED_DIR}/common.js`
    const userSharedFile = `subpackages/user/${SUB_PACKAGE_SHARED_DIR}/common.js`
    expect(emitted.map(entry => entry.fileName)).toEqual(expect.arrayContaining([itemSharedFile, userSharedFile]))
    expect(bundle[sharedFileName]).toBeUndefined()

    const itemSharedSource = emitted.find(entry => entry.fileName === itemSharedFile)?.source
    const userSharedSource = emitted.find(entry => entry.fileName === userSharedFile)?.source
    expect(itemSharedSource).toContain('require("../rolldown-runtime.js")')
    expect(userSharedSource).toContain('require("../rolldown-runtime.js")')
    expect(itemSharedSource).toContain('require("../../../common.js")')
    expect(userSharedSource).toContain('require("../../../common.js")')
    expect(itemSharedSource).not.toContain('require("../../common.js")')
    expect(userSharedSource).not.toContain('require("../../common.js")')
    expect(itemSharedSource).not.toMatch(/require\((['"`]).*subpackages_item.*subpackages_user\/common\.js\1\)/)
    expect(userSharedSource).not.toMatch(/require\((['"`]).*subpackages_item.*subpackages_user\/common\.js\1\)/)
    expect(duplicateEvents).toHaveLength(1)
    expect(duplicateEvents[0].requiresRuntimeLocalization).toBe(true)
  })

  it('localizes non-virtual sub-package chunk when imported by another sub-package', () => {
    const sharedFileName = 'packageB/common.js'
    const sharedChunk: OutputChunk = {
      type: 'chunk',
      code: 'const runtime = require("../rolldown-runtime.js");',
      fileName: sharedFileName,
      name: 'packageB/common',
      modules: {},
      imports: ['packageB/rolldown-runtime.js'],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sharedFileName}.map`,
      preliminaryFileName: sharedFileName,
    }

    const crossImporterFile = 'packageA/pages/index.js'
    const sameRootImporterFile = 'packageB/pages/index.js'
    const crossImporter: OutputChunk = {
      type: 'chunk',
      code: 'const shared = require("../../packageB/common.js");',
      fileName: crossImporterFile,
      name: 'packageA/pages/index',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${crossImporterFile}.map`,
      preliminaryFileName: crossImporterFile,
    }
    const sameRootImporter: OutputChunk = {
      type: 'chunk',
      code: 'const shared = require("../common.js");',
      fileName: sameRootImporterFile,
      name: 'packageB/pages/index',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sameRootImporterFile}.map`,
      preliminaryFileName: sameRootImporterFile,
    }
    const bundle: OutputBundle = {
      [sharedFileName]: sharedChunk,
      [crossImporterFile]: crossImporter,
      [sameRootImporterFile]: sameRootImporter,
    }

    const emitted: Array<{ fileName: string, source: string }> = []
    const duplicateEvents: SharedChunkDuplicatePayload[] = []
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (file: { type: 'asset', fileName?: string, source: any }) => {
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applySharedChunkStrategy.call(pluginContext, bundle, {
      strategy: 'duplicate',
      subPackageRoots: ['packageA', 'packageB'],
      onDuplicate: (event) => {
        duplicateEvents.push(event)
      },
    })

    const duplicatedFileName = `packageA/${SUB_PACKAGE_SHARED_DIR}/packageB.common.js`
    expect(emitted.map(item => item.fileName)).toContain(duplicatedFileName)

    const crossImporterChunk = bundle[crossImporterFile]
    const sameRootImporterChunk = bundle[sameRootImporterFile]
    expect(crossImporterChunk?.type).toBe('chunk')
    expect(sameRootImporterChunk?.type).toBe('chunk')

    if (crossImporterChunk?.type === 'chunk') {
      expect(crossImporterChunk.imports).toContain(duplicatedFileName)
      expect(crossImporterChunk.code).toContain(`../${SUB_PACKAGE_SHARED_DIR}/packageB.common.js`)
      expect(crossImporterChunk.code).not.toContain('../../packageB/common.js')
    }

    if (sameRootImporterChunk?.type === 'chunk') {
      expect(sameRootImporterChunk.imports).toContain(sharedFileName)
      expect(sameRootImporterChunk.code).toContain('../common.js')
    }

    expect(bundle[sharedFileName]).toBeDefined()
    expect(duplicateEvents.some(event => event.sharedFileName === sharedFileName)).toBe(true)
  })

  it('rewrites non-runtime import paths when localizing cross-subpackage chunks', () => {
    const sharedFileName = 'pages/coupon/common.js'
    const sharedChunk: OutputChunk = {
      type: 'chunk',
      code: 'const runtime = require("./rolldown-runtime.js");const root = require("../../common.js");',
      fileName: sharedFileName,
      name: 'pages/coupon/common',
      modules: {},
      imports: ['pages/coupon/rolldown-runtime.js', 'common.js'],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sharedFileName}.map`,
      preliminaryFileName: sharedFileName,
    }

    const crossImporterFile = 'pages/user/person-info/index.js'
    const sameRootImporterFile = 'pages/coupon/coupon-detail/index.js'
    const crossImporter: OutputChunk = {
      type: 'chunk',
      code: 'const shared = require("../../coupon/common.js");',
      fileName: crossImporterFile,
      name: 'pages/user/person-info/index',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${crossImporterFile}.map`,
      preliminaryFileName: crossImporterFile,
    }
    const sameRootImporter: OutputChunk = {
      type: 'chunk',
      code: 'const shared = require("../common.js");',
      fileName: sameRootImporterFile,
      name: 'pages/coupon/coupon-detail/index',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sameRootImporterFile}.map`,
      preliminaryFileName: sameRootImporterFile,
    }
    const bundle: OutputBundle = {
      [sharedFileName]: sharedChunk,
      [crossImporterFile]: crossImporter,
      [sameRootImporterFile]: sameRootImporter,
    }

    const emitted: Array<{ fileName: string, source: string }> = []
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (file: { type: 'asset', fileName?: string, source: any }) => {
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applySharedChunkStrategy.call(pluginContext, bundle, {
      strategy: 'duplicate',
      subPackageRoots: ['pages/user', 'pages/coupon'],
    })

    const duplicatedFileName = `pages/user/${SUB_PACKAGE_SHARED_DIR}/pages_coupon.common.js`
    const localizedChunk = emitted.find(item => item.fileName === duplicatedFileName)
    expect(localizedChunk).toBeDefined()
    expect(localizedChunk?.source).toContain('require("../rolldown-runtime.js")')
    expect(localizedChunk?.source).toContain('require("../../../common.js")')

    const crossImporterChunk = bundle[crossImporterFile]
    expect(crossImporterChunk?.type).toBe('chunk')
    if (crossImporterChunk?.type === 'chunk') {
      expect(crossImporterChunk.code).toContain('../weapp-shared/pages_coupon.common.js')
      expect(crossImporterChunk.code).not.toContain('../../coupon/common.js')
    }
  })

  it('marks cross-subpackage duplicated chunks for runtime localization in target roots', () => {
    const sharedFileName = 'subpackages/item/common.js'
    const sharedChunk: OutputChunk = {
      type: 'chunk',
      code: 'const runtime = require("../rolldown-runtime.js");',
      fileName: sharedFileName,
      name: 'subpackages/item/common',
      modules: {},
      imports: ['subpackages/item/rolldown-runtime.js'],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sharedFileName}.map`,
      preliminaryFileName: sharedFileName,
    }

    const crossImporterFile = 'subpackages/user/register/form.js'
    const crossImporter: OutputChunk = {
      type: 'chunk',
      code: 'const shared = require("../../item/common.js");',
      fileName: crossImporterFile,
      name: 'subpackages/user/register/form',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${crossImporterFile}.map`,
      preliminaryFileName: crossImporterFile,
    }

    const sameRootImporterFile = 'subpackages/item/login-required/index.js'
    const sameRootImporter: OutputChunk = {
      type: 'chunk',
      code: 'const shared = require("../common.js");',
      fileName: sameRootImporterFile,
      name: 'subpackages/item/login-required/index',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sameRootImporterFile}.map`,
      preliminaryFileName: sameRootImporterFile,
    }

    const runtimeFileName = 'rolldown-runtime.js'
    const runtimeChunk: OutputChunk = {
      type: 'chunk',
      code: '// runtime chunk',
      fileName: runtimeFileName,
      name: 'rolldown-runtime',
      modules: {},
      imports: [],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${runtimeFileName}.map`,
      preliminaryFileName: runtimeFileName,
    }

    const bundle: OutputBundle = {
      [runtimeFileName]: runtimeChunk,
      [sharedFileName]: sharedChunk,
      [crossImporterFile]: crossImporter,
      [sameRootImporterFile]: sameRootImporter,
    }

    const emitted: Array<{ fileName: string, source: string }> = []
    const duplicateEvents: SharedChunkDuplicatePayload[] = []
    const runtimeDuplicateEvents: RuntimeChunkDuplicatePayload[] = []
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (file: { type: 'asset', fileName?: string, source: any }) => {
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applySharedChunkStrategy.call(pluginContext, bundle, {
      strategy: 'duplicate',
      subPackageRoots: ['subpackages/item', 'subpackages/user'],
      onDuplicate: event => duplicateEvents.push(event),
    })

    const runtimeLocalizationRoots = new Set<string>()
    for (const event of duplicateEvents) {
      if (!event.requiresRuntimeLocalization) {
        continue
      }
      for (const { fileName } of event.duplicates) {
        const match = fileName.startsWith('subpackages/item/')
          ? 'subpackages/item'
          : fileName.startsWith('subpackages/user/')
            ? 'subpackages/user'
            : null
        if (match) {
          runtimeLocalizationRoots.add(match)
        }
      }
    }

    applyRuntimeChunkLocalization.call(pluginContext, bundle, {
      subPackageRoots: ['subpackages/item', 'subpackages/user'],
      forceRoots: runtimeLocalizationRoots,
      onDuplicate: event => runtimeDuplicateEvents.push(event),
    })

    const duplicatedSharedFile = `subpackages/user/${SUB_PACKAGE_SHARED_DIR}/subpackages_item.common.js`
    const duplicatedRuntimeFile = 'subpackages/user/rolldown-runtime.js'
    expect(emitted.map(item => item.fileName)).toContain(duplicatedSharedFile)
    expect(emitted.map(item => item.fileName)).toContain(duplicatedRuntimeFile)

    const duplicatedSharedSource = emitted.find(item => item.fileName === duplicatedSharedFile)?.source
    expect(duplicatedSharedSource).toContain('require("../rolldown-runtime.js")')
    expect(runtimeDuplicateEvents).toHaveLength(1)
    expect(runtimeDuplicateEvents[0].duplicates.map(item => item.fileName)).toContain(duplicatedRuntimeFile)
  })

  it('rewrites runtime import when duplicating shared chunk asset into sub-package', () => {
    const sharedFileName = `${SHARED_CHUNK_VIRTUAL_PREFIX}/pages/order/common.js`
    const sharedChunk: OutputChunk = {
      type: 'chunk',
      code: 'const runtime = require("../../rolldown-runtime.js");',
      fileName: sharedFileName,
      name: 'common',
      modules: {},
      imports: ['rolldown-runtime.js'],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sharedFileName}.map`,
      preliminaryFileName: sharedFileName,
    }

    const importerFile = 'pages/order/order-confirm/index.js'
    const importer: OutputChunk = {
      type: 'chunk',
      code: `const shared = require("../../${sharedFileName}");`,
      fileName: importerFile,
      name: 'pages/order/order-confirm/index',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${importerFile}.map`,
      preliminaryFileName: importerFile,
    }

    const bundle: OutputBundle = {
      [sharedFileName]: sharedChunk,
      [importerFile]: importer,
    }

    const emitted = new Map<string, string>()
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (file: { type: 'asset', fileName?: string, source: any }) => {
        if (file.type === 'asset' && file.fileName) {
          emitted.set(file.fileName, String(file.source))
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applySharedChunkStrategy.call(pluginContext, bundle, {
      strategy: 'duplicate',
      subPackageRoots: ['pages/order'],
    })

    const duplicatedSharedFile = `pages/order/${SUB_PACKAGE_SHARED_DIR}/common.js`
    expect(emitted.has(duplicatedSharedFile)).toBe(true)
    expect(emitted.get(duplicatedSharedFile)).toContain('require("../rolldown-runtime.js")')
  })

  it('retains main chunk when take directive duplicates to sub-packages', () => {
    const moduleId = `${ROOT}/utils.ts`
    const takeImporter = `${ROOT}/packageA/index.js`
    const sharedName = `${SHARED_CHUNK_VIRTUAL_PREFIX}/packageA/common`
    markTakeModuleImporter(moduleId, takeImporter)
    const resolvedShared = resolveSharedChunkName({
      id: moduleId,
      ctx: createCtx({
        [moduleId]: [takeImporter, `${ROOT}/app.ts`],
        [takeImporter]: [],
        [`${ROOT}/app.ts`]: [],
      }),
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA'],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
    })
    expect(resolvedShared).toBe(sharedName)
    const sharedFileName = `${sharedName}.js`

    const sharedChunk: OutputChunk = {
      type: 'chunk',
      code: '// shared chunk',
      fileName: sharedFileName,
      name: 'common',
      modules: { [moduleId]: { renderedLength: 0 } } as any,
      imports: [],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [moduleId],
      map: null,
      sourcemapFileName: `${sharedFileName}.map`,
      preliminaryFileName: sharedFileName,
    }

    const importerAFile = 'packageA/index.js'
    const importerAppFile = 'app.js'
    const importerA: OutputChunk = {
      type: 'chunk',
      code: `require('../${sharedFileName}')`,
      fileName: importerAFile,
      name: 'packageA/pages/index',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${importerAFile}.map`,
      preliminaryFileName: importerAFile,
    }

    const importerApp: OutputChunk = {
      type: 'chunk',
      code: `require('./${sharedFileName}')`,
      fileName: importerAppFile,
      name: 'app',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${importerAppFile}.map`,
      preliminaryFileName: importerAppFile,
    }

    const bundle: OutputBundle = {
      [sharedFileName]: sharedChunk,
      [importerAFile]: importerA,
      [importerAppFile]: importerApp,
    }

    const duplicateEvents: SharedChunkDuplicatePayload[] = []
    const emitted: Array<{ fileName: string }> = []
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (file: { type: 'asset', fileName?: string }) => {
        if (file.type === 'asset' && file.fileName) {
          emitted.push({ fileName: file.fileName })
        }
        return file.fileName ?? ''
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applySharedChunkStrategy.call(pluginContext, bundle, {
      strategy: 'hoist',
      subPackageRoots: ['packageA'],
      onDuplicate: event => duplicateEvents.push(event),
    })

    expect(duplicateEvents).toHaveLength(1)
    expect(duplicateEvents[0].retainedInMain).toBe(true)
    const duplicatedFiles = duplicateEvents[0].duplicates.map(entry => entry.fileName)
    expect(duplicatedFiles.length).toBe(1)
    expect(bundle[`${sharedName}.js`]).toBeDefined()
    expect(emitted.map(item => item.fileName)).toContain(duplicatedFiles[0])

    const retainedChunkName = 'packageA/common.js'
    const importerAppChunk = bundle[importerAppFile]
    expect(importerAppChunk?.type).toBe('chunk')
    if (importerAppChunk?.type === 'chunk') {
      expect(importerAppChunk.imports).toContain(retainedChunkName)
      expect(importerAppChunk.code).toContain(`require('./${retainedChunkName}')`)
    }
  })

  it('composes duplicated chunk rewrites with sourcemaps stored as assets', () => {
    const sharedFileName = `${SHARED_CHUNK_VIRTUAL_PREFIX}/packageA+packageB/common.js`
    const source = 'src/common.ts'
    const sharedCode = [
      'const runtime = require("../../rolldown-runtime.js"); const value = originalValue',
      'Page({ value })',
    ].join('\n')
    const sharedMapSource = JSON.stringify(new MagicString(sharedCode).generateMap({
      hires: true,
      includeContent: true,
      source,
    }))
    const sharedChunk: OutputChunk = {
      type: 'chunk',
      code: sharedCode,
      fileName: sharedFileName,
      name: 'common',
      modules: {},
      imports: ['rolldown-runtime.js'],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sharedFileName}.map`,
      preliminaryFileName: sharedFileName,
    }

    const importerFiles = ['packageA/index.js', 'packageB/index.js']
    const bundle: OutputBundle = {
      [sharedFileName]: sharedChunk,
      [`${sharedFileName}.map`]: {
        type: 'asset',
        source: sharedMapSource,
        names: [],
        needsCodeReference: false,
      } as any,
    }

    for (const importerFile of importerFiles) {
      bundle[importerFile] = {
        type: 'chunk',
        code: `require('../${sharedFileName}')`,
        fileName: importerFile,
        name: importerFile.replace(/\.js$/, ''),
        modules: {},
        imports: [sharedFileName],
        dynamicImports: [],
        exports: [],
        isEntry: true,
        facadeModuleId: null,
        isDynamicEntry: false,
        moduleIds: [],
        map: null,
        sourcemapFileName: `${importerFile}.map`,
        preliminaryFileName: importerFile,
      }
    }

    const emitted: Array<{ fileName: string, source: string }> = []
    const duplicateEvents: SharedChunkDuplicatePayload[] = []
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (file: { type: 'asset', fileName?: string, source: any }) => {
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applySharedChunkStrategy.call(pluginContext, bundle, {
      strategy: 'duplicate',
      subPackageRoots: ['packageA', 'packageB'],
      onDuplicate: (event) => {
        duplicateEvents.push(event)
      },
    })

    const expectedChunkNames = importerFiles.map(file => `${path.dirname(file)}/${SUB_PACKAGE_SHARED_DIR}/common.js`)

    for (const chunkName of expectedChunkNames) {
      expect(emitted.map(item => item.fileName)).toContain(chunkName)
      expect(emitted.map(item => item.fileName)).toContain(`${chunkName}.map`)

      const duplicatedChunk = emitted.find(item => item.fileName === chunkName)
      const duplicatedMap = emitted.find(item => item.fileName === `${chunkName}.map`)
      expect(duplicatedChunk?.source).toContain('require("../rolldown-runtime.js")')
      const marker = 'originalValue'
      const generatedIndex = duplicatedChunk?.source.indexOf(marker) ?? -1
      expect(generatedIndex).toBeGreaterThanOrEqual(0)
      const generatedPrefix = duplicatedChunk?.source.slice(0, generatedIndex) ?? ''
      const generatedLines = generatedPrefix.split('\n')
      const originalPosition = originalPositionFor(new TraceMap(JSON.parse(duplicatedMap?.source ?? '')), {
        column: generatedLines[generatedLines.length - 1]?.length ?? 0,
        line: generatedLines.length,
      })
      expect(originalPosition).toMatchObject({
        source,
        line: 1,
        column: sharedCode.indexOf(marker),
      })
    }

    expect(bundle[`${sharedFileName}.map`]).toBeUndefined()
    expect(duplicateEvents).toHaveLength(1)
  })

  it('handles multi-sub-package shared chunk without leaving virtual artifacts', () => {
    const sharedFileName = `${SHARED_CHUNK_VIRTUAL_PREFIX}/pages/index1_pages/index2_pages/index3/common.js`
    const sharedChunk: OutputChunk = {
      type: 'chunk',
      code: '// shared chunk duplicated into sub-packages',
      fileName: sharedFileName,
      name: 'common',
      modules: {},
      imports: [],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: {
        version: 3,
        file: 'common.js',
        sources: ['common.ts'],
        names: [],
        mappings: '',
      } as any,
      sourcemapFileName: `${sharedFileName}.map`,
      preliminaryFileName: sharedFileName,
    }

    const importerFiles = [
      'pages/index1/index.js',
      'pages/index2/index.js',
      'pages/index3/index.js',
    ]
    const bundle: OutputBundle = {
      [sharedFileName]: sharedChunk,
      [`${sharedFileName}.map`]: {
        type: 'asset',
        source: '{"version":3,"sources":["common.ts"],"mappings":""}',
        names: [],
        needsCodeReference: false,
      } as any,
    }

    for (const importerFile of importerFiles) {
      bundle[importerFile] = {
        type: 'chunk',
        code: `require('../../${sharedFileName}')`,
        fileName: importerFile,
        name: importerFile.replace(/\.js$/, ''),
        modules: {},
        imports: [],
        dynamicImports: [],
        exports: [],
        isEntry: true,
        facadeModuleId: null,
        isDynamicEntry: false,
        moduleIds: [],
        map: null,
        sourcemapFileName: `${importerFile}.map`,
        preliminaryFileName: importerFile,
      }
    }

    const emitted: Array<{ fileName: string, source: string }> = []
    const duplicateEvents: SharedChunkDuplicatePayload[] = []
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (file: { type: 'asset', fileName?: string, source: any }) => {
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applySharedChunkStrategy.call(pluginContext, bundle, {
      strategy: 'duplicate',
      subPackageRoots: ['pages/index1', 'pages/index2', 'pages/index3'],
      onDuplicate: (event) => {
        duplicateEvents.push(event)
      },
    })

    expect(Object.keys(bundle).some(name => name.startsWith(`${SHARED_CHUNK_VIRTUAL_PREFIX}/`))).toBe(false)
    expect(bundle[sharedFileName]).toBeUndefined()
    expect(bundle[`${sharedFileName}.map`]).toBeUndefined()

    const expectedDuplicates = importerFiles.map(importerFile => ({
      chunkName: `${path.dirname(importerFile)}/${SUB_PACKAGE_SHARED_DIR}/common.js`,
      importerFile,
    }))

    for (const { chunkName, importerFile } of expectedDuplicates) {
      const importerChunk = bundle[importerFile]
      expect(importerChunk?.type).toBe('chunk')
      if (importerChunk?.type === 'chunk') {
        expect(importerChunk.imports).toContain(chunkName)
        expect(importerChunk.code).toContain('./weapp-shared/common.js')
      }

      expect(emitted.map(item => item.fileName)).toContain(chunkName)
      expect(emitted.map(item => item.fileName)).toContain(`${chunkName}.map`)
    }

    expect(duplicateEvents).toHaveLength(1)
    const duplicate = duplicateEvents[0]
    expect(duplicate.duplicates).toHaveLength(3)
    expect(duplicate.sharedFileName).toBe(sharedFileName)
  })

  it('emits fallback event when main package participates', () => {
    const sharedFileName = `${SHARED_CHUNK_VIRTUAL_PREFIX}/packageA+packageB/common.js`
    const sharedChunk: OutputChunk = {
      type: 'chunk',
      code: 'const runtime = require("../../rolldown-runtime.js");',
      fileName: sharedFileName,
      name: 'common',
      modules: {},
      imports: ['rolldown-runtime.js'],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sharedFileName}.map`,
      preliminaryFileName: sharedFileName,
    }

    const importerAFile = 'packageA/index.js'
    const importerAppFile = 'app.js'
    const importerA: OutputChunk = {
      type: 'chunk',
      code: `require('../${sharedFileName}')`,
      fileName: importerAFile,
      name: 'packageA/pages/index',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${importerAFile}.map`,
      preliminaryFileName: importerAFile,
    }

    const importerApp: OutputChunk = {
      type: 'chunk',
      code: `require('./${sharedFileName}')`,
      fileName: importerAppFile,
      name: 'app',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${importerAppFile}.map`,
      preliminaryFileName: importerAppFile,
    }

    const bundle: OutputBundle = {
      [sharedFileName]: sharedChunk,
      [importerAFile]: importerA,
      [importerAppFile]: importerApp,
    }

    const fallbackEvents: Array<{ sharedFileName: string, finalFileName: string, reason: string, importers: string[] }> = []
    const emitted: Array<{ type: string, fileName?: string }> = []
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (input: any) => {
        emitted.push({
          type: input.type,
          fileName: input.fileName,
        })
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applySharedChunkStrategy.call(pluginContext, bundle, {
      strategy: 'duplicate',
      subPackageRoots: ['packageA', 'packageB'],
      onFallback: (event) => {
        fallbackEvents.push(event)
      },
    })

    expect(fallbackEvents).toHaveLength(1)
    expect(fallbackEvents[0].sharedFileName).toBe(sharedFileName)
    expect(fallbackEvents[0].reason).toBe('main-package')
    expect(fallbackEvents[0].finalFileName).toBe('packageA+packageB/common.js')
    expect(fallbackEvents[0].importers).toEqual(expect.arrayContaining([importerAFile, importerAppFile]))

    const expectedFallbackName = 'packageA+packageB/common.js'
    const retainedChunk = bundle[sharedFileName]
    const importerAChunk = bundle[importerAFile]
    const importerAppChunk = bundle[importerAppFile]
    expect(retainedChunk?.type).toBe('chunk')
    expect(importerAChunk?.type).toBe('chunk')
    expect(importerAppChunk?.type).toBe('chunk')
    if (retainedChunk?.type === 'chunk') {
      expect(retainedChunk.code).toContain('require("../rolldown-runtime.js")')
      expect(retainedChunk.code).not.toContain('require("../../rolldown-runtime.js")')
    }
    if (importerAChunk?.type === 'chunk' && importerAppChunk?.type === 'chunk') {
      expect(importerAChunk.imports).toContain(expectedFallbackName)
      expect(importerAChunk.code).toContain(`require('../${expectedFallbackName}')`)
      expect(importerAppChunk.imports).toContain(expectedFallbackName)
      expect(importerAppChunk.code).toContain(`require('./${expectedFallbackName}')`)
    }
  })

  it('moves sourcemap assets when falling back to the main package', () => {
    const sharedFileName = `${SHARED_CHUNK_VIRTUAL_PREFIX}/packageA+packageB/common.js`
    const mapSource = '{"version":3,"sources":["common.ts"],"mappings":""}'
    const sharedChunk: OutputChunk = {
      type: 'chunk',
      code: '// shared chunk',
      fileName: sharedFileName,
      name: 'common',
      modules: {},
      imports: [],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sharedFileName}.map`,
      preliminaryFileName: sharedFileName,
    }

    const importerAFile = 'packageA/index.js'
    const importerAppFile = 'app.js'

    const bundle: OutputBundle = {
      [sharedFileName]: sharedChunk,
      [`${sharedFileName}.map`]: {
        type: 'asset',
        source: mapSource,
        names: [],
        needsCodeReference: false,
      } as any,
      [importerAFile]: {
        type: 'chunk',
        code: `require('../${sharedFileName}')`,
        fileName: importerAFile,
        name: 'packageA/pages/index',
        modules: {},
        imports: [sharedFileName],
        dynamicImports: [],
        exports: [],
        isEntry: true,
        facadeModuleId: null,
        isDynamicEntry: false,
        moduleIds: [],
        map: null,
        sourcemapFileName: `${importerAFile}.map`,
        preliminaryFileName: importerAFile,
      },
      [importerAppFile]: {
        type: 'chunk',
        code: `require('./${sharedFileName}')`,
        fileName: importerAppFile,
        name: 'app',
        modules: {},
        imports: [sharedFileName],
        dynamicImports: [],
        exports: [],
        isEntry: true,
        facadeModuleId: null,
        isDynamicEntry: false,
        moduleIds: [],
        map: null,
        sourcemapFileName: `${importerAppFile}.map`,
        preliminaryFileName: importerAppFile,
      },
    }

    const fallbackEvents: Array<{ sharedFileName: string, finalFileName: string, reason: string, importers: string[] }> = []
    const emitted: Array<{ type: string, fileName?: string }> = []
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (input: any) => {
        emitted.push({
          type: input.type,
          fileName: input.fileName,
        })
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applySharedChunkStrategy.call(pluginContext, bundle, {
      strategy: 'duplicate',
      subPackageRoots: ['packageA', 'packageB'],
      onFallback: (event) => {
        fallbackEvents.push(event)
      },
    })

    const expectedFileName = 'packageA+packageB/common.js'
    expect(fallbackEvents).toHaveLength(1)
    expect(fallbackEvents[0].finalFileName).toBe(expectedFileName)
    expect(bundle[`${sharedFileName}.map`]).toBeUndefined()
    expect(
      emitted.some(entry => entry.type === 'asset' && entry.fileName === `${expectedFileName}.map`),
    ).toBe(true)
  })

  it('propagates ignored main importers via duplicate callback', () => {
    const graph: ImportGraph = {
      [`${ROOT}/utils.ts`]: [
        `${ROOT}/packageA/foo.ts`,
        `${ROOT}/packageB/bar.ts`,
        `${ROOT}/action/test2.ts`,
      ],
      [`${ROOT}/packageA/foo.ts`]: [],
      [`${ROOT}/packageB/bar.ts`]: [],
      [`${ROOT}/action/test2.ts`]: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageB/bar.ts`],
    }

    const ctx = createCtx(graph)
    const sharedName = resolveSharedChunkName({
      id: `${ROOT}/utils.ts`,
      ctx,
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      strategy: 'duplicate',
    })

    expect(sharedName).toBe(`${SHARED_CHUNK_VIRTUAL_PREFIX}/packageA+packageB/common`)
    const sharedFileName = `${sharedName}.js`
    const sharedChunk: OutputChunk = {
      type: 'chunk',
      code: '// shared chunk',
      fileName: sharedFileName,
      name: 'common',
      modules: {},
      imports: [],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${sharedFileName}.map`,
      preliminaryFileName: sharedFileName,
    }

    const importerAFile = 'packageA/index.js'
    const importerBFile = 'packageB/index.js'
    const importerA: OutputChunk = {
      type: 'chunk',
      code: `require('../${sharedFileName}')`,
      fileName: importerAFile,
      name: 'packageA/pages/index',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${importerAFile}.map`,
      preliminaryFileName: importerAFile,
    }

    const importerB: OutputChunk = {
      type: 'chunk',
      code: `require('../${sharedFileName}')`,
      fileName: importerBFile,
      name: 'packageB/pages/home',
      modules: {},
      imports: [sharedFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${importerBFile}.map`,
      preliminaryFileName: importerBFile,
    }

    const bundle: OutputBundle = {
      [sharedFileName]: sharedChunk,
      [importerAFile]: importerA,
      [importerBFile]: importerB,
    }

    const duplicateEvents: SharedChunkDuplicatePayload[] = []

    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: () => '',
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applySharedChunkStrategy.call(pluginContext, bundle, {
      strategy: 'duplicate',
      subPackageRoots: ['packageA', 'packageB'],
      onDuplicate: (event) => {
        duplicateEvents.push(event)
      },
    })

    expect(duplicateEvents).toHaveLength(1)
    expect(duplicateEvents[0].sharedFileName).toBe(sharedFileName)
    expect(duplicateEvents[0].ignoredMainImporters).toEqual(['action/test2.ts'])
  })
})

describe('applyRuntimeChunkLocalization', () => {
  it('duplicates rolldown runtime into sub-package roots and rewrites importers', () => {
    const runtimeFileName = 'rolldown-runtime.js'
    const runtimeChunk: OutputChunk = {
      type: 'chunk',
      code: '// runtime chunk',
      fileName: runtimeFileName,
      name: 'rolldown-runtime',
      modules: {},
      imports: [],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${runtimeFileName}.map`,
      preliminaryFileName: runtimeFileName,
    }

    const mainImporterFile = 'app.js'
    const orderEntryFile = 'pages/order/order-list/index.js'
    const orderCommonFile = 'pages/order/common.js'

    const mainImporter: OutputChunk = {
      type: 'chunk',
      code: `require("./${runtimeFileName}");`,
      fileName: mainImporterFile,
      name: 'app',
      modules: {},
      imports: [runtimeFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${mainImporterFile}.map`,
      preliminaryFileName: mainImporterFile,
    }

    const orderEntryImporter: OutputChunk = {
      type: 'chunk',
      code: `require("../../../${runtimeFileName}");`,
      fileName: orderEntryFile,
      name: 'pages/order/order-list/index',
      modules: {},
      imports: [runtimeFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${orderEntryFile}.map`,
      preliminaryFileName: orderEntryFile,
    }

    const orderCommonImporter: OutputChunk = {
      type: 'chunk',
      code: `require("../../${runtimeFileName}");`,
      fileName: orderCommonFile,
      name: 'pages/order/common',
      modules: {},
      imports: [runtimeFileName],
      dynamicImports: [],
      exports: [],
      isEntry: false,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${orderCommonFile}.map`,
      preliminaryFileName: orderCommonFile,
    }

    const bundle: OutputBundle = {
      [runtimeFileName]: runtimeChunk,
      [mainImporterFile]: mainImporter,
      [orderEntryFile]: orderEntryImporter,
      [orderCommonFile]: orderCommonImporter,
    }

    const emitted: Array<{ fileName: string, source: string }> = []
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (file: { type: 'asset', fileName?: string, source: any }) => {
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applyRuntimeChunkLocalization.call(pluginContext, bundle, {
      subPackageRoots: ['pages/order'],
    })

    expect(emitted).toEqual([
      {
        fileName: 'pages/order/rolldown-runtime.js',
        source: '// runtime chunk',
      },
    ])

    expect(bundle[mainImporterFile]?.type).toBe('chunk')
    expect(bundle[orderEntryFile]?.type).toBe('chunk')
    expect(bundle[orderCommonFile]?.type).toBe('chunk')
    if (bundle[mainImporterFile]?.type === 'chunk') {
      expect(bundle[mainImporterFile].code).toContain(`require("./${runtimeFileName}")`)
      expect(bundle[mainImporterFile].imports).toContain(runtimeFileName)
    }
    if (bundle[orderEntryFile]?.type === 'chunk') {
      expect(bundle[orderEntryFile].code).toContain('require("../rolldown-runtime.js")')
      expect(bundle[orderEntryFile].imports).toContain('pages/order/rolldown-runtime.js')
      expect(bundle[orderEntryFile].imports).not.toContain(runtimeFileName)
    }
    if (bundle[orderCommonFile]?.type === 'chunk') {
      expect(bundle[orderCommonFile].code).toContain('require("./rolldown-runtime.js")')
      expect(bundle[orderCommonFile].imports).toContain('pages/order/rolldown-runtime.js')
      expect(bundle[orderCommonFile].imports).not.toContain(runtimeFileName)
    }
  })

  it('supports runtime emitted as asset and still localizes sub-package references', () => {
    const runtimeFileName = 'rolldown-runtime.js'
    const runtimeAsset: OutputAsset = {
      type: 'asset',
      fileName: runtimeFileName,
      source: '// runtime asset',
      names: [],
      originalFileNames: [],
    }

    const mainImporterFile = 'app.js'
    const orderEntryFile = 'pages/order/order-list/index.js'

    const mainImporter: OutputChunk = {
      type: 'chunk',
      code: `require("./${runtimeFileName}");`,
      fileName: mainImporterFile,
      name: 'app',
      modules: {},
      imports: [runtimeFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${mainImporterFile}.map`,
      preliminaryFileName: mainImporterFile,
    }

    const orderEntryImporter: OutputChunk = {
      type: 'chunk',
      code: `require("../../../${runtimeFileName}");`,
      fileName: orderEntryFile,
      name: 'pages/order/order-list/index',
      modules: {},
      imports: [runtimeFileName],
      dynamicImports: [],
      exports: [],
      isEntry: true,
      facadeModuleId: null,
      isDynamicEntry: false,
      moduleIds: [],
      map: null,
      sourcemapFileName: `${orderEntryFile}.map`,
      preliminaryFileName: orderEntryFile,
    }

    const bundle: OutputBundle = {
      [runtimeFileName]: runtimeAsset,
      [mainImporterFile]: mainImporter,
      [orderEntryFile]: orderEntryImporter,
    }

    const emitted: Array<{ fileName: string, source: string }> = []
    const pluginContext = {
      pluginName: 'test',
      meta: {
        rollupVersion: '0',
        rolldownVersion: '0',
        watchMode: false,
      },
      emitFile: (file: { type: 'asset', fileName?: string, source: any }) => {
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
      error: (e: any) => {
        throw (e instanceof Error ? e : new Error(String(e)))
      },
      warn: () => {},
      info: () => {},
      debug: () => {},
    } as unknown as PluginContext

    applyRuntimeChunkLocalization.call(pluginContext, bundle, {
      subPackageRoots: ['pages/order'],
    })

    expect(emitted).toEqual([
      {
        fileName: 'pages/order/rolldown-runtime.js',
        source: '// runtime asset',
      },
    ])

    expect(bundle[mainImporterFile]?.type).toBe('chunk')
    expect(bundle[orderEntryFile]?.type).toBe('chunk')
    if (bundle[mainImporterFile]?.type === 'chunk') {
      expect(bundle[mainImporterFile].code).toContain(`require("./${runtimeFileName}")`)
      expect(bundle[mainImporterFile].imports).toContain(runtimeFileName)
    }
    if (bundle[orderEntryFile]?.type === 'chunk') {
      expect(bundle[orderEntryFile].code).toContain('require("../rolldown-runtime.js")')
      expect(bundle[orderEntryFile].imports).toContain('pages/order/rolldown-runtime.js')
      expect(bundle[orderEntryFile].imports).not.toContain(runtimeFileName)
    }
  })
})
