import { beforeEach, describe, expect, it, vi } from 'vitest'

const supportsRaw = vi.hoisted(() => vi.fn(() => true))
vi.mock('oxc-parser', async importOriginal => ({
  ...await importOriginal<typeof import('oxc-parser')>(),
  rawTransferSupported: supportsRaw,
}))

const analyzeScriptSetupImportsFromCodeMock = vi.hoisted(() => vi.fn<typeof import('../../../../ast').analyzeScriptSetupImportsFromCode>(() => ({ status: 'complete', imports: [] })))
const readAndParseSfcMock = vi.hoisted(() => vi.fn())
const resolveUsingComponentReferenceMock = vi.hoisted(() => vi.fn())
const createReadAndParseSfcOptionsMock = vi.hoisted(() => vi.fn(() => ({
  checkMtime: false,
  resolveSrc: {
    resolveId: vi.fn(),
    checkMtime: false,
  },
})))

vi.mock('../../../../ast', async () => {
  const actual = await vi.importActual<typeof import('../../../../ast')>('../../../../ast')
  return {
    ...actual,
    analyzeScriptSetupImportsFromCode: analyzeScriptSetupImportsFromCodeMock,
  }
})

vi.mock('../../../vue/transform/usingComponentResolver', () => ({
  resolveUsingComponentReference: resolveUsingComponentReferenceMock,
}))

vi.mock('../../../utils/vueSfc', () => ({
  createReadAndParseSfcOptions: createReadAndParseSfcOptionsMock,
  readAndParseSfc: readAndParseSfcMock,
}))

vi.mock('../../../../logger', () => ({
  default: {
    warn: vi.fn(),
  },
}))

describe('applyScriptSetupUsingComponents ast engine smoke', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    readAndParseSfcMock.mockResolvedValue({
      descriptor: {
        template: {
          content: '<TButton />',
        },
        scriptSetup: {
          content: `
import TButton from './TButton'
          `.trim(),
        },
      },
      errors: [],
    })
    resolveUsingComponentReferenceMock.mockResolvedValue({
      from: undefined,
      resolvedId: undefined,
    })
  })

  it.each([
    [undefined, true, 'oxc'],
    [undefined, false, 'babel'],
    ['oxc', false, 'oxc'],
    ['babel', true, 'babel'],
  ] as const)('resolves %s with raw transfer support %s', async (engine, supported, expected) => {
    supportsRaw.mockReturnValue(supported)
    const { applyScriptSetupUsingComponents } = await import('./template')

    await applyScriptSetupUsingComponents({
      pluginCtx: {
        resolve: vi.fn(),
      } as any,
      vueEntryPath: '/project/src/components/demo.vue',
      source: '<template><TButton /></template><script setup>import TButton from "./TButton"</script>',
      templatePath: '',
      json: {},
      configService: {
        isDev: false,
        weappViteConfig: {
          ast: {
            engine,
          },
        },
      } as any,
      reExportResolutionCache: new Map(),
    })

    expect(analyzeScriptSetupImportsFromCodeMock).toHaveBeenCalledWith(
      expect.stringContaining('import TButton'),
      new Set(['TButton']),
      {
        astEngine: expected,
      },
    )
    expect(createReadAndParseSfcOptionsMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      {
        source: '<template><TButton /></template><script setup>import TButton from "./TButton"</script>',
      },
    )
  })

  it('skips sfc parse when provided source has no component tag candidates', async () => {
    const { applyScriptSetupUsingComponents } = await import('./template')

    await applyScriptSetupUsingComponents({
      pluginCtx: {
        resolve: vi.fn(),
      } as any,
      vueEntryPath: '/project/src/pages/plain/index.vue',
      source: '<template><view>{{ title }}</view></template><script setup>const title = "plain"</script>',
      templatePath: '',
      json: {},
      configService: {
        isDev: true,
        weappViteConfig: {},
      } as any,
      reExportResolutionCache: new Map(),
    })

    expect(readAndParseSfcMock).not.toHaveBeenCalled()
    expect(analyzeScriptSetupImportsFromCodeMock).not.toHaveBeenCalled()
  })

  it('resolves script setup usingComponents concurrently and applies them in import order', async () => {
    const { applyScriptSetupUsingComponents } = await import('./template')
    const json: any = {
      usingComponents: {
        SlowCard: '/legacy/slow-card',
      },
    }
    const externalComponentEntryMap = new Map<string, string>()
    const startedBeforeRelease: string[] = []
    let releaseSlow: (() => void) | undefined
    let slowReleased = false

    readAndParseSfcMock.mockResolvedValue({
      descriptor: {
        template: {
          content: '<SlowCard /><FastCard />',
        },
        scriptSetup: {
          content: `
import SlowCard from './SlowCard'
import FastCard from './FastCard'
          `.trim(),
        },
      },
      errors: [],
    })
    analyzeScriptSetupImportsFromCodeMock.mockReturnValue({ status: 'complete', imports: [
      {
        localName: 'SlowCard',
        importSource: './SlowCard',
        kind: 'default',
      },
      {
        localName: 'FastCard',
        importSource: './FastCard',
        kind: 'default',
      },
    ] })
    resolveUsingComponentReferenceMock.mockImplementation(async (_ctx, _configService, _cache, importSource: string) => {
      if (!slowReleased) {
        startedBeforeRelease.push(importSource)
      }
      if (importSource === './SlowCard') {
        await new Promise<void>((resolve) => {
          releaseSlow = () => {
            slowReleased = true
            resolve()
          }
        })
        return {
          from: '/components/slow-card/index',
          resolvedId: '/project/src/components/slow-card/index.vue',
        }
      }
      return {
        from: '/components/fast-card/index',
        resolvedId: '/project/src/components/fast-card/index.vue',
      }
    })

    const pending = applyScriptSetupUsingComponents({
      pluginCtx: {
        resolve: vi.fn(),
      } as any,
      vueEntryPath: '/project/src/pages/demo/index.vue',
      templatePath: '',
      json,
      configService: {
        isDev: false,
        weappViteConfig: {},
      } as any,
      reExportResolutionCache: new Map(),
      externalComponentEntryMap,
    })

    await vi.waitFor(() => {
      expect(releaseSlow).toBeDefined()
      expect(startedBeforeRelease).toEqual(['./SlowCard', './FastCard'])
    })
    releaseSlow?.()
    await pending

    expect(json.usingComponents).toEqual({
      SlowCard: '/components/slow-card/index',
      FastCard: '/components/fast-card/index',
    })
    expect(externalComponentEntryMap).toEqual(new Map([
      ['components/slow-card/index', '/project/src/components/slow-card/index.vue'],
      ['components/fast-card/index', '/project/src/components/fast-card/index.vue'],
    ]))
  })
})
