import type { OutputBundle, OutputChunk, PluginContext } from 'rolldown'
import type { BuildModuleInfo } from '../../moduleGraph/types'
import * as fc from 'fast-check'
import { posix as path } from 'pathe'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { findChunkImporters } from './bundle'
import { resolveSubPackagePrefix } from './collector'
import {
  __clearSharedChunkDiagnosticsForTest,
  applySharedChunkStrategy,
  markTakeModuleImporter,
  resolveSharedChunkName,
  SHARED_CHUNK_VIRTUAL_PREFIX,
  SUB_PACKAGE_SHARED_DIR,
} from './index'

const PBT_SEED = Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261225)
const PBT_RUNS = Number(process.env.WEAPP_VITE_PBT_RUNS ?? 100)
const SRC_ROOT = '/project/src'

const subPackageSegmentArb = fc.stringMatching(/^[a-z][a-z0-9_-]{1,8}$/)
const subPackageRootArb = fc.oneof(
  subPackageSegmentArb.map(seg => `pkg_${seg}`),
  fc.tuple(subPackageSegmentArb, subPackageSegmentArb).map(([a, b]) => `sub/${a}-${b}`),
)

const uniqueSubPackageRootsArb = fc.uniqueArray(subPackageRootArb, { minLength: 2, maxLength: 4 })
  .filter(roots => roots.every((a, i) => roots.every((b, j) => i === j || (!a.startsWith(`${b}/`) && !b.startsWith(`${a}/`)))))

function createChunk(fileName: string, overrides: Partial<OutputChunk> = {}): OutputChunk {
  return {
    type: 'chunk',
    fileName,
    code: '',
    name: fileName.replace(/\.js$/, '').replace(/\//g, '_'),
    modules: {},
    imports: [],
    dynamicImports: [],
    exports: [],
    isEntry: false,
    facadeModuleId: null,
    isDynamicEntry: false,
    moduleIds: [],
    map: null,
    sourcemapFileName: `${fileName}.map`,
    preliminaryFileName: fileName,
    ...overrides,
  }
}

function relativeToSrc(id: string): string {
  return id.startsWith(`${SRC_ROOT}/`) ? id.slice(SRC_ROOT.length + 1) : id
}

function createGraphContext(modules: Map<string, BuildModuleInfo>) {
  return {
    getModuleInfo(id: string) {
      return modules.get(id) ?? null
    },
  }
}

function createMockPluginContext(bundle: OutputBundle): PluginContext {
  return {
    emitFile: vi.fn((file: any) => {
      if (file.type === 'asset' && file.fileName) {
        bundle[file.fileName] = {
          type: 'asset',
          fileName: file.fileName,
          source: file.source,
          name: file.fileName,
        } as any
      }
      return file.fileName ?? ''
    }),
  } as unknown as PluginContext
}

afterEach(() => {
  __clearSharedChunkDiagnosticsForTest()
})

describe('chunkStrategy property tests', () => {
  it('resolveSharedChunkName is invariant under importer & subPackageRoots permutations', async () => {
    await fc.assert(
      fc.property(
        uniqueSubPackageRootsArb,
        fc.constantFrom<'duplicate' | 'hoist'>('duplicate', 'hoist'),
        fc.boolean(),
        fc.integer({ min: 1, max: 3 }),
        (roots, strategy, includeMain, subConsumerCount) => {
          const usedRoots = roots.slice(0, Math.min(subConsumerCount, roots.length))
          const sharedId = `${SRC_ROOT}/shared/util.ts`
          const importers: string[] = usedRoots.map((root, idx) => `${SRC_ROOT}/${root}/pages/p${idx}.ts`)
          if (includeMain) {
            importers.push(`${SRC_ROOT}/pages/main.ts`)
          }
          // 确保至少两个静态消费者
          if (importers.length < 2) {
            importers.push(`${SRC_ROOT}/${usedRoots[0]}/pages/p_extra.ts`)
          }

          const runWithOrder = (orderedRoots: string[], orderedImporters: string[]) => {
            __clearSharedChunkDiagnosticsForTest()
            const modules = new Map<string, BuildModuleInfo>()
            modules.set(sharedId, {
              id: sharedId,
              importers: orderedImporters,
              dynamicImporters: [],
              isEntry: false,
            } as unknown as BuildModuleInfo)
            for (const imp of orderedImporters) {
              modules.set(imp, {
                id: imp,
                importers: [],
                dynamicImporters: [],
                isEntry: true,
              } as unknown as BuildModuleInfo)
            }
            return resolveSharedChunkName({
              id: sharedId,
              ctx: createGraphContext(modules),
              subPackageRoots: orderedRoots,
              relativeAbsoluteSrcRoot: relativeToSrc,
              strategy,
            })
          }

          const baseline = runWithOrder(roots, importers)
          const reversed = runWithOrder([...roots].reverse(), [...importers].reverse())
          expect(reversed).toBe(baseline)
        },
      ),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('resolveSharedChunkName terminates cleanly on arbitrary cyclic importer graphs', async () => {
    await fc.assert(
      fc.property(
        uniqueSubPackageRootsArb,
        fc.constantFrom<'duplicate' | 'hoist'>('duplicate', 'hoist'),
        fc.integer({ min: 2, max: 5 }),
        fc.array(fc.tuple(fc.nat(4), fc.nat(4)), { minLength: 2, maxLength: 8 }),
        (roots, strategy, nodeCount, edges) => {
          __clearSharedChunkDiagnosticsForTest()
          const nodeIds = Array.from({ length: nodeCount }, (_, idx) => `${SRC_ROOT}/shared/m${idx}.ts`)
          const entryA = `${SRC_ROOT}/${roots[0]}/pages/a.ts`
          const entryB = `${SRC_ROOT}/${roots[1]}/pages/b.ts`

          const importersByNode = new Map<string, Set<string>>()
          for (const id of nodeIds) {
            importersByNode.set(id, new Set())
          }
          // 显式构造至少一个环 m0 <-> m1
          importersByNode.get(nodeIds[0])!.add(nodeIds[1])
          importersByNode.get(nodeIds[1])!.add(nodeIds[0])
          importersByNode.get(nodeIds[0])!.add(entryA)
          importersByNode.get(nodeIds[1])!.add(entryB)

          for (const [fromRaw, toRaw] of edges) {
            const from = nodeIds[fromRaw % nodeCount]
            const to = nodeIds[toRaw % nodeCount]
            importersByNode.get(to)!.add(from)
          }

          const modules = new Map<string, BuildModuleInfo>()
          for (const id of nodeIds) {
            modules.set(id, {
              id,
              importers: Array.from(importersByNode.get(id)!),
              dynamicImporters: [],
              isEntry: false,
            } as unknown as BuildModuleInfo)
          }
          for (const entry of [entryA, entryB]) {
            modules.set(entry, {
              id: entry,
              importers: [],
              dynamicImporters: [],
              isEntry: true,
            } as unknown as BuildModuleInfo)
          }

          const result = resolveSharedChunkName({
            id: nodeIds[0],
            ctx: createGraphContext(modules),
            subPackageRoots: roots,
            relativeAbsoluteSrcRoot: relativeToSrc,
            strategy,
          })
          expect(result === undefined || typeof result === 'string').toBe(true)
        },
      ),
      { seed: PBT_SEED + 1, numRuns: PBT_RUNS },
    )
  })

  it('hoist vendor placement obeys single-static-consumer and package-root boundaries', async () => {
    await fc.assert(
      fc.property(
        uniqueSubPackageRootsArb,
        fc.boolean(),
        fc.boolean(),
        fc.integer({ min: 1, max: 3 }),
        (roots, hasMain, hasDynamic, rootCount) => {
          __clearSharedChunkDiagnosticsForTest()
          const vendorId = '/project/node_modules/lib/index.js'
          const selectedRoots = roots.slice(0, Math.min(rootCount, roots.length))
          const staticImporters = selectedRoots.map((root, i) => `${SRC_ROOT}/${root}/pages/v${i}.ts`)
          if (hasMain) {
            staticImporters.push(`${SRC_ROOT}/pages/index.ts`)
          }
          const dynamicImporters = hasDynamic ? [`${SRC_ROOT}/${selectedRoots[0]}/pages/dyn.ts`] : []

          const modules = new Map<string, BuildModuleInfo>()
          modules.set(vendorId, {
            id: vendorId,
            importers: staticImporters,
            dynamicImporters,
            isEntry: false,
          } as unknown as BuildModuleInfo)
          for (const imp of [...staticImporters, ...dynamicImporters]) {
            modules.set(imp, {
              id: imp,
              importers: [],
              dynamicImporters: [],
              isEntry: true,
            } as unknown as BuildModuleInfo)
          }

          const result = resolveSharedChunkName({
            id: vendorId,
            ctx: createGraphContext(modules),
            subPackageRoots: roots,
            relativeAbsoluteSrcRoot: relativeToSrc,
            strategy: 'hoist',
            isVendor: () => true,
          })

          if (staticImporters.length <= 1 && !hasDynamic) {
            expect(result).toBeUndefined()
          }
          else if (!hasMain && selectedRoots.length === 1) {
            expect(result).toBe(path.join(selectedRoots[0], 'vendors'))
          }
          else {
            expect(result).toBe('vendors')
          }
        },
      ),
      { seed: PBT_SEED + 2, numRuns: PBT_RUNS },
    )
  })

  it('take (static-only) and regular (with dynamic) importer caches do not contaminate each other', async () => {
    await fc.assert(
      fc.property(uniqueSubPackageRootsArb, (roots) => {
        const [rootA, rootB] = roots
        const modTake = `${SRC_ROOT}/shared/take.ts`
        const modNormal = `${SRC_ROOT}/shared/normal.ts`
        const entryA = `${SRC_ROOT}/${rootA}/pages/a.ts`
        const entryB = `${SRC_ROOT}/${rootB}/pages/b.ts`

        const buildModules = () => {
          const modules = new Map<string, BuildModuleInfo>()
          modules.set(modTake, {
            id: modTake,
            importers: [entryA],
            dynamicImporters: [entryB],
            isEntry: false,
          } as unknown as BuildModuleInfo)
          modules.set(modNormal, {
            id: modNormal,
            importers: [entryA, entryB],
            dynamicImporters: [],
            isEntry: false,
          } as unknown as BuildModuleInfo)
          modules.set(entryA, { id: entryA, importers: [], dynamicImporters: [], isEntry: true } as unknown as BuildModuleInfo)
          modules.set(entryB, { id: entryB, importers: [], dynamicImporters: [], isEntry: true } as unknown as BuildModuleInfo)
          return modules
        }

        // 交错运行
        __clearSharedChunkDiagnosticsForTest()
        markTakeModuleImporter(modTake, entryA)
        const ctxInterleaved = createGraphContext(buildModules())
        const takeInterleaved = resolveSharedChunkName({
          id: modTake,
          ctx: ctxInterleaved,
          subPackageRoots: roots,
          relativeAbsoluteSrcRoot: relativeToSrc,
          strategy: 'duplicate',
        })
        const normalInterleaved = resolveSharedChunkName({
          id: modNormal,
          ctx: ctxInterleaved,
          subPackageRoots: roots,
          relativeAbsoluteSrcRoot: relativeToSrc,
          strategy: 'duplicate',
        })

        // 冷运行分别对照
        __clearSharedChunkDiagnosticsForTest()
        markTakeModuleImporter(modTake, entryA)
        const takeCold = resolveSharedChunkName({
          id: modTake,
          ctx: createGraphContext(buildModules()),
          subPackageRoots: roots,
          relativeAbsoluteSrcRoot: relativeToSrc,
          strategy: 'duplicate',
        })

        __clearSharedChunkDiagnosticsForTest()
        const normalCold = resolveSharedChunkName({
          id: modNormal,
          ctx: createGraphContext(buildModules()),
          subPackageRoots: roots,
          relativeAbsoluteSrcRoot: relativeToSrc,
          strategy: 'duplicate',
        })

        expect(takeInterleaved).toBe(takeCold)
        expect(normalInterleaved).toBe(normalCold)
      }),
      { seed: PBT_SEED + 3, numRuns: PBT_RUNS },
    )
  })

  it('distinct subpackage root sets never collide in virtual shared chunk names', async () => {
    await fc.assert(
      fc.property(uniqueSubPackageRootsArb, uniqueSubPackageRootsArb, (rootsA, rootsB) => {
        const setA = Array.from(new Set(rootsA)).sort()
        const setB = Array.from(new Set(rootsB)).sort()
        fc.pre(JSON.stringify(setA) !== JSON.stringify(setB))

        const computeName = (selected: string[]) => {
          __clearSharedChunkDiagnosticsForTest()
          const sharedId = `${SRC_ROOT}/shared/item.ts`
          const importers = selected.map((root, i) => `${SRC_ROOT}/${root}/pages/p${i}.ts`)
          const modules = new Map<string, BuildModuleInfo>()
          modules.set(sharedId, {
            id: sharedId,
            importers,
            dynamicImporters: [],
            isEntry: false,
          } as unknown as BuildModuleInfo)
          for (const imp of importers) {
            modules.set(imp, { id: imp, importers: [], dynamicImporters: [], isEntry: true } as unknown as BuildModuleInfo)
          }
          return resolveSharedChunkName({
            id: sharedId,
            ctx: createGraphContext(modules),
            subPackageRoots: selected,
            relativeAbsoluteSrcRoot: relativeToSrc,
            strategy: 'duplicate',
          })
        }

        const nameA = computeName(setA)
        const nameB = computeName(setB)
        expect(nameA).toBeDefined()
        expect(nameB).toBeDefined()
        expect(nameA).not.toBe(nameB)
      }),
      { seed: PBT_SEED + 4, numRuns: PBT_RUNS },
    )
  })

  it('applySharedChunkStrategy (duplicate) eliminates cross-subpackage chunk leaks and preserves import closure', async () => {
    await fc.assert(
      fc.property(
        uniqueSubPackageRootsArb,
        fc.boolean(),
        (roots, includeCrossLeak) => {
          __clearSharedChunkDiagnosticsForTest()
          const [rootA, rootB] = roots
          const virtualShared = `${SHARED_CHUNK_VIRTUAL_PREFIX}/${rootA.replace(/\//g, '_')}+${rootB.replace(/\//g, '_')}/common.js`
          const entryA = `${rootA}/pages/a.js`
          const entryB = `${rootB}/pages/b.js`
          const leakedChunk = `${rootA}/internal-helper.js`

          const relFromAToShared = path.relative(path.dirname(entryA), virtualShared)
          const relFromBToShared = path.relative(path.dirname(entryB), virtualShared)
          const relFromBToLeak = path.relative(path.dirname(entryB), leakedChunk)

          const bundle: OutputBundle = {
            [virtualShared]: createChunk(virtualShared, {
              code: 'export const shared = 1;',
            }),
            [entryA]: createChunk(entryA, {
              isEntry: true,
              imports: includeCrossLeak ? [virtualShared, leakedChunk] : [virtualShared],
              code: includeCrossLeak
                ? `import { shared } from "${relFromAToShared}"; import { helper } from "../internal-helper.js"; console.log(shared, helper);`
                : `import { shared } from "${relFromAToShared}"; console.log(shared);`,
            }),
            [entryB]: createChunk(entryB, {
              isEntry: true,
              imports: includeCrossLeak ? [virtualShared, leakedChunk] : [virtualShared],
              code: includeCrossLeak
                ? `import { shared } from "${relFromBToShared}"; import { helper } from "${relFromBToLeak}"; console.log(shared, helper);`
                : `import { shared } from "${relFromBToShared}"; console.log(shared);`,
            }),
          }

          if (includeCrossLeak) {
            bundle[leakedChunk] = createChunk(leakedChunk, {
              code: 'export const helper = 2;',
            })
          }

          const pluginCtx = createMockPluginContext(bundle)
          applySharedChunkStrategy.call(pluginCtx, bundle, {
            strategy: 'duplicate',
            subPackageRoots: roots,
          })

          // 1. 虚拟共享块不应残留被子包直接引用
          expect(findChunkImporters(bundle, virtualShared)).toEqual([])

          // 2. 每个子包内的 chunk 均无跨普通分包引用，且导入目标都在 bundle 中存在
          for (const [fileName, item] of Object.entries(bundle)) {
            if (item.type !== 'chunk') {
              continue
            }
            const ownerRoot = resolveSubPackagePrefix(fileName, roots)
            for (const imported of item.imports) {
              expect(bundle[imported]).toBeDefined()
              const targetRoot = resolveSubPackagePrefix(imported, roots)
              if (ownerRoot && targetRoot) {
                expect(targetRoot).toBe(ownerRoot)
              }
            }
          }

          // 3. 两个分包都应获得本地化副本
          const emittedSharedFiles = Object.keys(bundle).filter(name => name.includes(`/${SUB_PACKAGE_SHARED_DIR}/`))
          expect(emittedSharedFiles.some(name => name.startsWith(`${rootA}/${SUB_PACKAGE_SHARED_DIR}/`))).toBe(true)
          expect(emittedSharedFiles.some(name => name.startsWith(`${rootB}/${SUB_PACKAGE_SHARED_DIR}/`))).toBe(true)
        },
      ),
      { seed: PBT_SEED + 5, numRuns: Math.min(PBT_RUNS, 60) },
    )
  })
})
