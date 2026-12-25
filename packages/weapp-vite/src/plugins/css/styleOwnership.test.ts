import { describe, expect, it } from 'vitest'
import { collectRenderedStyleSources, createRenderedStyleSourceCollector, createStyleSourceMeta } from './styleOwnership'

describe('rendered style sources', () => {
  it('uses live CSS modules and SFC source metadata while ignoring raw invalidation edges', () => {
    const owner = '/src/page.vue'
    const virtualStyle = `${owner}?type=style&lang.css`
    const rawStyle = '/src/other.css?raw&lang.js'
    const graph = new Map([
      [owner, { importedIds: [virtualStyle, rawStyle], meta: {} }],
      [virtualStyle, { importedIds: [owner], meta: createStyleSourceMeta(['/src/page.css']) }],
      [rawStyle, { importedIds: [], meta: createStyleSourceMeta(['/src/other.css']) }],
    ])
    const plugin = { getModuleInfo: (id: string) => graph.get(id) ?? null }
    expect(collectRenderedStyleSources(plugin, owner)).toEqual(new Set([owner, '/src/page.css']))
    graph.set(owner, { importedIds: [rawStyle], meta: {} })
    expect(collectRenderedStyleSources(plugin, owner)).toEqual(new Set())
  })

  it('reads shared edges once per bundle without reusing a partial cycle or stale ownership', () => {
    const graph = new Map([
      ['/a.js', ['/shared.js', '/a.css']],
      ['/b.js', ['/cycle.js', '/b.css']],
      ['/shared.js', ['/cycle.js', '/shared.css']],
      ['/cycle.js', ['/shared.js']],
    ])
    const reads: string[] = []
    const plugin = {
      getModuleInfo(id: string) {
        reads.push(id)
        return { importedIds: graph.get(id) ?? [] }
      },
    }
    const collect = createRenderedStyleSourceCollector(plugin)
    expect(collect('/a.js')).toEqual(new Set(['/a.css', '/shared.css']))
    expect(collect('/b.js')).toEqual(new Set(['/b.css', '/shared.css']))
    expect(reads).toHaveLength(7)
    expect(new Set(reads)).toHaveLength(7)

    graph.set('/shared.js', ['/cycle.js'])
    expect(createRenderedStyleSourceCollector(plugin)('/a.js')).toEqual(new Set(['/a.css']))
  })

  it('resolves native stylesheet requests using their real source extension', () => {
    const owner = '/src/page.js'
    const native = '/src/page.css?nativeStyle=acss'
    const plugin = {
      getModuleInfo: (id: string) => ({ importedIds: id === owner ? [native] : [] }),
    }
    expect(collectRenderedStyleSources(plugin, owner)).toEqual(new Set(['/src/page.acss']))
  })
})
