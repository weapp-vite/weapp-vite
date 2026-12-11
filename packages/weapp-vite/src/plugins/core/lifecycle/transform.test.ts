import {
  REQUEST_GLOBAL_ACTUALS_KEY,
  REQUEST_GLOBAL_EXPOSE_HELPER,
  REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER,
  WEAPP_VITE_IMPORT_META_ENV_KEY,
} from '@weapp-core/constants'
import { parseSync } from 'oxc-parser'
import { describe, expect, it, vi } from 'vitest'
import { compileScript, parse as parseSfc } from 'vue/compiler-sfc'
import { createSidecarSourceSpecifier } from '../../../moduleGraph/protocol'
import { createWebRuntimeNativeInject, WEB_RUNTIME_GLOBAL_VIRTUAL_PREFIX } from '../../../runtime/config/internal/injectRequestGlobals/nativeInject'
import { createImportMetaDefineRegistry } from '../../../utils/importMeta'
import { createTransformHook } from './transform'

const mayContainRequestGlobalsUsageByTextMock = vi.hoisted(() => vi.fn())

vi.mock('../../../runtime/config/internal/injectRequestGlobals', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../runtime/config/internal/injectRequestGlobals')>()
  return {
    ...actual,
    mayContainRequestGlobalsUsageByText: (...args: Parameters<typeof actual.mayContainRequestGlobalsUsageByText>) => {
      mayContainRequestGlobalsUsageByTextMock(...args)
      return actual.mayContainRequestGlobalsUsageByText(...args)
    },
  }
})

function createCachedEnvLinePattern(prefix: string) {
  return new RegExp(
    `${prefix}.*globalThis\\["${WEAPP_VITE_IMPORT_META_ENV_KEY}"\\].*JSON\\.parse\\(`,
  )
}

function createConfigServiceMock(options?: {
  absoluteSrcRoot?: string
  defineImportMetaEnv?: Record<string, any>
  packageJson?: Record<string, any>
  weappViteConfig?: Record<string, any>
}) {
  const absoluteSrcRoot = options?.absoluteSrcRoot ?? '/project/src'
  const defineImportMetaEnv = options?.defineImportMetaEnv ?? {}

  return {
    absoluteSrcRoot,
    defineImportMetaEnv,
    importMetaDefineRegistry: createImportMetaDefineRegistry({
      defineEntries: defineImportMetaEnv,
    }),
    packageJson: options?.packageJson ?? {
      dependencies: {},
    },
    weappViteConfig: options?.weappViteConfig ?? {},
    relativeAbsoluteSrcRoot(id: string) {
      return id.replace(`${absoluteSrcRoot}/`, '')
    },
    relativeOutputPath(id: string) {
      return id.replace(`${absoluteSrcRoot}/`, '')
    },
  }
}

describe('core lifecycle transform hook injectWeapi', () => {
  it('skips sidecar source graph modules', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock(),
      },
    } as any)

    await expect(transform(
      'export default "<script>const url = import.meta.url</script>"',
      createSidecarSourceSpecifier('/project/src/pages/home.vue', '/project/src/pages/home.vue', 'script'),
    )).resolves.toBeNull()
  })

  it('replaces import.meta.filename, import.meta.url, import.meta.dirname and bare import.meta in script files', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          defineImportMetaEnv: {
            'import.meta.env': '{"MODE":"production","FEATURE_FLAG":"on"}',
          },
        }),
      },
    } as any)

    const result = await transform(
      'export const filename = import.meta.filename; export const url = import.meta.url; export const dirname = import.meta.dirname; export const flag = import.meta.env.FEATURE_FLAG; export const meta = import.meta',
      '/project/src/pages/import-meta/index.ts',
    )
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain('"/pages/import-meta/index.js"')
    expect(code).toContain('"/pages/import-meta/index.js"')
    expect(code).toContain('"/pages/import-meta"')
    expect(code).toContain('import.meta.env.FEATURE_FLAG')
    expect(code).toContain('"filename":"/pages/import-meta/index.js"')
    expect(code).toContain('"url":"/pages/import-meta/index.js"')
    expect(code).not.toContain('import.meta.url')
  })

  it('replaces import.meta access in raw vue sfc script blocks', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          defineImportMetaEnv: {
            'import.meta.env': '{"MODE":"production","FEATURE_FLAG":"on"}',
          },
        }),
      },
    } as any)

    const result = await transform(
      [
        '<script setup lang="ts">',
        'const metaUrl = import.meta.url',
        'const featureFlag = import.meta.env.FEATURE_FLAG',
        '</script>',
        '<template><view /></template>',
      ].join('\n'),
      '/project/src/pages/import-meta/index.vue',
    )
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain('const metaUrl = "/pages/import-meta/index.js"')
    expect(code).toContain('const featureFlag = "on"')
    expect(code).not.toContain('import.meta.url')
  })

  it('keeps bare import.meta.env replacements on a single expression line in vue sfc script blocks', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          defineImportMetaEnv: {
            'import.meta.env': '{"MODE":"production","FEATURE_FLAG":"on"}',
            'import.meta.env.FEATURE_FLAG': '"on"',
          },
        }),
      },
    } as any)

    const result = await transform(
      [
        '<script setup lang="ts">',
        'const env = import.meta.env',
        'const meta = import.meta',
        '</script>',
        '<template><view /></template>',
      ].join('\n'),
      '/project/src/pages/import-meta/index.vue',
    )
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toMatch(createCachedEnvLinePattern('const env = '))
    expect(code).toMatch(createCachedEnvLinePattern('"env":\\(?'))
    expect(code).not.toContain('const env = {\n')
    expect(code).not.toContain('env: {\n')
  })

  it('leaves native dotted global access to Rolldown inject without a bridge', async () => {
    const transform = createTransformHook({
      nativeWebRuntimeInjectEnabled: true,
      nativeWebRuntimeInjectPlan: createWebRuntimeNativeInject(['fetch', 'Request', 'Response']),
      ctx: {
        configService: createConfigServiceMock({
          weappViteConfig: {
            appPrelude: { mode: 'usage' },
            injectWebRuntimeGlobals: {
              enabled: true,
              targets: ['fetch', 'Request', 'Response'],
            },
          },
        }),
      },
    } as any)

    await expect(transform(
      'export function read() { return globalThis.fetch("/api") }',
      '/project/node_modules/.pnpm/axios@1.0.0/node_modules/axios/lib/adapters/fetch.js',
    )).resolves.toBeNull()
  })

  it.each([
    '/project/node_modules/.pnpm/axios@1.0.0/node_modules/axios/lib/adapters/fetch.js',
    '/project/node_modules/@wevu/web-apis/dist/runtime.mjs',
    '/project/packages-runtime/web-apis/src/runtime.ts',
  ])('adds a native global bridge for computed explicit global access in %s', async (moduleId) => {
    const transform = createTransformHook({
      nativeWebRuntimeInjectEnabled: true,
      nativeWebRuntimeInjectPlan: createWebRuntimeNativeInject(['fetch', 'Request', 'Response']),
      ctx: {
        configService: createConfigServiceMock({
          weappViteConfig: {
            appPrelude: { mode: 'usage' },
            injectWebRuntimeGlobals: {
              enabled: true,
              targets: ['fetch', 'Request', 'Response'],
            },
          },
        }),
      },
    } as any)

    const result = await transform(
      'export function read() { return globalThis["fetch"]("/api") }',
      moduleId,
    )
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain(`import "${WEB_RUNTIME_GLOBAL_VIRTUAL_PREFIX}fetch";`)
    expect(code).not.toContain(`${WEB_RUNTIME_GLOBAL_VIRTUAL_PREFIX}Request;`)
    expect(code).toContain('export function read() { return globalThis["fetch"]("/api") }')
  })

  it('does not add a global bridge for free identifiers in third-party modules', async () => {
    const transform = createTransformHook({
      nativeWebRuntimeInjectEnabled: true,
      nativeWebRuntimeInjectPlan: createWebRuntimeNativeInject(['AbortController']),
      ctx: {
        configService: createConfigServiceMock({
          weappViteConfig: {
            appPrelude: { mode: 'usage' },
            injectWebRuntimeGlobals: {
              enabled: true,
              targets: ['AbortController'],
            },
          },
        }),
      },
    } as any)

    const result = await transform(
      'export function read() { return fetch("/api") }',
      '/project/node_modules/.pnpm/axios@1.0.0/node_modules/axios/lib/adapters/fetch.js',
    )

    expect(result).toBeNull()
  })

  it('skips legacy usage scans when native lazy bindings are active', async () => {
    mayContainRequestGlobalsUsageByTextMock.mockClear()
    const transform = createTransformHook({
      nativeWebRuntimeInjectEnabled: true,
      nativeWebRuntimeInjectPlan: createWebRuntimeNativeInject(['fetch']),
      ctx: {
        configService: createConfigServiceMock({
          packageJson: { dependencies: { axios: '^1.0.0' } },
          weappViteConfig: {
            appPrelude: { mode: 'usage' },
            injectWebRuntimeGlobals: { targets: ['fetch'] },
          },
        }),
      },
    } as any)

    await expect(transform(
      'export const read = () => fetch("/api")',
      '/project/src/pages/home/index.ts',
    )).resolves.toBeNull()
    expect(mayContainRequestGlobalsUsageByTextMock).not.toHaveBeenCalled()
  })

  it.each(['inline', 'entry', 'require'] as const)('keeps legacy usage scans for appPrelude mode %s', async (mode) => {
    mayContainRequestGlobalsUsageByTextMock.mockClear()
    const transform = createTransformHook({
      nativeWebRuntimeInjectEnabled: false,
      nativeWebRuntimeInjectPlan: null,
      ctx: {
        configService: createConfigServiceMock({
          packageJson: { dependencies: { axios: '^1.0.0' } },
          weappViteConfig: {
            appPrelude: { mode },
            injectWebRuntimeGlobals: { targets: ['fetch'] },
          },
        }),
      },
      loadedEntrySet: new Set(['/project/src/pages/home/index.ts']),
      entriesMap: new Map(),
    } as any)

    const result = await transform(
      'export const read = () => fetch("/api")',
      '/project/src/pages/home/index.ts',
    )
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain('installWebRuntimeGlobals')
    expect(code).not.toContain(WEB_RUNTIME_GLOBAL_VIRTUAL_PREFIX)
    expect(mayContainRequestGlobalsUsageByTextMock).toHaveBeenCalled()
  })

  it('injects request globals for declared page entries as transform fallback', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          packageJson: {
            dependencies: {
              axios: '^1.0.0',
            },
          },
        }),
      },
      entriesMap: new Map([
        ['pages/request-globals/fetch', { type: 'page', path: 'pages/request-globals/fetch' }],
      ]),
    } as any)

    const result = await transform('export const value = fetch("/api")', '/project/src/pages/request-globals/fetch.vue')
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain('installWebRuntimeGlobals')
    expect(code).toContain('"fetch","Headers","Request","Response","TextEncoder","TextDecoder","AbortController","AbortSignal","XMLHttpRequest"')
    expect(code).not.toContain('"WebSocket"')
    expect(code).toContain('export const value = fetch("/api")')
  })

  it('injects request globals for loaded page entries even before entriesMap is populated', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          packageJson: {
            dependencies: {
              axios: '^1.0.0',
            },
          },
        }),
      },
      loadedEntrySet: new Set(['/project/src/pages/request-globals/fetch.vue']),
      entriesMap: new Map(),
    } as any)

    const result = await transform('export const value = fetch("/api")', '/project/src/pages/request-globals/fetch.vue')
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain('installWebRuntimeGlobals')
    expect(code).toContain('"fetch","Headers","Request","Response","TextEncoder","TextDecoder","AbortController","AbortSignal","XMLHttpRequest"')
    expect(code).not.toContain('"WebSocket"')
    expect(code).toContain('export const value = fetch("/api")')
  })

  it('injects request globals into existing vue script blocks when transform fallback receives raw sfc code', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          packageJson: {
            dependencies: {
              axios: '^1.0.0',
            },
          },
        }),
      },
      loadedEntrySet: new Set(['/project/src/pages/request-globals/fetch.vue']),
      entriesMap: new Map(),
    } as any)

    const result = await transform(
      [
        '<script setup lang="ts">',
        'const value = fetch("/api")',
        '</script>',
        '<script lang="ts">',
        'export default {}',
        '</script>',
      ].join('\n'),
      '/project/src/pages/request-globals/fetch.vue',
    )
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code.match(/<script\b/g)?.length).toBe(2)
    expect(code).toContain('import { installWebRuntimeGlobals as __weappViteInstallRequestGlobals } from "weapp-vite/web-apis"')
    expect(code).toContain('export default {}')
  })

  it('injects request globals into script-setup-only vue sfc raw code for next web runtime globals', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          weappViteConfig: {
            injectWebRuntimeGlobals: {
              enabled: true,
            },
          },
        }),
      },
      loadedEntrySet: new Set(['/project/src/pages/issue-448/index.vue']),
      entriesMap: new Map(),
    } as any)

    const result = await transform(
      [
        '<script setup lang="ts">',
        'const encoded = btoa("AB")',
        'const decoded = atob(encoded)',
        'const duration = performance.now()',
        'const random = crypto.getRandomValues(new Uint8Array(4))',
        'const eventType = new Event("tick").type',
        'const customEventType = new CustomEvent("payload").type',
        'queueMicrotask(() => {})',
        '</script>',
        '<template><view>{{ decoded }}</view></template>',
      ].join('\n'),
      '/project/src/pages/issue-448/index.vue',
    )
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain('import { installWebRuntimeGlobals as __weappViteInstallRequestGlobals } from "weapp-vite/web-apis"')
    expect(code).toContain('"atob","btoa","queueMicrotask","performance","crypto","Event","CustomEvent"')
    expect(code).toContain('const encoded = btoa("AB")')
    expect(code).not.toContain('var atob =')
    expect(code).not.toContain('var btoa =')
  })

  it('keeps request globals out of script setup returned bindings', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          weappViteConfig: {
            injectWebRuntimeGlobals: {
              enabled: true,
            },
          },
        }),
      },
      loadedEntrySet: new Set(['/project/src/pages/request-globals/index.vue']),
      entriesMap: new Map(),
    } as any)

    const result = await transform(
      [
        '<script setup lang="ts">',
        'const responsePromise = fetch("/api")',
        '</script>',
        '<template><view>{{ responsePromise }}</view></template>',
      ].join('\n'),
      '/project/src/pages/request-globals/index.vue',
    )
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''
    const { descriptor } = parseSfc(code, {
      filename: 'request-globals.vue',
    })
    const compiled = compileScript(descriptor, {
      id: 'request-globals',
    }).content

    expect(code).toContain('installWebRuntimeGlobals')
    expect(compiled).toContain('const responsePromise = fetch("/api")')
    expect(compiled).not.toContain('get fetch()')
    expect(compiled).not.toContain('get Headers()')
    expect(compiled).not.toContain('get XMLHttpRequest()')
  })

  it('injects passive local bindings for manual installRequestGlobals usage without auto mode', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock(),
      },
      loadedEntrySet: new Set(['/project/src/shared/request-globals.ts']),
      entriesMap: new Map(),
    } as any)

    const result = await transform(
      [
        'import { installRequestGlobals } from "@wevu/web-apis"',
        'installRequestGlobals()',
        'console.log(fetch, URL)',
      ].join('\n'),
      '/project/src/shared/request-globals.ts',
    )
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain(REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER)
    expect(code).toContain(`function ${REQUEST_GLOBAL_EXPOSE_HELPER}(name,value)`)
    expect(code).toContain(`var fetch = ${REQUEST_GLOBAL_EXPOSE_HELPER}("fetch",typeof ${REQUEST_GLOBAL_ACTUALS_KEY}["fetch"]==="function"`)
    expect(code).not.toContain('__weappViteInstallRequestGlobals')
  })

  it('rewrites wx/my member access to configured global api', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
        }),
      },
    } as any)

    const result = await transform('export const a = wx.showToast({ title: "ok" }); export const b = my.setClipboardData({ data: "x" })', '/project/src/a.ts')

    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''
    expect(code).toContain('showToast')
    expect(code).toContain('setClipboardData')
    expect(code).toContain('typeof globalThis')
    expect(code).not.toContain('wx.showToast')
    expect(code).not.toContain('my.setClipboardData')
  })

  it('does not rewrite when replaceWx is disabled', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
            },
          },
        }),
      },
    } as any)

    const result = await transform('export const a = wx.showToast({ title: "ok" })', '/project/src/a.ts')
    expect(result).toBeNull()
  })

  it('does not rewrite files outside src root', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
        }),
      },
    } as any)

    const result = await transform('export const a = wx.showToast({ title: "ok" })', '/project/node_modules/pkg/index.js')
    expect(result).toBeNull()
  })

  it('fast rejects source files without import.meta, request globals or platform api hints', async () => {
    const profile = {}
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock(),
        runtimeState: {
          build: {
            hmr: {
              profile,
            },
          },
        },
      },
    } as any)

    const result = await transform('export const value = foo.bar({ title: "ok" })', '/project/src/pages/index/index.ts')

    expect(result).toBeNull()
    expect(profile).toEqual({})
  })

  it('fast rejects auto request globals projects when source has no usage hints', async () => {
    const profile = {}
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          packageJson: {
            dependencies: {
              axios: '^1.0.0',
            },
          },
        }),
        runtimeState: {
          build: {
            hmr: {
              profile,
            },
          },
        },
      },
      loadedEntrySet: new Set(['/project/src/pages/request-globals/plain.ts']),
      entriesMap: new Map([
        ['pages/request-globals/plain', { type: 'page', path: 'pages/request-globals/plain' }],
      ]),
    } as any)

    const result = await transform(
      'export const value = createClient({ baseURL: "/api" })',
      '/project/src/pages/request-globals/plain.ts',
    )

    expect(result).toBeNull()
    expect(profile).toEqual({})
  })

  it('rewrites resolved entry files outside src root', async () => {
    const externalEntry = '/project/node_modules/pkg/index.js'
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
        }),
      },
      resolvedEntryMap: new Map([[externalEntry, { id: externalEntry }]]),
    } as any)

    const result = await transform('export const a = wx.showToast({ title: "ok" })', externalEntry)
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain('__weappViteInjectedApi__.showToast')
  })

  it('skips style requests under src root', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          packageJson: {
            dependencies: {
              axios: '^1.0.0',
            },
          },
        }),
      },
      entriesMap: new Map([
        ['pages/request-globals/fetch', { type: 'page', path: 'pages/request-globals/fetch' }],
      ]),
    } as any)

    const result = await transform('.page {}', '/project/src/pages/request-globals/fetch.vue?weapp-vite-vue&type=style&index=0')
    expect(result).toBeNull()
  })

  it('respects local bindings and avoids unsafe replacements', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
        }),
      },
    } as any)

    const result = await transform('const wx = createMock(); export const a = wx.showToast({ title: "ok" })', '/project/src/a.ts')
    expect(result).toBeNull()
  })

  it('keeps babel as default ast engine', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
        }),
      },
    } as any)

    const parseSpy = {
      parse: vi.fn((code: string) => parseSync('/project/src/a.ts', code).program),
    }

    const result = await transform.call(parseSpy, 'export const value = foo.bar({ title: "ok" })', '/project/src/a.ts')
    expect(result).toBeNull()
    expect(parseSpy.parse).not.toHaveBeenCalled()
  })

  it('fast rejects without rolldown parse when ast engine is oxc and source has no platform api access', async () => {
    const transform = createTransformHook({
      ctx: {
        configService: createConfigServiceMock({
          weappViteConfig: {
            ast: {
              engine: 'oxc',
            },
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
        }),
      },
    } as any)

    const parseSpy = {
      parse: vi.fn((code: string) => parseSync('/project/src/a.ts', code).program),
    }

    const result = await transform.call(parseSpy, 'export const value = foo.bar({ title: "ok" })', '/project/src/a.ts')
    expect(result).toBeNull()
    expect(parseSpy.parse).not.toHaveBeenCalled()
  })
})
