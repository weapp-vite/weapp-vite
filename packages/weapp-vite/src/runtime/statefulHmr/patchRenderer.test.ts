import type { StatefulHmrDevEngineUpdate } from './viteAdapter'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { SourceMap } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createContext, runInContext } from 'node:vm'
import { dev } from 'rolldown/experimental'
import { describe, expect, it, vi } from 'vitest'
import { renameAtomicFile } from '../../../../../scripts/utils/atomicRename'
import { createStatefulHmrRolldownRuntimeSource } from './commonRuntime'
import { StatefulHmrPatchRenderer } from './patchRenderer'

function chunk(code: string) {
  return { type: 'chunk' as const, code, fileName: 'app.js', modules: {} }
}

describe('Rolldown pull-based HMR', () => {
  it('reads only literal graph rows and requests dynamic importers and stale modules without unrelated roots', async () => {
    const renderer = new StatefulHmrPatchRenderer()
    const input = chunk(`(() => {
      throw new Error('must never execute application code');
      const decoy = '__rolldown_runtime__.registerGraph({ epoch: 123 })';
      __rolldown_runtime__.registerGraph({
        ids: ['entry', 'lazy', 'stale', 'unrelated'], nums: [0, 1, 2, 3], epoch: 0x11,
        localCount: 4, edges: [[], [], [], []], dynamicEdges: { 0: [1] }
      });
    })();`)
    expect(renderer.indexBundleModules([input])).toBe(4)
    const renderPatch = vi.fn(async (_query: string) => ({ type: 'Reload' as const, reason: 'expired' }))
    const update = { type: 'Changed' as const, changedIds: ['lazy'], staleIds: ['stale'], gen: 12 }
    await expect(renderer.render({ renderPatch }, update)).resolves.toEqual({ type: 'FullReload', reason: 'expired' })
    const query = new URLSearchParams(renderPatch.mock.calls[0]![0])
    expect(query.get('s')).toBe('17')
    expect(query.get('g')).toBe('12')
    // 位集 0b111：动态导入方、变更模块及过期模块，未涉及编号 3。
    expect(query.get('u')).toBe('bBw')

    renderer.indexBundleModules([chunk('__rolldown_runtime__.registerGraph({ids:["replacement"],nums:[1],epoch:18,edges:[[]],localCount:1});')])
    await expect(renderer.render({ renderPatch }, update)).resolves.toMatchObject({ type: 'FullReload' })
    expect(renderPatch).toHaveBeenCalledOnce()
  })

  it('merges same-epoch rows, retires in-flight pulls and never mixes engine numbering', async () => {
    const renderer = new StatefulHmrPatchRenderer()
    const initial = chunk('__rolldown_runtime__.registerGraph({ids:["owner","dep"],nums:[0,1],epoch:7,localCount:2,edges:[[1],[]]});')
    renderer.indexBundleModules([initial])
    const pending = Promise.withResolvers<{ type: 'Patch', code: string }>()
    const update = { type: 'Changed' as const, changedIds: ['dep'], staleIds: ['dep'], gen: 8 }
    const stale = renderer.render({ renderPatch: () => pending.promise }, update)
    const partial = chunk('__rolldown_runtime__.registerGraph({ids:["page","dep"],nums:[2,1],localCount:1,edges:[[1]]});')
    expect(renderer.indexBundleModules([partial], 'partial')).toBe(3)
    pending.resolve({ type: 'Patch', code: '__rolldown_payload__.registerGraph({ids:["owner","obsolete"],nums:[0,3],localCount:2,edges:[[],[]]});' })
    await expect(stale).resolves.toEqual({ type: 'Noop' })

    const renderPatch = vi.fn(async (_query: string) => ({ type: 'Reload' as const, reason: 'expired' }))
    await renderer.render({ renderPatch }, { ...update, gen: 9 })
    const query = new URLSearchParams(renderPatch.mock.calls[0]![0])
    expect(query.get('s')).toBe('7')
    expect(query.get('u')).toBe('bBw') // owner + dep + page
    expect(renderer.indexBundleModules([chunk('__rolldown_runtime__.registerGraph({ids:["next"],nums:[0],epoch:8,localCount:1,edges:[[]]});')], 'partial')).toBe(1)
    await expect(renderer.render({ renderPatch }, update)).resolves.toMatchObject({ type: 'FullReload' })
    expect(renderPatch).toHaveBeenCalledOnce()
  })

  it('discards provisional module numbers when a dynamic pull is superseded', async () => {
    const renderer = new StatefulHmrPatchRenderer()
    renderer.indexBundleModules([chunk('__rolldown_runtime__.registerGraph({ids:["app"],nums:[0],epoch:1,localCount:1,edges:[[]]});')])
    const started = Promise.withResolvers<void>()
    const pending = Promise.withResolvers<{ type: 'Patch', code: string }>()
    const renderPatch = vi.fn()
      .mockResolvedValueOnce({ type: 'Patch', code: '__rolldown_payload__.registerGraph({ids:["app","lazy"],nums:[0,1],localCount:1,edges:[[]],dynamicEdges:{0:[1]}});' })
      .mockImplementationOnce(() => {
        started.resolve()
        return pending.promise
      })
    const update = { type: 'Changed' as const, changedIds: ['app'], staleIds: ['app', 'lazy'], gen: 1 }
    const stale = renderer.render({ renderPatch }, update)
    await Promise.race([started.promise, stale])
    renderer.indexBundleModules([], 'partial')
    pending.resolve({ type: 'Patch', code: '__rolldown_payload__.registerGraph({ids:["app","lazy"],nums:[0,1],localCount:2,edges:[[],[]],dynamicEdges:{0:[1]}});' })
    await expect(stale).resolves.toEqual({ type: 'Noop' })
    await expect(renderer.render({ renderPatch }, { ...update, changedIds: ['lazy'], staleIds: ['lazy'], gen: 2 })).resolves.toMatchObject({ type: 'FullReload' })
    expect(renderPatch).toHaveBeenCalledTimes(2)
  })

  it('never advertises unconfirmed, stale, skipped or previous-build factories', async () => {
    const renderer = new StatefulHmrPatchRenderer()
    const initial = chunk('__rolldown_runtime__.registerGraph({ids:["hot","cold"],nums:[0,1],epoch:7,localCount:2,edges:[[],[]]});')
    renderer.indexBundleModules([initial])
    const queries: URLSearchParams[] = []
    const engine = {
      async renderPatch(query: string) {
        queries.push(new URLSearchParams(query))
        return { type: 'Patch' as const, code: 'globalThis.value = 1;' }
      },
    }
    const pull = (gen: number, staleIds = ['hot']) => renderer.render(engine, { type: 'Changed', changedIds: ['hot'], staleIds, gen })
    await pull(1)
    await pull(2)
    renderer.acknowledgeFactories(1, ['cold'])
    await pull(3)
    renderer.acknowledgeFactories(3, ['hot', 'cold'])
    await pull(4)
    await pull(5, ['hot', 'cold'])
    renderer.acknowledgeFactories(5, ['cold'])
    await pull(7)
    renderer.acknowledgeFactories(7, ['cold'])
    renderer.indexBundleModules([initial], 'partial')
    await pull(8)
    expect(queries.map(query => query.get('f'))).toEqual([null, null, null, 'bAg', null, null, null])
  })

  it('does not evaluate executable graph fields', () => {
    const renderer = new StatefulHmrPatchRenderer()
    expect(() => renderer.indexBundleModules([chunk('__rolldown_runtime__.registerGraph({ epoch: getSession() });')])).toThrow('非字面量')
  })

  it('pulls real JavaScript edits through a newly imported dependency and its transitive importers', async () => {
    const root = await realpath(await mkdtemp(path.join(tmpdir(), 'hmr-pull-')))
    const renderer = new StatefulHmrPatchRenderer()
    const updates: (StatefulHmrDevEngineUpdate | Error)[] = []
    await Promise.all([
      writeFile(path.join(root, 'app.js'), 'import { value } from "./dep.js"; globalThis.label = value;'),
      writeFile(path.join(root, 'dep.js'), 'export const value = "initial";'),
      writeFile(path.join(root, 'new.js'), 'export const label = "new-dependency";'),
      writeFile(path.join(root, 'lazy.js'), 'import { label } from "./child.js"; export const value = label;'),
      writeFile(path.join(root, 'child.js'), 'export const label = "lazy-dependency";'),
      writeFile(path.join(root, 'nested.js'), 'export const load = () => import("./other.js");'),
      writeFile(path.join(root, 'other.js'), 'export const value = 42;'),
    ])
    const engine = await dev({ cwd: root, input: './app.js', experimental: { devMode: { lazy: false } } }, { format: 'esm', sourcemap: true }, {
      watch: { skipWrite: true, watcher: { usePolling: true, pollInterval: 20, compareContentsForPolling: true } },
      onOutput(result) {
        if (result instanceof Error) {
          updates.push(result)
          return
        }
        renderer.indexBundleModules(result.output)
      },
      onHmrUpdates(result) {
        if (result instanceof Error) {
          updates.push(result)
          return
        }
        return renderer.render(engine, result.update).then(
          (update) => { updates.push(update) },
          (error) => { updates.push(error) },
        )
      },
    })
    async function change(id: string, source: string) {
      const file = path.join(root, id)
      await writeFile(`${file}.pending`, source)
      await renameAtomicFile(`${file}.pending`, file)
      const update = await vi.waitUntil(() => updates.shift(), { timeout: 5000 })
      await engine.ensureCurrentBuildFinish()
      if (update instanceof Error) {
        throw update
      }
      return update
    }
    async function edit(id: string, source: string) {
      const update = await change(id, source)
      if (update.type !== 'Patch') {
        throw new Error(`Expected a patch, received ${JSON.stringify(update)}`)
      }
      return update
    }
    try {
      await engine.run()
      await engine.ensureCurrentBuildFinish()
      expect((await engine.getBundleState()).lastBuildErrored).toBe(false)
      const first = await edit('dep.js', 'import { label } from "./new.js"; export const value = label;')
      expect(first.changedIds).toEqual(['dep.js'])
      expect(first.code).toContain('new-dependency')
      renderer.indexBundleModules([], 'partial')
      const second = await edit('new.js', 'export const label = "edited-dependency";')
      expect(second.changedIds).toEqual(['new.js'])
      expect(second.code).toContain('globalThis.label')
      expect(second.code).toContain('edited-dependency')
      expect(second.filename).not.toBe(first.filename)
      const lines = second.code.split('\n')
      const line = lines.findIndex(text => text.includes('edited-dependency'))
      const sourceMap = new SourceMap(JSON.parse(second.sourcemap!))
      expect(sourceMap.findEntry(line, lines[line]!.indexOf('edited-dependency'))).toMatchObject({
        generatedLine: line,
        originalSource: expect.stringContaining('new.js'),
        originalLine: 0,
      })

      // 重放已经确认的工厂时，后续补丁只须携带变化的依赖；重建后重新取得全部工厂。
      const replay = createContext({ console })
      runInContext(createStatefulHmrRolldownRuntimeSource(), replay)
      runInContext(second.code, replay)
      renderer.acknowledgeFactories(second.seq!, ['app.js', 'dep.js', 'new.js'])
      const third = await edit('new.js', 'export const label = "third-value";')
      expect(third.code).not.toContain('globalThis.label')
      runInContext(`(() => {${third.code}\n})()`, replay)
      replay.__rolldown_runtime__.initModule('app.js')
      expect(replay.label).toBe('third-value')
      renderer.indexBundleModules([], 'partial')

      // 在没有执行首包、也无法再发起浏览器请求的宿主上，补丁本身必须足以运行 import()。
      const dynamic = await edit('dep.js', 'export const value = () => import("./lazy.js");')
      const context = createContext({ console })
      runInContext(createStatefulHmrRolldownRuntimeSource(), context)
      runInContext(dynamic.code, context)
      context.__rolldown_runtime__.initModule('app.js')
      await expect(context.label()).resolves.toMatchObject({ value: 'lazy-dependency' })

      const nested = await change('dep.js', 'export const value = () => import("./nested.js");')
      expect(nested).toMatchObject({ type: 'FullReload', reason: expect.stringContaining('other.js') })
    }
    finally {
      await engine.close()
      await rm(root, { recursive: true, force: true })
    }
  })
})
