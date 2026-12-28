import {
  analyzeScript,
  analyzeScripts,
  mayContainPlatformApiAccess,
  mayContainStaticRequireLiteral,
} from '@weapp-vite/ast'
import * as fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { collectFeatureFlagsWithBabel } from '../../ast/src/operations/featureFlags'
import {
  analyzeScriptNative,
  analyzeScriptsNative,
  collectFeatureFlagsNative,
  mayContainPlatformApiAccessNative,
  mayContainStaticRequireLiteralNative,
} from '../index.js'

const PBT_SEED = Number(process.env.WEAPP_VITE_PBT_SEED ?? 20261225)
const PBT_RUNS = Number(process.env.WEAPP_VITE_PBT_RUNS ?? 120)

const MODULE_ID = 'wevu'
const HOOK_TO_FEATURE = {
  onPageScroll: 'enableOnPageScroll',
  onPullDownRefresh: 'enableOnPullDownRefresh',
  onReachBottom: 'enableOnReachBottom',
  onShareAppMessage: 'enableOnShareAppMessage',
  onShareTimeline: 'enableOnShareTimeline',
} as const
const HOOK_TO_FEATURE_JSON = JSON.stringify(HOOK_TO_FEATURE)

const hookNameArb = fc.constantFrom(...(Object.keys(HOOK_TO_FEATURE) as Array<keyof typeof HOOK_TO_FEATURE>))
const pkgSpecArb = fc.constantFrom('lodash', './util', '../shared/a', '中文-😀', '@scope/pkg')

const statementArb = fc.oneof(
  pkgSpecArb.map(spec => `require(${JSON.stringify(spec)});`),
  pkgSpecArb.map(spec => `require(\`${spec}\`);`),
  fc.constant('require(dynamicName);'),
  fc.constant('/* require("commented") */ void 1;'),
  fc.constantFrom(
    'wx.request({});',
    'my.getStorageSync("k");',
    'tt.showToast({ title: "ok" });',
    'wx["request"]({});',
    '/* wx. */ wx["getSystemInfo"]();',
    'void "wx.request()";',
    'void "首页😀";',
  ),
)

const featureScriptArb = fc.record({
  useNamed: fc.boolean(),
  useNamespace: fc.boolean(),
  namedHook: hookNameArb,
  namespaceHook: hookNameArb,
  callNamed: fc.boolean(),
  callNamespace: fc.boolean(),
  bodyStatements: fc.array(statementArb, { maxLength: 5 }),
  useCrlf: fc.boolean(),
}).map(({
  useNamed,
  useNamespace,
  namedHook,
  namespaceHook,
  callNamed,
  callNamespace,
  bodyStatements,
  useCrlf,
}) => {
  const lines: string[] = []
  if (useNamed) {
    lines.push(`import { ${namedHook} as aliasedHook } from '${MODULE_ID}'`)
  }
  if (useNamespace) {
    lines.push(`import * as wevuNs from '${MODULE_ID}'`)
  }
  lines.push(...bodyStatements)
  if (useNamed && callNamed) {
    lines.push('aliasedHook(() => {})')
  }
  if (useNamespace && callNamespace) {
    lines.push(`wevuNs.${namespaceHook}?.(() => {})`)
  }
  return lines.join(useCrlf ? '\r\n' : '\n')
})

beforeEach(() => {
  vi.stubEnv('WEAPP_VITE_NATIVE', '0')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('ast-native scriptAnalysis differential fuzzing', () => {
  it('matches JS baseline across analyzeScript, boolean prefilters, and collectFeatureFlags', async () => {
    await fc.assert(
      fc.property(featureScriptArb, (code) => {
        const jsRequire = mayContainStaticRequireLiteral(code, { engine: 'oxc' })
        const nativeRequire = mayContainStaticRequireLiteralNative(code)
        if (nativeRequire !== null && nativeRequire !== undefined) {
          expect(nativeRequire).toBe(jsRequire)
        }

        const jsPlatform = mayContainPlatformApiAccess(code, { engine: 'oxc' })
        const nativePlatform = mayContainPlatformApiAccessNative(code)
        if (nativePlatform !== null && nativePlatform !== undefined) {
          expect(nativePlatform).toBe(jsPlatform)
        }

        const jsFeatures = Array.from(collectFeatureFlagsWithBabel(code, MODULE_ID, HOOK_TO_FEATURE)).sort()
        const nativeFeatures = collectFeatureFlagsNative(code, MODULE_ID, HOOK_TO_FEATURE_JSON)
        if (nativeFeatures !== null && nativeFeatures !== undefined) {
          expect([...nativeFeatures].sort()).toEqual(jsFeatures)
        }

        const jsAnalysis = analyzeScript(code, {
          engine: 'oxc',
          featureFlags: {
            astEngine: 'oxc',
            moduleId: MODULE_ID,
            hookToFeature: HOOK_TO_FEATURE,
          },
        })
        const nativeAnalysis = analyzeScriptNative(code, MODULE_ID, HOOK_TO_FEATURE_JSON)
        if (nativeAnalysis !== null && nativeAnalysis !== undefined) {
          expect(nativeAnalysis.hasStaticRequireLiteral).toBe(jsAnalysis.hasStaticRequireLiteral)
          expect(nativeAnalysis.hasPlatformApiAccess).toBe(jsAnalysis.hasPlatformApiAccess)
          expect([...nativeAnalysis.featureFlags].sort()).toEqual(Array.from(jsAnalysis.featureFlags).sort())
        }
      }),
      { seed: PBT_SEED, numRuns: PBT_RUNS },
    )
  })

  it('batch analyzeScriptsNative equals item-wise analyzeScriptNative and JS baseline', async () => {
    await fc.assert(
      fc.property(fc.array(featureScriptArb, { minLength: 1, maxLength: 6 }), (codes) => {
        const nativeBatch = analyzeScriptsNative(codes.map(code => ({
          code,
          moduleId: MODULE_ID,
          hookToFeatureJson: HOOK_TO_FEATURE_JSON,
        })))
        const jsBatch = analyzeScripts(codes.map(code => ({
          code,
          featureFlags: {
            astEngine: 'oxc',
            moduleId: MODULE_ID,
            hookToFeature: HOOK_TO_FEATURE,
          },
        })), { engine: 'oxc' })

        expect(nativeBatch).toHaveLength(codes.length)
        for (let i = 0; i < codes.length; i++) {
          const single = analyzeScriptNative(codes[i], MODULE_ID, HOOK_TO_FEATURE_JSON)
          expect(nativeBatch[i]).toEqual(single)
          if (nativeBatch[i] !== null) {
            expect(nativeBatch[i]!.hasStaticRequireLiteral).toBe(jsBatch[i].hasStaticRequireLiteral)
            expect(nativeBatch[i]!.hasPlatformApiAccess).toBe(jsBatch[i].hasPlatformApiAccess)
            expect([...nativeBatch[i]!.featureFlags].sort()).toEqual(Array.from(jsBatch[i].featureFlags).sort())
          }
        }
      }),
      { seed: PBT_SEED + 1, numRuns: Math.min(PBT_RUNS, 60) },
    )
  })

  it('never panics on malformed syntax or arbitrary unicode strings', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (raw) => {
        expect(() => mayContainStaticRequireLiteralNative(raw)).not.toThrow()
        expect(() => mayContainPlatformApiAccessNative(raw)).not.toThrow()
        expect(() => collectFeatureFlagsNative(raw, MODULE_ID, HOOK_TO_FEATURE_JSON)).not.toThrow()
        expect(() => analyzeScriptNative(raw, MODULE_ID, HOOK_TO_FEATURE_JSON)).not.toThrow()
      }),
      { seed: PBT_SEED + 2, numRuns: PBT_RUNS },
    )
  })
})
