import type { CompilerContext } from '../../../../../context'
import { describe, expect, it, vi } from 'vitest'
import { resolveVueSfcHmrSignatures } from 'wevu/compiler'
import { attachHmrRuntimeSession, getHmrRuntimeSession } from '../../../../../runtime/hmrRuntimeSession'
import { getEntryAnalysisFacts } from './index'

vi.mock(import('wevu/compiler'), async (importOriginal) => {
  const compiler = await importOriginal()
  return { ...compiler, resolveVueSfcHmrSignatures: vi.fn(compiler.resolveVueSfcHmrSignatures) }
})

function context(sourceConfig?: object, overrides: Record<string, unknown> = {}) {
  return {
    configService: {
      options: { sourceConfig },
      cwd: 'project',
      absoluteSrcRoot: 'src',
      platform: 'weapp',
      isDev: true,
      ...overrides,
    },
  } as unknown as CompilerContext
}

describe('entry content facts ownership', () => {
  it('shares facts across independent snapshots while isolating sessions, configs and targets', () => {
    const sourceConfig = {}
    const owner = context(sourceConfig)
    const snapshot = context(sourceConfig)
    const reconfigured = context({})
    const otherPlatform = context(sourceConfig, { platform: 'alipay' })
    const otherRoot = context(sourceConfig, { absoluteSrcRoot: 'plugin' })
    for (const child of [snapshot, reconfigured, otherPlatform, otherRoot]) {
      attachHmrRuntimeSession(child, getHmrRuntimeSession(owner))
    }
    const facts = getEntryAnalysisFacts(owner)
    expect(getEntryAnalysisFacts(snapshot)).toBe(facts)
    expect(getEntryAnalysisFacts(context(sourceConfig))).not.toBe(facts)
    expect(getEntryAnalysisFacts(reconfigured)).not.toBe(facts)
    expect(getEntryAnalysisFacts(otherPlatform)).not.toBe(facts)
    expect(getEntryAnalysisFacts(otherRoot)).not.toBe(facts)
  })

  it('keeps contexts without a source config independent', () => {
    const owner = context()
    const snapshot = context()
    attachHmrRuntimeSession(snapshot, getHmrRuntimeSession(owner))
    expect(getEntryAnalysisFacts(snapshot)).not.toBe(getEntryAnalysisFacts(owner))
  })

  it('rebuilds evicted root scopes without retaining every dynamic root', () => {
    const sourceConfig = {}
    const owner = context(sourceConfig)
    const contexts = Array.from({ length: 9 }, (_, index) => {
      const child = context(sourceConfig, { absoluteSrcRoot: `root-${index}` })
      attachHmrRuntimeSession(child, getHmrRuntimeSession(owner))
      return child
    })
    const first = getEntryAnalysisFacts(contexts[0])
    for (const child of contexts.slice(1, -1)) {
      getEntryAnalysisFacts(child)
    }
    const latest = getEntryAnalysisFacts(contexts[8])
    expect(getEntryAnalysisFacts(contexts[8])).toBe(latest)
    expect(getEntryAnalysisFacts(contexts[0])).not.toBe(first)
  })

  it('evicts old and oversized static config facts', () => {
    const { staticVueConfigCache } = getEntryAnalysisFacts(context({}))
    for (let index = 0; index < 513; index += 1) {
      staticVueConfigCache.set(`component-${index}.vue`, { source: '<template><view /></template>' })
    }
    expect(staticVueConfigCache.has('component-0.vue')).toBe(false)
    expect(staticVueConfigCache.has('component-512.vue')).toBe(true)
    staticVueConfigCache.set('oversized.vue', { source: 'x'.repeat(9 * 1024 * 1024) })
    expect(staticVueConfigCache.has('oversized.vue')).toBe(false)
    expect(staticVueConfigCache.size).toBeLessThanOrEqual(512)
  })
})

it('reuses signatures only for the same raw source and filename, and observes edits and recovery', () => {
  const { resolveSignatures } = getEntryAnalysisFacts(context({}))
  const filename = '/src/component.vue'
  const source = '<template><view class="one" /></template>'
  const analyze = vi.mocked(resolveVueSfcHmrSignatures).mockClear()
  const first = resolveSignatures(source, filename)
  expect(first.blockSignatures).toBeDefined()
  expect(resolveSignatures(source, filename)).toEqual(first)
  expect(analyze).toHaveBeenCalledTimes(1)
  resolveSignatures(source, '/src/other.vue')
  expect(analyze).toHaveBeenLastCalledWith(source, '/src/other.vue')
  expect(resolveSignatures(source.replace('one', 'two'), filename).blockSignatures?.template).not.toBe(first.blockSignatures?.template)
  expect(resolveSignatures('<template><view /></template', filename).blockSignatures).toBeUndefined()
  expect(resolveSignatures(source, filename)).toEqual(first)
})

it('recomputes evicted signatures even when the compiler still knows the descriptor', () => {
  const { resolveSignatures } = getEntryAnalysisFacts(context({}))
  const analyze = vi.mocked(resolveVueSfcHmrSignatures)
  const source = '<template><view /></template>'
  const filename = '/src/old.vue'
  const first = resolveSignatures(source, filename)
  for (let index = 0; index < 512; index += 1) {
    resolveSignatures(source, `/src/new-${index}.vue`)
  }
  analyze.mockClear()
  expect(resolveSignatures(source, filename)).toEqual(first)
  expect(analyze).toHaveBeenCalledWith(source, filename)
})
