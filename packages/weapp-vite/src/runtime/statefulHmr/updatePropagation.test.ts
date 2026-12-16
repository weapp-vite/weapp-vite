import type { DevRuntime } from 'rolldown/experimental/runtime'
import { createContext, runInContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { createStatefulHmrRolldownRuntimeSource } from './commonRuntime'

interface PreparedUpdate {
  updateSet: string[]
  boundaries: Array<{ boundary: string, acceptedVia: string }>
}
interface Runtime extends Pick<DevRuntime, 'registerGraph' | 'beginPayload' | 'markStale' | 'registerModule' | 'requestLazy' | 'reloadNeeded' | 'getImporters'> {
  contexts: Map<string, { data: object }>
  createModuleHotContext: (id: string) => { data: object, accept: (...args: unknown[]) => void }
  initModule: (id: string) => void
  isExecuted: (id: string) => boolean
  loadExports: (id: string) => unknown
  prepareUpdate: (ids: string[]) => PreparedUpdate
  applyPreparedUpdate: (update: PreparedUpdate) => void
}

function fixture(edges: Record<string, string[]>) {
  const context = createContext({ console })
  runInContext(createStatefulHmrRolldownRuntimeSource(), context)
  const runtime = context.__rolldown_runtime__ as Runtime
  const graph = (next: Record<string, string[]>) => {
    const ids = [...new Set([...Object.keys(next), ...Object.values(next).flat()])]
    return { ids, localCount: ids.length, edges: ids.map(id => (next[id] ?? []).map(dep => ids.indexOf(dep))) }
  }
  runtime.registerGraph({ ...graph(edges), epoch: 42 })
  let payload = runtime.beginPayload(0)
  const begin = (generation: number, staleIds: string[], next: Record<string, string[]>) => {
    runtime.markStale(staleIds, generation)
    payload = runtime.beginPayload(generation)
    payload.registerGraph(graph(next))
  }
  const register = (id: string, value: unknown, accept?: (hot: ReturnType<Runtime['createModuleHotContext']>) => void) => {
    payload.registerFactory(id, (moduleId) => {
      runtime.registerModule(moduleId, { exports: value })
      accept?.(runtime.createModuleHotContext(moduleId))
    })
  }
  return { runtime, begin, register }
}

describe('stateful HMR executed importer propagation', () => {
  it('uses the old graph and old callback even when the payload replaces both', () => {
    const { runtime, begin, register } = fixture({ owner: ['source'], source: [] })
    const previous = vi.fn()
    register('source', 1)
    register('owner', 'old', hot => hot.accept(previous))
    runtime.initModule('source')
    runtime.initModule('owner')
    const data = runtime.contexts.get('owner')!.data
    const prepared = runtime.prepareUpdate(['source'])
    begin(1, ['source', 'owner'], { owner: [], source: [] })
    register('source', 2)
    register('owner', 'new', hot => hot.accept(vi.fn()))
    begin(0, [], { owner: ['source'] })
    register('owner', 'stale')
    runtime.applyPreparedUpdate(prepared)
    expect(runtime.loadExports('owner')).toBe('new')
    expect(previous).toHaveBeenCalledExactlyOnceWith('new')
    expect(runtime.contexts.get('owner')!.data).toBe(data)
    expect(runtime.getImporters('source')).toEqual([])
  })

  it('keeps a dependency-accepting importer cached and provides the new dependency', () => {
    const { runtime, begin, register } = fixture({ owner: ['source'], source: [] })
    const accepted = vi.fn()
    register('source', 1)
    register('owner', 'held', hot => hot.accept('source', accepted))
    runtime.initModule('source')
    runtime.initModule('owner')
    const prepared = runtime.prepareUpdate(['source', 'source'])
    expect(prepared.updateSet).toEqual(['source'])
    begin(1, ['source'], { source: [] })
    register('source', 2)
    runtime.applyPreparedUpdate(prepared)
    expect(runtime.loadExports('owner')).toBe('held')
    expect(accepted).toHaveBeenCalledExactlyOnceWith(2)
  })

  it('updates every executed owner while ignoring unexecuted importers', () => {
    const { runtime, register } = fixture({ left: ['source'], right: ['source'], lazy: ['source'], source: [] })
    register('source', 1)
    for (const id of ['left', 'right']) {
      register(id, id, hot => hot.accept())
      runtime.initModule(id)
    }
    runtime.initModule('source')
    const prepared = runtime.prepareUpdate(['source'])
    expect(prepared.updateSet.sort()).toEqual(['left', 'right', 'source'])
    expect(prepared.boundaries.map(item => item.boundary).sort()).toEqual(['left', 'right'])
  })

  it('accepts updates at a root logical entry boundary', () => {
    const { runtime, register } = fixture({ logicalPage: ['source'], source: [] })
    register('source', 1)
    register('logicalPage', 'page', hot => hot.accept())
    runtime.initModule('source')
    runtime.initModule('logicalPage')

    const prepared = runtime.prepareUpdate(['source'])

    expect(prepared.updateSet).toEqual(['source', 'logicalPage'])
    expect(prepared.boundaries.map(({ boundary, acceptedVia }) => ({ boundary, acceptedVia }))).toEqual([
      { boundary: 'logicalPage', acceptedVia: 'logicalPage' },
    ])
  })

  it('rejects stale factories before evicting any executed module', () => {
    const { runtime, begin, register } = fixture({ owner: ['source'], source: [] })
    register('source', 1)
    register('owner', 'held', hot => hot.accept())
    runtime.initModule('source')
    runtime.initModule('owner')
    const prepared = runtime.prepareUpdate(['source'])
    begin(1, ['source'], { source: [] })
    runtime.beginPayload(0).registerFactory('source', id => runtime.registerModule(id, { exports: 'stale' }))
    expect(() => runtime.applyPreparedUpdate(prepared)).toThrow('missing factories: source')
    expect(runtime.isExecuted('source')).toBe(true)
    expect(runtime.isExecuted('owner')).toBe(true)
  })

  it('keeps the old module when a payload omits a new static dependency', () => {
    const { runtime, begin, register } = fixture({ owner: [] })
    register('owner', 'held', hot => hot.accept())
    runtime.initModule('owner')
    const prepared = runtime.prepareUpdate(['owner'])
    begin(1, ['owner'], { owner: ['missing'] })
    register('owner', 'new')
    expect(() => runtime.applyPreparedUpdate(prepared)).toThrow('incomplete static dependencies')
    expect(runtime.loadExports('owner')).toBe('held')
  })

  it('rejects reload payloads even without an executed boundary', () => {
    const { runtime } = fixture({})
    const prepared = runtime.prepareUpdate([])
    runtime.reloadNeeded('expired generation')
    expect(() => runtime.applyPreparedUpdate(prepared)).toThrow('expired generation')
  })

  it('uses the CommonJS registration flag and never fetches a missing payload', async () => {
    const { runtime } = fixture({ common: [], missing: [] })
    runtime.registerModule('common', { exports: 42 }, 1)
    expect((await runtime.requestLazy('common')).default).toBe(42)
    runtime.registerGraph({ ids: ['missing'], nums: [1], localCount: 1, edges: [[]] })
    await expect(runtime.requestLazy('missing')).rejects.toThrow('compiled patch batch')
  })

  it('rejects executed roots and closed cycles without accepting boundaries', () => {
    for (const edges of [{ source: [] }, { source: ['owner'], owner: ['source'] }]) {
      const { runtime, register } = fixture(edges)
      for (const id of Object.keys(edges)) {
        register(id, id)
        runtime.initModule(id)
      }
      expect(() => runtime.prepareUpdate(['source'])).toThrow(/no accepting (importer|boundary)/)
    }
  })

  it('does not execute a changed module that was never loaded', () => {
    const { runtime, register } = fixture({ source: [] })
    register('source', 1)
    const prepared = runtime.prepareUpdate(['source'])
    runtime.applyPreparedUpdate(prepared)
    expect(prepared.updateSet).toEqual([])
    expect(runtime.isExecuted('source')).toBe(false)
  })
})
