import { describe, expect, it, vi } from 'vitest'
import { createLogicalEntryId, createSidecarModuleId, createSidecarSourceSpecifier } from '../moduleGraph/protocol'
import { assertModuleScopedToRoot, summarizeImportPrefixes } from './chunkStrategy/collector'
import { resetTakeImportRegistry } from './chunkStrategy/state'

const ROOT = '/project/src'

type ImportGraph = Record<string, string[] | undefined | null>

function createCtx(graph: ImportGraph) {
  return {
    getModuleInfo: (id: string) => {
      if (id in graph) {
        return {
          importers: graph[id] ?? [],
        }
      }
      return {
        importers: [],
      }
    },
  }
}

function relativeAbsoluteSrcRoot(id: string) {
  return id.replace(`${ROOT}/`, '')
}

describe('chunkStrategy collector', () => {
  it('ignores pseudo-main importers when forceDuplicateTester matches them', () => {
    const sharedImporters = [
      `${ROOT}/packageA/pages/foo.ts`,
      `${ROOT}/packageB/pages/bar.ts`,
      `${ROOT}/action/test2.ts`,
    ]
    const { summary, ignoredMainImporters } = summarizeImportPrefixes({
      ctx: createCtx({
        [`${ROOT}/packageA/pages/foo.ts`]: [],
        [`${ROOT}/packageB/pages/bar.ts`]: [],
        [`${ROOT}/action/test2.ts`]: [],
      }),
      importers: sharedImporters,
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      forceDuplicateTester: relativeId => relativeId.startsWith('action/'),
    })

    expect(summary).toEqual({
      packageA: 1,
      packageB: 1,
    })
    expect(ignoredMainImporters).toEqual(['action/test2.ts'])
  })

  it('keeps real main importers when forceDuplicateTester does not match', () => {
    const sharedImporters = [
      `${ROOT}/packageA/pages/foo.ts`,
      `${ROOT}/packageB/pages/bar.ts`,
      `${ROOT}/pages/index/index.ts`,
    ]
    const { summary, ignoredMainImporters } = summarizeImportPrefixes({
      ctx: createCtx({
        [`${ROOT}/packageA/pages/foo.ts`]: [],
        [`${ROOT}/packageB/pages/bar.ts`]: [],
        [`${ROOT}/pages/index/index.ts`]: [],
      }),
      importers: sharedImporters,
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
      forceDuplicateTester: relativeId => relativeId.startsWith('action/'),
    })

    expect(summary).toEqual({
      '': 1,
      'packageA': 1,
      'packageB': 1,
    })
    expect(ignoredMainImporters).toEqual([])
  })

  it('derives subpackage prefixes transitively through root relays', () => {
    const { summary, ignoredMainImporters } = summarizeImportPrefixes({
      ctx: createCtx({
        [`${ROOT}/action/relay.ts`]: [
          `${ROOT}/packageA/pages/foo.ts`,
          `${ROOT}/packageB/pages/bar.ts`,
        ],
        [`${ROOT}/packageA/pages/foo.ts`]: [],
        [`${ROOT}/packageB/pages/bar.ts`]: [],
      }),
      importers: [`${ROOT}/action/relay.ts`],
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
    })

    expect(summary).toEqual({
      packageA: 1,
      packageB: 1,
    })
    expect(ignoredMainImporters).toEqual(['action/relay.ts'])
  })

  it('rejects cross-subpackage dynamic importers of a subpackage module', () => {
    expect(() => assertModuleScopedToRoot({
      moduleInfo: {
        importers: [`${ROOT}/packageA/pages/foo.ts`],
        dynamicImporters: [`${ROOT}/pages/index/index.ts`],
      },
      moduleRoot: 'packageA',
      moduleId: `${ROOT}/packageA/shared.ts`,
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
    })).toThrow('[分包]')
  })

  it('scopes subpackage modules that only have dynamic importers', () => {
    const options = {
      moduleRoot: 'packageA',
      moduleId: `${ROOT}/packageA/lazy.ts`,
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
    }

    expect(() => assertModuleScopedToRoot({
      ...options,
      moduleInfo: {
        importers: [],
        dynamicImporters: [`${ROOT}/pages/index/index.ts`],
      },
    })).toThrow('[分包]')

    expect(() => assertModuleScopedToRoot({
      ...options,
      moduleInfo: {
        importers: [],
        dynamicImporters: [`${ROOT}/packageA/pages/foo.ts`],
      },
    })).not.toThrow()
  })

  it('projects logical entry importers back to their physical subpackage source', () => {
    const pageId = `${ROOT}/packageA/pages/foo.ts`
    const logicalPageId = createLogicalEntryId(pageId, 'page')
    const { summary } = summarizeImportPrefixes({
      ctx: createCtx({ [logicalPageId]: [] }),
      importers: [logicalPageId],
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA'],
    })

    expect(summary).toEqual({ packageA: 1 })
    expect(() => assertModuleScopedToRoot({
      moduleInfo: { importers: [logicalPageId] },
      moduleRoot: 'packageA',
      moduleId: pageId,
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA'],
    })).not.toThrow()
  })

  it('keeps sidecar source and output ownership separate', () => {
    const pageId = `${ROOT}/packageA/pages/foo.ts`
    const templateId = `${ROOT}/packageA/pages/foo.wxml`
    const sidecarId = createSidecarModuleId(pageId, templateId, 'template')
    const sidecarSourceId = createSidecarSourceSpecifier(pageId, templateId, 'template')
    const { summary } = summarizeImportPrefixes({
      ctx: createCtx({
        [sidecarId]: [],
        [sidecarSourceId]: [sidecarId],
      }),
      importers: [sidecarSourceId],
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA'],
    })

    expect(summary).toEqual({ packageA: 1 })
    expect(() => assertModuleScopedToRoot({
      moduleInfo: { importers: [sidecarId] },
      moduleRoot: 'packageA',
      moduleId: templateId,
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA'],
    })).not.toThrow()
  })

  it.each(['a', 'b'])('does not reuse incomplete prefixes through a cycle starting at %s', (first) => {
    const ctx = createCtx({ a: ['b', 'packageA/page'], b: ['a', 'packageB/page'] })
    const options = { ctx, relativeAbsoluteSrcRoot, subPackageRoots: ['packageA', 'packageB'] }
    for (const id of [first, first === 'a' ? 'b' : 'a']) {
      expect(summarizeImportPrefixes({ ...options, importers: [id] }).summary).toEqual({ '': 1, 'packageA': 1, 'packageB': 1 })
    }
  })

  it('does not promote a truncated diamond branch into the next root traversal', () => {
    const ctx = createCtx({ a: ['b', 'c', 'packageB/page'], b: ['d'], c: ['d'], d: ['a'] })
    const options = { ctx, relativeAbsoluteSrcRoot, subPackageRoots: ['packageB'] }
    summarizeImportPrefixes({ ...options, importers: ['a'] })
    expect(summarizeImportPrefixes({ ...options, importers: ['c'] }).summary).toEqual({ '': 1, 'packageB': 1 })
  })

  it('reuses prefix summaries per context and invalidates when strategy options or registry reset', () => {
    const relay = `${ROOT}/shared/relay.ts`
    const pageA = `${ROOT}/packageA/pages/foo.ts`
    const pageB = `${ROOT}/packageB/pages/bar.ts`
    const getModuleInfo = vi.fn((id: string) => {
      if (id === relay) {
        return { importers: [pageA, pageB] }
      }
      return { importers: [] }
    })
    const ctx = { getModuleInfo }

    const first = summarizeImportPrefixes({
      ctx,
      importers: [relay],
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
    })
    expect(first.summary).toEqual({ packageA: 1, packageB: 1 })
    const callsAfterFirst = getModuleInfo.mock.calls.length

    const second = summarizeImportPrefixes({
      ctx,
      importers: [relay],
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA', 'packageB'],
    })
    expect(second.summary).toEqual({ packageA: 1, packageB: 1 })
    expect(getModuleInfo.mock.calls.length).toBe(callsAfterFirst)

    // 策略参数变化时自动重建缓存，避免命中旧分包配置。
    const withDifferentRoots = summarizeImportPrefixes({
      ctx,
      importers: [relay],
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA'],
    })
    expect(withDifferentRoots.summary).toEqual({ '': 1, 'packageA': 1 })
    expect(getModuleInfo.mock.calls.length).toBeGreaterThan(callsAfterFirst)

    // resetTakeImportRegistry 后清空缓存。
    const callsBeforeReset = getModuleInfo.mock.calls.length
    resetTakeImportRegistry()
    summarizeImportPrefixes({
      ctx,
      importers: [relay],
      relativeAbsoluteSrcRoot,
      subPackageRoots: ['packageA'],
    })
    expect(getModuleInfo.mock.calls.length).toBeGreaterThan(callsBeforeReset)
  })
})
