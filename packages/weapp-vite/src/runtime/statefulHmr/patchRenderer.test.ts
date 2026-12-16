import type { StatefulHmrDevEngineUpdate } from './viteAdapter'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { SourceMap } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { dev } from 'rolldown/experimental'
import { describe, expect, it, vi } from 'vitest'
import { renameAtomicFile } from '../../../../../scripts/utils/atomicRename'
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
    async function edit(id: string, source: string) {
      const file = path.join(root, id)
      await writeFile(`${file}.pending`, source)
      await renameAtomicFile(`${file}.pending`, file)
      const update = await vi.waitUntil(() => updates.shift(), { timeout: 5000 })
      await engine.ensureCurrentBuildFinish()
      if (update instanceof Error) {
        throw update
      }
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
    }
    finally {
      await engine.close()
      await rm(root, { recursive: true, force: true })
    }
  })
})
