import type { RolldownOutput } from 'rolldown'
import type { CompilerContext } from '../../../context'
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { runInNewContext } from 'node:vm'
import path from 'pathe'
import { dev } from 'rolldown/experimental'
import { DevRuntime } from 'rolldown/experimental/runtime'
import { describe, expect, it, vi } from 'vitest'
import { normalizeFsResolvedId } from '../../../utils/resolvedId'
import { createChunkEmitter } from './chunkEmitter'
import { EntryChunkLifecycle } from './entryChunkLifecycle'

function createLazyEntryQuery(output: RolldownOutput | undefined, lazyId: string, root: string): string {
  const runtime = new DevRuntime()
  const graphSources = output?.output.flatMap(item => item.type === 'chunk'
    ? [...item.code.matchAll(/__rolldown_runtime__\.registerGraph\((\{[\s\S]*?\})\);/g)].map(match => match[1]!)
    : []) ?? []
  if (!graphSources.length) {
    throw new Error('Initial output did not register its module graph')
  }
  for (const graphSource of graphSources) {
    runtime.registerGraph(runInNewContext(`(${graphSource})`) as Parameters<DevRuntime['registerGraph']>[0])
  }
  const candidate = path.relative(root, lazyId.replace(/([?&])rolldown-lazy=1(?:&|$)/, '$1').replace(/[?&]$/, ''))
  if (!runtime.nums.has(candidate)) {
    throw new Error(`Lazy module ${candidate} is absent from the initial module graph`)
  }
  return runtime.encodeHave(new Set(), new Set([candidate]), 1)
}

describe('entry chunks in the real DevEngine partial scanner', () => {
  it.each(['native', 'resolved-query-id'] as const)('reuses an independent component entry after the full scan with %s cache IDs', async (idStyle) => {
    const root = await realpath(await mkdtemp(path.join(tmpdir(), 'entry-chunk-scan-')))
    const main = path.join(root, 'main.js')
    const lazy = path.join(root, 'lazy.js')
    const child = path.join(root, 'child.js')
    await Promise.all([
      writeFile(main, 'export const open = () => import("./lazy.js")'),
      writeFile(lazy, 'export const label = "lazy-owner"'),
      writeFile(child, 'export const label = "independent-child"'),
    ])
    const lifecycle = new EntryChunkLifecycle(() => {
      throw new Error('Existing entries must not request a full rebuild')
    })
    const emitter = createChunkEmitter({
      relativeOutputPath: (id: string) => path.relative(root, id),
    } as CompilerContext['configService'], new Set(), undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, lifecycle)
    const errors: Error[] = []
    let output: RolldownOutput | undefined
    const lazyModuleIds = new Map<string, string>()
    const engine = await dev({
      cwd: root,
      input: main,
      experimental: { devMode: { lazy: true } },
      plugins: [{
        name: 'entry-chunk-scan-fixture',
        buildStart: () => lifecycle.beginBuild(),
        buildEnd: () => lifecycle.endBuild(),
        moduleParsed(info) {
          // 保留解析查询参数，仅在编码拉取请求时移除 scanner 的 lazy 标记。
          for (const id of info.dynamicallyImportedIds) {
            lazyModuleIds.set(normalizeFsResolvedId(id), id)
          }
        },
        resolveId(source, importer) {
          if (idStyle !== 'resolved-query-id' || (!source.startsWith('.') && source !== main)) {
            return null
          }
          const resolved = source === main ? main : path.resolve(path.dirname(normalizeFsResolvedId(importer ?? main)), source)
          return source === main ? main : `${resolved}?cache-identity`
        },
        async load(id) {
          const source = normalizeFsResolvedId(id)
          if (source === main || source === lazy) {
            await Promise.all(emitter.call(this, [await this.resolve(child)]))
            return await readFile(normalizeFsResolvedId(id), 'utf8')
          }
        },
      }],
    }, { entryFileNames: 'main.js' }, {
      watch: { enabled: false, skipWrite: true },
      onOutput: (result) => {
        if (result instanceof Error) {
          errors.push(result)
        }
        else {
          output = result
        }
      },
    })
    try {
      await engine.run()
      await engine.ensureCurrentBuildFinish()
      expect(errors).toEqual([])
      // 元数据扫描可能没有重放已缓存入口；注册权威仍是原生引擎的现存入口图。
      lifecycle.beginBuild()
      lifecycle.endBuild()
      const lazyId = lazyModuleIds.get(lazy)
      expect(lazyId, JSON.stringify([...lazyModuleIds.values()])).toBeTypeOf('string')
      const patch = await engine.renderPatch(createLazyEntryQuery(output, lazyId!, root))
      expect(patch.type).toBe('Patch')
      if (patch.type !== 'Patch') {
        throw new Error('Expected a rendered lazy entry payload')
      }
      expect(patch.code).toContain('lazy-owner')
    }
    finally {
      await engine.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('defers a new component to a full scan, removes its output on the next full scan, and resumes partial loads', async () => {
    const root = await realpath(await mkdtemp(path.join(tmpdir(), 'entry-chunk-topology-')))
    const main = path.join(root, 'main.js')
    const lazy = path.join(root, 'lazy.js')
    const nextLazy = path.join(root, 'next.js')
    const child = path.join(root, 'child.js')
    await Promise.all([
      writeFile(main, 'export const open = () => [import("./lazy.js"), import("./next.js")]'),
      writeFile(lazy, 'export const label = "first-owner"'),
      writeFile(nextLazy, 'export const label = "next-owner"'),
      writeFile(child, 'export const label = "added-child"'),
    ])
    const requestFullBuild = vi.fn()
    const lifecycle = new EntryChunkLifecycle(requestFullBuild)
    const emitter = createChunkEmitter({
      relativeOutputPath: (id: string) => path.relative(root, id),
    } as CompilerContext['configService'], new Set(), undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, lifecycle)
    let components: string[] = []
    const outputs: string[][] = []
    const errors: Error[] = []
    let latestOutput: RolldownOutput | undefined
    const lazyModuleIds = new Map<string, string>()
    const engine = await dev({
      cwd: root,
      input: main,
      experimental: { devMode: { lazy: true } },
      plugins: [{
        name: 'entry-chunk-topology-fixture',
        buildStart: () => lifecycle.beginBuild(),
        buildEnd: () => lifecycle.endBuild(),
        moduleParsed(info) {
          // 保留解析查询参数，仅在编码拉取请求时移除 scanner 的 lazy 标记。
          for (const id of info.dynamicallyImportedIds) {
            lazyModuleIds.set(normalizeFsResolvedId(id), id)
          }
        },
        async load(id) {
          if ([main, lazy, nextLazy].includes(normalizeFsResolvedId(id))) {
            await Promise.all(emitter.call(this, await Promise.all(components.map(id => this.resolve(id)))))
            return await readFile(normalizeFsResolvedId(id), 'utf8')
          }
        },
      }],
    }, { entryFileNames: 'main.js' }, {
      watch: { enabled: false, skipWrite: true },
      onOutput: (result) => {
        if (result instanceof Error) {
          errors.push(result)
        }
        else {
          latestOutput = result
          outputs.push(result.output.map(item => item.fileName))
        }
      },
    })
    const rebuild = async () => {
      engine.triggerFullBuild()
      await engine.ensureLatestBuildOutput()
      expect(errors).toEqual([])
    }
    try {
      await engine.run()
      await engine.ensureCurrentBuildFinish()
      expect(outputs.at(-1)).not.toContain('child.js')
      components = [child]
      const lazyId = lazyModuleIds.get(lazy)
      const nextLazyId = lazyModuleIds.get(nextLazy)
      expect(lazyId, JSON.stringify([...lazyModuleIds.values()])).toBeTypeOf('string')
      expect(nextLazyId, JSON.stringify([...lazyModuleIds.values()])).toBeTypeOf('string')
      await expect(engine.renderPatch(createLazyEntryQuery(latestOutput, lazyId!, root))).resolves.toMatchObject({ type: 'Patch', code: expect.stringContaining('first-owner') })
      expect(requestFullBuild).toHaveBeenCalledExactlyOnceWith(child)
      await rebuild()
      expect(outputs.at(-1)).toContain('child.js')
      components = []
      await rebuild()
      expect(outputs.at(-1)).not.toContain('child.js')
      components = [child]
      await rebuild()
      expect(outputs.at(-1)).toContain('child.js')
      await expect(engine.renderPatch(createLazyEntryQuery(latestOutput, nextLazyId!, root))).resolves.toMatchObject({ type: 'Patch', code: expect.stringContaining('next-owner') })
      expect(requestFullBuild).toHaveBeenCalledTimes(1)
    }
    finally {
      await engine.close()
      await rm(root, { recursive: true, force: true })
    }
  })
})
