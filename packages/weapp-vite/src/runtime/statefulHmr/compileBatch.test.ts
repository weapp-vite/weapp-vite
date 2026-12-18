import type { CompilerContext } from '../../context'
import type { WeappCompilerHmrPreparation } from '../../types/compilerPlugin'
import type { StatefulHmrSnapshot } from './globalStyles'
import type { HmrPreparationObservation } from './preparationProfile'
import path from 'pathe'
import { afterEach, expect, it, vi } from 'vitest'
import { compileHmrBatch } from './compileBatch'
import { createStatefulHmrGlobalStyleAssets, mergeStatefulHmrCompilerAssets } from './globalStyles'
import { StatefulHmrOutputCapabilities } from './outputCapabilities'

afterEach(() => vi.restoreAllMocks())

function compile(snapshot: StatefulHmrSnapshot, preparation: WeappCompilerHmrPreparation) {
  return compileHmrBatch({
    ctx: { configService: { outputExtensions: { wxml: 'wxml', wxss: 'wxss' } } } as CompilerContext,
    input: { revision: 1, changedFiles: ['page.vue'], sources: new Map() },
    needsSnapshot: true,
    patches: [],
    prepareProviders: async () => [preparation],
    rebuild: async () => snapshot,
    sourcemap: false,
  })
}

it('transforms getter-only native assets without mutating the producer snapshot', async () => {
  const asset = {
    type: 'asset' as const,
    fileName: 'pages/index.wxml',
    get source() { return '<view>before</view>' },
  }
  const output = [asset]
  const snapshot: StatefulHmrSnapshot = { output, componentPageGlobalStyleRoutes: [], glassEaselAnalysisByOwner: new Map() }
  const dispose = vi.fn()
  const result = await compile(snapshot, {
    transformTemplate: async ({ code }) => ({ code: code.replace('before', 'after') }),
    dispose,
  })

  expect(result.snapshot).not.toBe(snapshot)
  expect(result.snapshot?.output[0]).toMatchObject({ fileName: asset.fileName, source: '<view>after</view>' })
  expect(snapshot.output).toBe(output)
  expect(snapshot.output[0]).toBe(asset)
  expect(asset.source).toBe('<view>before</view>')
  await result.dispose()
  await result.dispose()
  expect(dispose).toHaveBeenCalledOnce()
})

it('preserves frozen snapshot assets and releases preparations when a later transform fails', async () => {
  const output = [
    { type: 'asset' as const, fileName: 'app.wxss', source: '.before{}' },
    { type: 'asset' as const, fileName: 'pages/index.wxml', source: '<view>before</view>' },
  ]
  const snapshot: StatefulHmrSnapshot = Object.freeze({ output, componentPageGlobalStyleRoutes: [], glassEaselAnalysisByOwner: new Map() })
  const failure = new Error('template transform rejected')
  const dispose = vi.fn()
  await expect(compile(snapshot, {
    assets: [{ fileName: 'app.wxss', code: '.after{}' }],
    transformTemplate: async () => { throw failure },
    dispose,
  })).rejects.toBe(failure)

  expect(snapshot.output).toBe(output)
  expect(output.map(asset => asset.source)).toEqual(['.before{}', '<view>before</view>'])
  expect(dispose).toHaveBeenCalledOnce()
})

it('keeps snapshot styles authoritative when compiler preparation also returns the same asset', async () => {
  const result = await compile(
    {
      output: [{ type: 'asset', fileName: 'pages/imported/index.wxss', source: '.imported { color: #456; }' }],
      componentPageGlobalStyleRoutes: [],
      glassEaselAnalysisByOwner: new Map(),
    },
    {
      assets: [{ fileName: 'pages/imported/index.wxss', code: '@import "../../styles/theme.wxss";' }],
    },
  )

  expect(result.snapshot?.output).toEqual([{
    type: 'asset',
    fileName: 'pages/imported/index.wxss',
    source: '.imported { color: #456; }',
  }])
  await result.dispose()
})

it('keeps snapshot styles authoritative when compiler preparation returns the same asset', async () => {
  const preparationAsset = { fileName: 'app.wxss', code: '.after{}' }
  const initial = createStatefulHmrGlobalStyleAssets([{ type: 'asset', fileName: 'app.wxss', source: '.before{}' }], 'wxss')
  const capabilities = new StatefulHmrOutputCapabilities('wxss')
  capabilities.published(initial, [], true)
  const result = await compileHmrBatch({
    ctx: { configService: { outputExtensions: { wxml: 'wxml', wxss: 'wxss' } } } as CompilerContext,
    input: { revision: 1, changedFiles: ['page.vue'], sources: new Map() },
    needsSnapshot: true,
    patches: [],
    prepareProviders: async () => [{ assets: [preparationAsset] }],
    rebuild: async () => ({ output: [{ type: 'asset', fileName: 'app.wxss', source: '.before{}' }] }),
    sourcemap: false,
  })

  expect(result.snapshot?.output).toEqual([{ type: 'asset', fileName: 'app.wxss', source: '.before{}' }])
  expect(result.compilerAssets).toEqual([preparationAsset])
  const published = createStatefulHmrGlobalStyleAssets(result.snapshot!.output, 'wxss')
  expect(published).toEqual(initial)
  expect(capabilities.fallback(published)).toBeUndefined()
  await result.dispose()
})

it('adds compiler styles that are missing from a style snapshot', async () => {
  const result = await compileHmrBatch({
    ctx: { configService: { outputExtensions: { wxml: 'wxml', wxss: 'wxss' } } } as CompilerContext,
    input: { revision: 1, changedFiles: ['src/theme.css'], sources: new Map() },
    needsSnapshot: true,
    patches: [],
    prepareProviders: async () => [{ assets: [{ fileName: 'app.wxss', code: '.generated{}' }] }],
    rebuild: async () => ({ output: [{ type: 'asset', fileName: 'pages/index.wxml', source: '<view />' }] }),
    sourcemap: false,
  })

  expect(result.snapshot?.output).toEqual([
    { type: 'asset', fileName: 'pages/index.wxml', source: '<view />' },
    { type: 'asset', fileName: 'app.wxss', source: '.generated{}' },
  ])
  await result.dispose()
})

it.each([
  { label: 'unchanged', width: 37 },
  { label: 'changed', width: 53 },
])('compares $label script-only provider CSS with the published bytes', async ({ width }) => {
  const initial = createStatefulHmrGlobalStyleAssets([{ type: 'asset', fileName: 'app.wxss', source: '.utility { width: 37px; }' }], 'wxss')
  const capabilities = new StatefulHmrOutputCapabilities('wxss')
  capabilities.published(initial, [], true)
  const assets = [{ fileName: 'app.wxss', code: `.utility { width: ${width}px; }` }]
  const rebuild = vi.fn(async () => {
    throw new Error('Script-only preparation must not require a snapshot')
  })
  const result = await compileHmrBatch({
    ctx: { configService: { outputExtensions: { wxml: 'wxml', wxss: 'wxss' } } } as CompilerContext,
    input: { revision: 1, changedFiles: ['src/page.ts'], sources: new Map([['src/page.ts', `const utility = "w-[${width}px]"`]]) },
    needsSnapshot: false,
    patches: [],
    prepareProviders: async () => [{ assets }],
    rebuild,
    sourcemap: false,
  })

  expect(result.snapshot).toBeUndefined()
  expect(result.compilerAssets).toEqual(assets)
  expect(rebuild).not.toHaveBeenCalled()
  const published = mergeStatefulHmrCompilerAssets(initial, result.compilerAssets.map(asset => ({
    type: 'asset',
    fileName: asset.fileName,
    source: asset.code,
  })), 'wxss', { createIfMissing: true })
  if (width === 37) {
    expect(published).toEqual(initial)
    expect(capabilities.fallback(published)).toBeUndefined()
  }
  else {
    expect(published).toContainEqual(expect.objectContaining({ source: '.utility { width: 53px; }' }))
    expect(capabilities.fallback(published)).toMatchObject({ code: 'stylesheet-output' })
  }
  await result.dispose()
})

it('attributes sequential preparation work to the captured input without changing the snapshot', async () => {
  let now = 10
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  const observations: HmrPreparationObservation[] = []
  const snapshot: StatefulHmrSnapshot = {
    output: [{ type: 'asset', fileName: 'page.wxml', source: '<view>before</view>' }],
  }
  const result = await compileHmrBatch({
    ctx: { configService: { cwd: path.resolve('.'), absoluteSrcRoot: path.resolve('src'), packageJson: {}, outputExtensions: { wxml: 'wxml', wxss: 'wxss' } } } as CompilerContext,
    input: { revision: 42, changedFiles: ['page.vue'], sources: new Map() },
    needsSnapshot: true,
    patches: [{ clientId: 'test', update: { type: 'Patch', code: 'globalThis.value = 1;', filename: 'update.js', changedIds: ['page.vue'] } }],
    prepareProviders: async () => {
      now += 3
      return [{
        transformTemplate: async ({ code }) => {
          now += 7
          return { code: code.replace('before', 'after') }
        },
        transformJavaScript: async ({ code }) => {
          now += 11
          return { code: code.replace('value = 1', 'value = 2') }
        },
      }]
    },
    rebuild: async () => {
      now += 5
      return snapshot
    },
    sourcemap: false,
    onPreparationStage: observation => observations.push(observation),
  })

  expect(observations.map(({ stage, startedAtMs, elapsedMs, status }) => ({ stage, startedAtMs, elapsedMs, status }))).toEqual([
    { stage: 'provider-wait', startedAtMs: 10, elapsedMs: 3, status: 'resolved' },
    { stage: 'snapshot-build', startedAtMs: 13, elapsedMs: 5, status: 'resolved' },
    { stage: 'template-transform', startedAtMs: 18, elapsedMs: 7, status: 'resolved' },
    { stage: 'patch-prepare', startedAtMs: 25, elapsedMs: 11, status: 'resolved' },
  ])
  expect(result.snapshot?.output[0]).toMatchObject({ source: '<view>after</view>' })
  expect(snapshot.output[0]).toMatchObject({ source: '<view>before</view>' })
  expect(result.code).toContain('globalThis.value = 2;')
  expect(result.changedIds).toEqual(['page.vue'])
  const pulled = await result.preparePatch({ type: 'Patch', filename: 'pulled.js', code: 'globalThis.value = 1;' })
  expect(pulled.code).toContain('globalThis.value = 2;')
  await result.dispose()
})

it('keeps failed snapshot evidence and preparation disposal when the diagnostic sink rejects', async () => {
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  const error = new Error('snapshot failure')
  const dispose = vi.fn()
  const observations: HmrPreparationObservation[] = []
  await expect(compileHmrBatch({
    ctx: {} as CompilerContext,
    input: { revision: 1, changedFiles: ['page.vue'], sources: new Map() },
    needsSnapshot: true,
    patches: [],
    prepareProviders: async () => {
      now += 2
      return [{ dispose }]
    },
    rebuild: async () => {
      now += 4
      throw error
    },
    sourcemap: false,
    onPreparationStage: (observation) => {
      observations.push(observation)
      throw new Error('diagnostic sink failure')
    },
  })).rejects.toBe(error)
  expect(observations.map(({ stage, status, elapsedMs }) => ({ stage, status, elapsedMs }))).toEqual([
    { stage: 'provider-wait', status: 'resolved', elapsedMs: 2 },
    { stage: 'snapshot-build', status: 'rejected', elapsedMs: 4 },
  ])
  expect(observations[1]!.error).toBe(error)
  expect(dispose).toHaveBeenCalledOnce()
})

it.each([
  { stage: 'provider-wait', boundary: 'begin', read: 0 },
  { stage: 'provider-wait', boundary: 'finish', read: 1 },
  { stage: 'snapshot-build', boundary: 'begin', read: 2 },
  { stage: 'snapshot-build', boundary: 'finish', read: 3 },
  { stage: 'template-transform', boundary: 'begin', read: 4 },
  { stage: 'template-transform', boundary: 'finish', read: 5 },
  { stage: 'patch-prepare', boundary: 'begin', read: 6 },
  { stage: 'patch-prepare', boundary: 'finish', read: 7 },
])('keeps compilation and disposal when the $stage $boundary clock throws', async ({ read }) => {
  let clockReads = 0
  let faultTriggered = false
  vi.spyOn(performance, 'now').mockImplementation(() => {
    if (clockReads++ === read) {
      faultTriggered = true
      throw new Error('diagnostic clock failure')
    }
    return clockReads
  })
  const dispose = vi.fn()
  const result = await compileHmrBatch({
    ctx: { configService: { outputExtensions: { wxml: 'wxml', wxss: 'wxss' } } } as CompilerContext,
    input: { revision: 1, changedFiles: ['page.vue'], sources: new Map() },
    needsSnapshot: true,
    patches: [],
    prepareProviders: async () => [{ transformTemplate: async ({ code }) => ({ code: code.replace('before', 'after') }), dispose }],
    rebuild: async () => ({ output: [{ type: 'asset', fileName: 'page.wxml', source: '<view>before</view>' }] }),
    sourcemap: false,
    onPreparationStage: () => {},
  })
  expect(faultTriggered).toBe(true)
  expect(result.snapshot?.output[0]).toMatchObject({ source: '<view>after</view>' })
  await result.dispose()
  await result.dispose()
  expect(dispose).toHaveBeenCalledOnce()
})

it.each([
  { stage: 'provider', boundary: 'begin', read: 0 },
  { stage: 'provider', boundary: 'finish', read: 1 },
  { stage: 'snapshot', boundary: 'begin', read: 2 },
  { stage: 'snapshot', boundary: 'finish', read: 3 },
])('preserves the $stage error and disposal when its $boundary clock throws', async ({ stage, read }) => {
  let clockReads = 0
  let faultTriggered = false
  vi.spyOn(performance, 'now').mockImplementation(() => {
    if (clockReads++ === read) {
      faultTriggered = true
      throw new Error('diagnostic clock failure')
    }
    return clockReads
  })
  const failure = new Error('compilation failure')
  const dispose = vi.fn()
  await expect(compileHmrBatch({
    ctx: {} as CompilerContext,
    input: { revision: 1, changedFiles: ['page.vue'], sources: new Map() },
    needsSnapshot: true,
    patches: [],
    prepareProviders: async () => {
      if (stage === 'provider') {
        throw failure
      }
      return [{ dispose }]
    },
    rebuild: async () => { throw failure },
    sourcemap: false,
    onPreparationStage: () => {},
  })).rejects.toBe(failure)
  expect(faultTriggered).toBe(true)
  expect(dispose).toHaveBeenCalledTimes(stage === 'provider' ? 0 : 1)
})

it('does not read the preparation clock when observation is disabled', async () => {
  const clock = vi.spyOn(performance, 'now')
  const result = await compile({
    output: [{ type: 'asset', fileName: 'page.wxml', source: '<view>before</view>' }],
  }, {
    transformTemplate: async ({ code }) => ({ code: code.replace('before', 'after') }),
  })
  expect(clock).not.toHaveBeenCalled()
  expect(result.snapshot?.output[0]).toMatchObject({ source: '<view>after</view>' })
  await result.dispose()
})
