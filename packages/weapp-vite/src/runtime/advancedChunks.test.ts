import { beforeEach, describe, expect, it } from 'vitest'
import { createLogicalEntryId, createSidecarModuleId, createSidecarSourceSpecifier } from '../moduleGraph/protocol'
import { createAdvancedChunkNameResolver } from './advancedChunks'
import { __clearSharedChunkDiagnosticsForTest, DEFAULT_SHARED_CHUNK_STRATEGY, markTakeModuleImporter, SHARED_CHUNK_VIRTUAL_PREFIX } from './chunkStrategy'

const ROOT = '/project/src'

function relativeAbsoluteSrcRoot(id: string) {
  return id.startsWith(`${ROOT}/`) ? id.slice(ROOT.length + 1) : id
}

type ImportGraph = Record<string, string[] | undefined | null>

function createCtx(graph: ImportGraph) {
  return {
    getModuleInfo: (id: string) => {
      if (id in graph) {
        const importers = graph[id]
        return importers ? { importers } : { importers: [] }
      }
      return { importers: [] }
    },
  }
}

describe('advanced chunk resolvers', () => {
  beforeEach(() => {
    __clearSharedChunkDiagnosticsForTest()
  })

  it('shares hoist traversal across distinct modules without retaining earlier roots', () => {
    let roots = ['pkg']
    let relayReads = 0
    const resolve = createAdvancedChunkNameResolver({
      vendorsMatchers: [],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => roots,
      strategy: 'hoist',
    })
    const ctx = {
      getModuleInfo(id: string) {
        if (id === 'relay') {
          relayReads++
          return { importers: ['pkg/a'] }
        }
        return { importers: id.startsWith('pkg/') ? [] : ['relay', 'pkg/b'] }
      },
    }
    expect(resolve('first', ctx)).toBe('pkg/common')
    markTakeModuleImporter('taken', 'pkg/a')
    expect(resolve('taken', ctx)).toBe(`${SHARED_CHUNK_VIRTUAL_PREFIX}/pkg/common`)
    expect(resolve('second', ctx)).toBe('pkg/common')
    expect(relayReads).toBe(1)
    roots = []
    expect(resolve('third', ctx)).toBe('common')
    expect(relayReads).toBe(2)
  })

  it('prefers vendor buckets and resets regex state between calls', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => [],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
    })

    const id = `${ROOT}/../node_modules/pkg/index.js`
    const ctx = createCtx({ [id]: [`${ROOT}/pages/a.ts`, `${ROOT}/pages/b.ts`] })

    expect(resolveAdvancedChunkName(id, ctx)).toBe('vendors')
    expect(resolveAdvancedChunkName(id, ctx)).toBe('vendors')
  })

  it('duplicates third-party modules across sub-packages in duplicate mode', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => ['packageA', 'packageB'],
      strategy: 'duplicate',
    })

    const ctx = createCtx({
      [`${ROOT}/../node_modules/pkg/index.js`]: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageB/bar.ts`],
    })
    const id = `${ROOT}/../node_modules/pkg/index.js`
    const resolved = resolveAdvancedChunkName(id, ctx)

    expect(resolved).toBe(`${SHARED_CHUNK_VIRTUAL_PREFIX}/packageA+packageB/common`)
  })

  it('hoists vendor code when strategy is hoist', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => ['packageA', 'packageB'],
      strategy: 'hoist',
    })

    const ctx = createCtx({
      [`${ROOT}/../node_modules/pkg/index.js`]: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageB/bar.ts`],
    })
    const id = `${ROOT}/../node_modules/pkg/index.js`

    expect(resolveAdvancedChunkName(id, ctx)).toBe('vendors')
  })

  it('keeps a vendor used only by one sub-package in that sub-package vendor bucket under hoist', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => ['packageA', 'packageB'],
      strategy: 'hoist',
    })

    const ctx = createCtx({
      [`${ROOT}/../node_modules/pkg/index.js`]: [`${ROOT}/packageA/foo.ts`, `${ROOT}/packageA/bar.ts`],
    })
    const id = `${ROOT}/../node_modules/pkg/index.js`

    expect(resolveAdvancedChunkName(id, ctx)).toBe('packageA/vendors')
  })

  it('inlines a hoisted vendor used by one sub-package page', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => ['packageA'],
      strategy: 'hoist',
    })
    const id = `${ROOT}/../node_modules/pkg/index.js`
    const ctx = createCtx({ [id]: [`${ROOT}/packageA/pages/index.ts`] })

    expect(resolveAdvancedChunkName(id, ctx)).toBeUndefined()
  })

  it('keeps a hoisted vendor used only by one main-package module out of the root vendor group', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => ['packageA'],
      strategy: 'hoist',
    })
    const id = `${ROOT}/../node_modules/pkg/index.js`
    const ctx = createCtx({ [id]: [`${ROOT}/pages/index.ts`] })

    expect(resolveAdvancedChunkName(id, ctx)).toBeUndefined()
  })

  it('keeps a hoisted vendor located inside one sub-package in that sub-package vendor bucket', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => ['packageA'],
      strategy: 'hoist',
    })
    const id = `${ROOT}/packageA/node_modules/pkg/index.js`
    const ctx = createCtx({
      [id]: [`${ROOT}/packageA/pages/a.ts`, `${ROOT}/packageA/pages/b.ts`],
    })

    expect(resolveAdvancedChunkName(id, ctx)).toBe('packageA/vendors')
  })

  it('inlines a single-import vendor located inside a sub-package', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => ['packageA'],
      strategy: 'hoist',
    })
    const id = `${ROOT}/packageA/node_modules/pkg/index.js`
    const ctx = createCtx({ [id]: [`${ROOT}/packageA/pages/index.ts`] })

    expect(resolveAdvancedChunkName(id, ctx)).toBeUndefined()
  })

  it('returns undefined when only one importer participates', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => ['packageA'],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
    })

    const ctx = createCtx({
      [`${ROOT}/utils.ts`]: [`${ROOT}/packageA/foo.ts`],
    })
    const id = `${ROOT}/utils.ts`

    expect(resolveAdvancedChunkName(id, ctx)).toBeUndefined()
  })

  it('avoids shared chunks when sharedMode is inline', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => [],
      strategy: 'hoist',
      sharedMode: 'inline',
    })

    const ctx = createCtx({
      [`${ROOT}/shared.ts`]: [`${ROOT}/pages/a.ts`, `${ROOT}/pages/b.ts`],
      [`${ROOT}/../node_modules/pkg/index.js`]: [`${ROOT}/pages/a.ts`, `${ROOT}/pages/b.ts`],
    })

    expect(resolveAdvancedChunkName(`${ROOT}/shared.ts`, ctx)).toBeUndefined()
    expect(resolveAdvancedChunkName(`${ROOT}/../node_modules/pkg/index.js`, ctx)).toBeUndefined()
  })

  it('emits shared chunks by source-relative paths when sharedMode is path', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => [],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
      sharedMode: 'path',
      resolveSharedPath: (id) => {
        if (id === `${ROOT}/utils/shared.ts`) {
          return 'utils/shared.ts'
        }
        return undefined
      },
    })

    const ctx = createCtx({
      [`${ROOT}/utils/shared.ts`]: [`${ROOT}/pages/a.ts`, `${ROOT}/pages/b.ts`],
    })

    expect(resolveAdvancedChunkName(`${ROOT}/utils/shared.ts`, ctx)).toBe('utils/shared')
  })

  it('supports shared overrides for specific modules', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => [],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
      sharedMode: 'common',
      resolveSharedMode: relativeId => (relativeId.startsWith('utils/') ? 'path' : 'common'),
      resolveSharedPath: (id) => {
        if (id === `${ROOT}/utils/feature.ts`) {
          return 'utils/feature.ts'
        }
        return undefined
      },
    })

    const ctx = createCtx({
      [`${ROOT}/utils/feature.ts`]: [`${ROOT}/pages/a.ts`, `${ROOT}/pages/b.ts`],
      [`${ROOT}/shared.ts`]: [`${ROOT}/pages/a.ts`, `${ROOT}/pages/b.ts`],
    })

    expect(resolveAdvancedChunkName(`${ROOT}/utils/feature.ts`, ctx)).toBe('utils/feature')
    expect(resolveAdvancedChunkName(`${ROOT}/shared.ts`, ctx)).toBe('common')
  })

  it('does not probe virtual wrappers as files but still groups shared wrappers', () => {
    const id = createSidecarModuleId(`${ROOT}/card.vue`, `${ROOT}/icon.vue`, 'using-component')
    const entry = createLogicalEntryId(`${ROOT}/card.vue`, 'component')
    const resolve = createAdvancedChunkNameResolver({
      vendorsMatchers: [],
      relativeAbsoluteSrcRoot() {
        throw new Error('unexpected disk lookup')
      },
      getSubPackageRoots: () => [],
      strategy: 'hoist',
    })
    const ctx = createCtx({ [id]: [entry] })
    expect(resolve(id, ctx)).toBeUndefined()
    expect(resolve(entry, ctx)).toBeUndefined()
    const shared = createAdvancedChunkNameResolver({ vendorsMatchers: [], relativeAbsoluteSrcRoot, getSubPackageRoots: () => [], strategy: 'hoist' })
    expect(shared(id, createCtx({ [id]: ['a', 'b'] }))).toBe('common')
  })

  it('keeps source-graph-only sidecars out of output chunk naming', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => ['packageA'],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
      sharedMode: 'path',
    })
    const ownerId = `${ROOT}/components/card.ts`
    const targetId = `${ROOT}/packageA/components/location.ts`
    const sidecarId = createSidecarModuleId(ownerId, targetId, 'using-component')
    const sidecarSourceId = createSidecarSourceSpecifier(ownerId, targetId, 'using-component')
    const ctx = createCtx({
      [sidecarSourceId]: [sidecarId, `${sidecarId}:duplicate-importer`],
    })

    expect(resolveAdvancedChunkName(sidecarSourceId, ctx)).toBeUndefined()
  })

  it('leaves logical entry physical sources inside their facade chunks', () => {
    const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
      vendorsMatchers: [[/[\\/]node_modules[\\/]/gi]],
      relativeAbsoluteSrcRoot,
      getSubPackageRoots: () => [],
      strategy: DEFAULT_SHARED_CHUNK_STRATEGY,
      sharedMode: 'path',
      resolveSharedPath: () => 'layouts/default/index.ts',
    })
    const sourceId = `${ROOT}/layouts/default/index.ts`
    const logicalEntryId = createLogicalEntryId(sourceId, 'layout')
    const ctx = createCtx({
      [sourceId]: [logicalEntryId, `${ROOT}/pages/layouts/index.ts`],
    })

    expect(resolveAdvancedChunkName(sourceId, ctx)).toBeUndefined()
  })
})
