import { realpathSync } from 'node:fs'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'
import {
  REQUEST_GLOBAL_ACTUALS_KEY,
  REQUEST_GLOBAL_EXPOSE_HELPER,
  REQUEST_GLOBAL_INSTALLER_HOST_REF,
  REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER,
} from '@weapp-core/constants'
import MagicString from 'magic-string'
import { parseSync } from 'oxc-parser'
import path from 'pathe'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import logger from '../../../logger'
import { createLogicalEntryId } from '../../../moduleGraph/protocol'
import { FULL_REQUEST_GLOBAL_TARGETS } from '../../../runtime/config/internal/injectRequestGlobals'
import {
  getWebRuntimeGlobalVirtualId,
  WEB_RUNTIME_INJECT_VIRTUAL_ID,
} from '../../../runtime/config/internal/injectRequestGlobals/nativeInject'
import { createLoadHook, createOptionsHook } from './load'
import { createTransformHook } from './transform'

const resolveWeappLibEntriesMock = vi.hoisted(() => vi.fn())
const findJsEntryMock = vi.hoisted(() => vi.fn())
const findVueEntryMock = vi.hoisted(() => vi.fn())
const pathExistsCachedMock = vi.hoisted(() => vi.fn(async () => true))
const resolveRequestGlobalsTargetsForCodeMock = vi.hoisted(() => vi.fn())
const resolvePassiveRequestGlobalsTargetsMock = vi.hoisted(() => vi.fn())
const FULL_REQUEST_GLOBAL_TARGETS_SERIALIZED = FULL_REQUEST_GLOBAL_TARGETS.map(target => JSON.stringify(target)).join(',')

vi.mock('../../utils/cache', async () => {
  const actual = await vi.importActual<typeof import('../../utils/cache')>('../../utils/cache')
  return {
    ...actual,
    pathExists: pathExistsCachedMock,
  }
})

vi.mock('../../../runtime/lib', () => ({
  resolveWeappLibEntries: resolveWeappLibEntriesMock,
}))

vi.mock('../../../utils', async () => {
  const actual = await vi.importActual<typeof import('../../../utils')>('../../../utils')
  return {
    ...actual,
    findJsEntry: findJsEntryMock,
    findVueEntry: findVueEntryMock,
  }
})

vi.mock('../../../utils/entryResolve', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../utils/entryResolve')>()
  return {
    ...actual,
    resolveEntryPath: vi.fn(async (id: string) => path.extname(id)
      ? undefined
      : await findVueEntryMock(id) ?? (await findJsEntryMock(id)).path),
  }
})

vi.mock('./load/requestGlobals', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./load/requestGlobals')>()
  return {
    ...actual,
    resolveRequestGlobalsTargetsForCode: (...args: Parameters<typeof actual.resolveRequestGlobalsTargetsForCode>) => {
      resolveRequestGlobalsTargetsForCodeMock(...args)
      return actual.resolveRequestGlobalsTargetsForCode(...args)
    },
    resolvePassiveRequestGlobalsTargets: (...args: Parameters<typeof actual.resolvePassiveRequestGlobalsTargets>) => {
      resolvePassiveRequestGlobalsTargetsMock(...args)
      return actual.resolvePassiveRequestGlobalsTargets(...args)
    },
  }
})

describe('core lifecycle load hook injectWeapi', () => {
  beforeEach(() => {
    findJsEntryMock.mockReset()
    findJsEntryMock.mockResolvedValue({ path: undefined, predictions: [] })
    findVueEntryMock.mockReset()
    findVueEntryMock.mockResolvedValue(undefined)
    pathExistsCachedMock.mockReset()
    pathExistsCachedMock.mockResolvedValue(true)
    resolveRequestGlobalsTargetsForCodeMock.mockClear()
    resolvePassiveRequestGlobalsTargetsMock.mockClear()
  })

  it('injects abort globals for tanstack query projects during app load', async () => {
    const loadEntry = vi.fn(async () => ({
      code: 'const controller = new AbortController(); App({ controller })',
    }))

    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {
              '@tanstack/vue-query': '^5.0.0',
            },
          },
          weappViteConfig: {},
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'app',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const result = await load.call({}, '/project/src/app.ts')
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain('installWebRuntimeGlobals')
    expect(code).toContain('"AbortController","AbortSignal"')
    expect(code).not.toContain('"XMLHttpRequest"')
    expect(code).not.toContain('"fetch"')
    expect(code).not.toContain('"WebSocket"')
  })

  it('composes request globals injection with an existing entry sourcemap', async () => {
    const sourceId = '/project/src/pages/fetch/index.ts'
    const source = [
      'const response = fetch("/api")',
      'Page({ response })',
    ].join('\n')
    const loadEntry = vi.fn(async () => ({
      code: source,
      map: new MagicString(source).generateMap({
        hires: true,
        includeContent: true,
        source: sourceId,
      }),
    }))
    const load = createLoadHook({
      ctx: {
        configService: {
          inlineConfig: {
            build: {
              sourcemap: true,
            },
          },
          platform: 'weapp',
          packageJson: {
            dependencies: {
              axios: '^1.0.0',
            },
          },
          weappViteConfig: {},
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'pages/fetch/index',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set([sourceId]),
      entriesMap: new Map([
        ['pages/fetch/index', { type: 'page' }],
      ]),
    } as any)

    const result = await load.call({}, sourceId) as { code: string, map: any }
    const markerIndex = result.code.indexOf('Page({ response })')
    const markerPrefix = result.code.slice(0, markerIndex).split('\n')
    const originalPosition = originalPositionFor(new TraceMap(result.map), {
      column: markerPrefix[markerPrefix.length - 1]?.length ?? 0,
      line: markerPrefix.length,
    })

    expect(result.code).toContain('__weappViteInstallRequestGlobals')
    expect(originalPosition.source).toBe(sourceId)
    expect(originalPosition.line).toBe(2)
  })

  it('injects request globals into existing app vue script without creating a duplicate script block', async () => {
    const sourceId = '/project/src/app.vue'
    const loadEntry = vi.fn(async () => ({
      code: [
        '<script setup lang="ts">',
        'defineAppJson({ pages: [] })',
        '</script>',
        '<script lang="ts">',
        'console.log(fetch)',
        'export default {}',
        '</script>',
      ].join('\n'),
    }))

    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {
              axios: '^1.0.0',
            },
          },
          weappViteConfig: {},
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'app',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const result = await load.call({}, sourceId)
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code.match(/<script\b/g)?.length).toBe(2)
    expect(code).toContain('<script lang="ts">import { installWebRuntimeGlobals')
    expect(code).toContain('export default {}')
  })

  it('returns an empty module for deleted declared entries during dev hmr', async () => {
    const sourceId = '/project/src/pages/logs/hmr-added.vue'
    const loadEntry = vi.fn(async () => {
      throw new Error('should not load deleted entry')
    })
    pathExistsCachedMock.mockResolvedValueOnce(false)

    const load = createLoadHook({
      ctx: {
        configService: {
          isDev: true,
          platform: 'weapp',
          packageJson: { dependencies: {} },
          weappViteConfig: {},
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'pages/logs/hmr-added',
        },
        runtimeState: {
          build: {
            hmr: {
              profile: {
                event: 'delete',
              },
            },
          },
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
      entriesMap: new Map([
        ['pages/logs/hmr-added', { type: 'page', path: sourceId }],
      ]),
    } as any)

    await expect(load.call({}, sourceId)).resolves.toEqual({
      code: '<template />',
      map: { mappings: '' },
    })
    expect(pathExistsCachedMock).toHaveBeenCalledWith(sourceId, { ttlMs: 250 })
    expect(loadEntry).not.toHaveBeenCalled()
  })

  it('skips path existence checks for existing declared entries during dev hmr updates', async () => {
    const sourceId = '/project/src/pages/logs/index.ts'
    const loadEntry = vi.fn(async () => ({
      code: 'Page({})',
    }))
    pathExistsCachedMock.mockResolvedValueOnce(false)

    const load = createLoadHook({
      ctx: {
        configService: {
          isDev: true,
          platform: 'weapp',
          packageJson: { dependencies: {} },
          weappViteConfig: {},
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'pages/logs/index',
        },
        runtimeState: {
          build: {
            hmr: {
              profile: {
                event: 'update',
              },
            },
          },
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
      entriesMap: new Map([
        ['pages/logs/index', { type: 'page', path: sourceId }],
      ]),
    } as any)

    await expect(load.call({}, sourceId)).resolves.toEqual({ code: 'Page({})' })

    expect(pathExistsCachedMock).not.toHaveBeenCalled()
    expect(loadEntry).toHaveBeenCalledWith(sourceId, 'page')
  })

  it('injects passive local bindings for manual installRequestGlobals usage without auto mode', async () => {
    const sourceId = '/project/src/app.ts'
    const loadEntry = vi.fn(async () => ({
      code: [
        'import { installRequestGlobals } from "@wevu/web-apis"',
        'installRequestGlobals()',
        'console.log(fetch, URL)',
      ].join('\n'),
    }))

    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {},
          },
          weappViteConfig: {},
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'app',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const result = await load.call({}, sourceId)
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain(REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER)
    expect(code).toContain(`function ${REQUEST_GLOBAL_EXPOSE_HELPER}(name,value)`)
    expect(code).toContain(`var fetch = ${REQUEST_GLOBAL_EXPOSE_HELPER}("fetch",typeof ${REQUEST_GLOBAL_ACTUALS_KEY}["fetch"]==="function"`)
    expect(code).toContain('installRequestGlobals()')
    expect(code).not.toContain('__weappViteInstallRequestGlobals')
  })

  it('injects request globals into lib entry components when enabled explicitly', async () => {
    const sourceId = '/project/src/components/lib-card.ts'
    const loadEntry = vi.fn(async () => ({ code: 'Component({})' }))
    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {},
          },
          weappViteConfig: {
            injectWebRuntimeGlobals: {
              enabled: true,
              targets: ['AbortController', 'AbortSignal'],
            },
          },
          weappLibConfig: {
            enabled: true,
          },
          relativeAbsoluteSrcRoot: () => 'components/lib-card',
        },
        runtimeState: {
          lib: {
            entries: new Map([[sourceId, { input: sourceId }]]),
          },
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const result = await load.call({}, sourceId)
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain('installWebRuntimeGlobals')
    expect(code).toContain('Component({})')
  })

  it('injects request globals into page entries when auto mode is matched', async () => {
    const sourceId = '/project/src/pages/request/index.ts'
    const loadEntry = vi.fn(async () => ({ code: 'const response = fetch("/api"); Page({ response })' }))
    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {
              axios: '^1.0.0',
            },
          },
          weappViteConfig: {},
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'pages/request/index',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>([sourceId]),
    } as any)

    const result = await load.call({}, sourceId)
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain('installWebRuntimeGlobals')
    expect(code).toContain('"fetch","Headers","Request","Response","TextEncoder","TextDecoder","AbortController","AbortSignal","XMLHttpRequest"')
    expect(code).not.toContain('"WebSocket"')
    expect(code).toContain('Page({ response })')
  })

  it('injects websocket globals for socket.io-client projects during app load', async () => {
    const loadEntry = vi.fn(async () => ({
      code: 'const socket = new WebSocket("wss://request-globals.invalid/socket"); App({ socket })',
    }))

    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {
              'socket.io-client': '^4.8.3',
            },
          },
          weappViteConfig: {},
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'app',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const result = await load.call({}, '/project/src/app.ts')
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain('installWebRuntimeGlobals')
    expect(code).toContain('"WebSocket"')
    expect(code).toContain(`var WebSocket = ${REQUEST_GLOBAL_INSTALLER_HOST_REF}.WebSocket`)
    expect(code).toContain(`var URL = ${REQUEST_GLOBAL_INSTALLER_HOST_REF}.URL`)
    expect(code).not.toContain(`var fetch = ${REQUEST_GLOBAL_INSTALLER_HOST_REF}.fetch`)
  })

  it('injects request globals for socket.io-client imports even without direct WebSocket references', async () => {
    const loadEntry = vi.fn(async () => ({
      code: 'import { io } from "socket.io-client"; const socket = io("wss://request-globals.invalid/socket"); App({ socket })',
    }))

    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {
              'socket.io-client': '^4.8.3',
            },
          },
          weappViteConfig: {},
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'app',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const result = await load.call({}, '/project/src/app.ts')
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(code).toContain('installWebRuntimeGlobals')
    expect(code).toContain(FULL_REQUEST_GLOBAL_TARGETS_SERIALIZED)
    expect(code).toContain(`var WebSocket = ${REQUEST_GLOBAL_INSTALLER_HOST_REF}.WebSocket`)
    expect(code).toContain(`var URL = ${REQUEST_GLOBAL_INSTALLER_HOST_REF}.URL`)
  })

  it('injects request globals into declared page entries even when loadedEntrySet is empty', async () => {
    const sourceId = '/project/src/pages/request-globals/fetch.vue'
    const loadEntry = vi.fn(async () => ({ code: 'const response = fetch("/api"); Page({ response })' }))
    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          packageJson: {
            dependencies: {
              axios: '^1.0.0',
            },
          },
          weappViteConfig: {},
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'pages/request-globals/fetch',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
      entriesMap: new Map([
        ['pages/request-globals/fetch', { type: 'page', path: sourceId }],
      ]),
    } as any)

    const result = await load.call({}, sourceId)
    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''

    expect(loadEntry).toHaveBeenCalledWith(sourceId, 'page')
    expect(code).toContain('installWebRuntimeGlobals')
    expect(code).toContain('Page({ response })')
  })

  it('injects wpi and replaces all supported runtime globals when replaceWx is enabled', async () => {
    const loadEntry = vi.fn(async () => ({
      code: 'App({})',
    }))

    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'alipay',
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'app',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const result = await load.call(
      {
        resolve: vi.fn(async (id: string) => {
          if (id === '@wevu/api') {
            return { id }
          }
          return null
        }),
      },
      '/project/src/app.ts',
    )

    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''
    expect(code).toContain('const __weappRootGlobals = ([(typeof globalThis !== \'undefined\' && globalThis),(typeof self !== \'undefined\' && self),(typeof window !== \'undefined\' && window),(typeof global !== \'undefined\' && global)]')
    expect(code).toContain('const __weappNativeApi = (__weappResolveRootGlobal("my") ?? __weappResolveRootGlobal("wx")')
    expect(code).toContain('const __weappGlobals = __weappRootGlobals.length ? __weappRootGlobals : [__weappNativeApi].filter(Boolean)')
    expect(code).toContain('__weappGlobal.wx = __weappInstance')
    expect(code).toContain('__weappGlobal.my = __weappInstance')
    expect(code).toContain('__weappGlobal.tt = __weappInstance')
    expect(code).toContain('__weappGlobal.swan = __weappInstance')
    expect(code).toContain('__weappGlobal.jd = __weappInstance')
    expect(code).toContain('__weappGlobal.xhs = __weappInstance')
    expect(code).toContain('__weappGlobal[__weappPlatformKey] = __weappInstance')
    expect(code).toContain('const __weappRawApi = (__weappPlatformKey ? __weappResolveGlobal(__weappPlatformKey) : undefined) ?? (__weappResolveGlobal("my") ?? __weappResolveGlobal("wx")')
    expect(code).not.toContain('Function(')
  })

  it('does not replace wx/my globals when replaceWx is omitted', async () => {
    const loadEntry = vi.fn(async () => ({
      code: 'App({})',
    }))

    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'alipay',
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
            },
          },
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'app',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const result = await load.call(
      {
        resolve: vi.fn(async (id: string) => {
          if (id === '@wevu/api') {
            return { id }
          }
          return null
        }),
      },
      '/project/src/app.ts',
    )

    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''
    expect(code).toContain('__weappGlobal["wpi"] = __weappWpi')
    expect(code).not.toContain('__weappGlobal.wx = __weappInstance')
    expect(code).not.toContain('__weappGlobal.my = __weappInstance')
  })

  it('rewrites component wx/my access to injected global api when replaceWx is enabled', async () => {
    const loadEntry = vi.fn(async () => ({
      code: 'Component({ methods: { run() { return wx.setClipboardData({ data: "x" }) && my.showToast({ title: "ok" }) } } })',
    }))

    const sourceId = '/project/src/components/a.ts'
    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'alipay',
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'components/a',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>([sourceId]),
    } as any)

    const result = await load.call(
      {
        resolve: vi.fn(async (id: string) => {
          if (id === '@wevu/api') {
            return { id }
          }
          return null
        }),
      },
      sourceId,
    )

    const code = result && typeof result === 'object' && 'code' in result ? result.code : ''
    expect(code).toContain('setClipboardData')
    expect(code).toContain('showToast')
    expect(code).toContain('typeof globalThis')
    expect(code).not.toContain('wx.setClipboardData')
    expect(code).not.toContain('my.showToast')
  })

  it('loads css wxss requests from the real wxss path without duplicating the module edge', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-'))
    const realWxss = path.join(tempDir, 'index.wxss')
    await writeFile(realWxss, '.page{color:red;}', 'utf8')

    const load = createLoadHook({
      ctx: {
        configService: {
          isDev: true,
          weappViteConfig: {},
          relativeAbsoluteSrcRoot: () => 'pages/index/index',
        },
      },
      subPackageMeta: undefined,
      loadEntry: vi.fn(),
      loadedEntrySet: new Set<string>(),
    } as any)

    const addWatchFile = vi.fn()
    const result = await load.call(
      {
        addWatchFile,
      },
      `${path.join(tempDir, 'index.css')}?wxss`,
    )

    expect(addWatchFile).not.toHaveBeenCalled()
    expect(result).toEqual({ code: '.page{color:red;}' })
  })

  it('returns null for css wxss request when real file reading fails', async () => {
    const load = createLoadHook({
      ctx: {
        configService: {
          isDev: true,
          weappViteConfig: {},
          relativeAbsoluteSrcRoot: () => 'pages/index/index',
        },
      },
      subPackageMeta: undefined,
      loadEntry: vi.fn(),
      loadedEntrySet: new Set<string>(),
    } as any)

    const result = await load.call(
      {
        addWatchFile: vi.fn(),
      },
      '/tmp/missing-load-style.css?wxss',
    )

    expect(result).toBeNull()
  })

  it('returns component load result immediately when file is registered as lib entry', async () => {
    const sourceId = '/project/src/components/lib-card.ts'
    const loadEntry = vi.fn(async () => ({ code: 'Component({})' }))
    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
          weappLibConfig: {
            enabled: true,
          },
          relativeAbsoluteSrcRoot: () => 'components/lib-card',
        },
        runtimeState: {
          lib: {
            entries: new Map([[sourceId, { input: sourceId }]]),
          },
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const result = await load.call({}, sourceId)
    expect(loadEntry).toHaveBeenCalledWith(sourceId, 'component')
    expect(result).toEqual({ code: 'Component({})' })
  })

  it('returns app load result when injectWeapi is disabled or weapi is unavailable', async () => {
    const sourceId = '/project/src/app.ts'

    const disabledLoadEntry = vi.fn(async () => ({ code: 'App({})' }))
    const disabledLoad = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          weappViteConfig: {
            injectWeapi: {
              enabled: false,
            },
          },
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'app',
        },
      },
      subPackageMeta: undefined,
      loadEntry: disabledLoadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const disabledResult = await disabledLoad.call({}, sourceId)
    expect(disabledResult).toEqual({ code: 'App({})' })

    const unavailableLoadEntry = vi.fn(async () => ({ code: 'App({})' }))
    const unavailableLoad = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
            },
          },
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'app',
        },
      },
      subPackageMeta: undefined,
      loadEntry: unavailableLoadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const unavailableResult = await unavailableLoad.call(
      {
        resolve: vi.fn(async () => null),
      },
      sourceId,
    )
    expect(unavailableResult).toEqual({ code: 'App({})' })
  })

  it.each([
    ['/project/src/app.ts', '/project/src/app.ts'],
    ['C:/WORKSP~1/project/src/app.ts', 'C:/workspace/project/src/app.ts'],
  ])('tracks the dev app entry %s under its canonical shared chunk hmr identity', async (sourceId, canonicalId) => {
    const resolvedEntryMap = new Map<string, any>()
    const loadEntry = vi.fn(async () => ({ code: 'App({})' }))
    const load = createLoadHook({
      ctx: {
        configService: {
          isDev: true,
          platform: 'weapp',
          packageJson: { dependencies: {} },
          weappViteConfig: {},
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'app',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
      resolvedEntryMap,
    } as any)

    const originalRealpath = realpathSync.native
    const realpathSpy = vi.spyOn(realpathSync, 'native').mockImplementation(((id: string) => {
      return id === sourceId ? canonicalId : originalRealpath(id)
    }) as typeof realpathSync.native)
    try {
      await load.call({}, sourceId)

      expect([...resolvedEntryMap.keys()]).toEqual([canonicalId])
      expect(resolvedEntryMap.get(canonicalId)).toEqual({ id: sourceId })
      expect(loadEntry).toHaveBeenCalledWith(sourceId, 'app')
    }
    finally {
      realpathSpy.mockRestore()
    }
  })

  it('returns app result when loadEntry output is non-object', async () => {
    const sourceId = '/project/src/app.ts'
    const loadEntry = vi.fn(async () => 'AppRawCode')
    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
            },
          },
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'app',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const result = await load.call(
      {
        resolve: vi.fn(async () => ({ id: '@wevu/api' })),
      },
      sourceId,
    )

    expect(result).toBe('AppRawCode')
  })

  it('treats plugin main entry as root app entry in pluginOnly mode', async () => {
    const sourceId = '/project/plugin/index.ts'
    const loadEntry = vi.fn(async () => ({ code: 'App({})' }))
    const load = createLoadHook({
      ctx: {
        scanService: {
          pluginJson: {
            main: 'index.js',
          },
        },
        configService: {
          pluginOnly: true,
          platform: 'weapp',
          weappViteConfig: {},
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'index',
        },
      },
      subPackageMeta: undefined,
      loadEntry,
      loadedEntrySet: new Set<string>(),
    } as any)

    const result = await load.call({}, sourceId)

    expect(loadEntry).toHaveBeenCalledWith(sourceId, 'app')
    expect(result).toEqual({ code: 'App({})' })
  })

  it('returns component result when replaceWx is disabled or weapi resolve fails', async () => {
    const sourceId = '/project/src/components/panel.ts'
    const rawResult = {
      code: 'Component({ methods: { run() { return wx.getSystemInfoSync() } } })',
    }

    const noReplaceLoad = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
              replaceWx: false,
            },
          },
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'components/panel',
        },
      },
      subPackageMeta: undefined,
      loadEntry: vi.fn(async () => rawResult),
      loadedEntrySet: new Set<string>([sourceId]),
    } as any)

    const noReplaceResult = await noReplaceLoad.call({}, sourceId)
    expect(noReplaceResult).toEqual(rawResult)

    const unavailableLoad = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'components/panel',
        },
      },
      subPackageMeta: undefined,
      loadEntry: vi.fn(async () => rawResult),
      loadedEntrySet: new Set<string>([sourceId]),
    } as any)

    const unavailableResult = await unavailableLoad.call(
      {
        resolve: vi.fn(async () => null),
      },
      sourceId,
    )

    expect(unavailableResult).toEqual(rawResult)
  })

  it('keeps babel as default ast engine for component load result', async () => {
    const sourceId = '/project/src/components/panel.ts'
    const rawResult = {
      code: 'Component({ methods: { run() { return foo.bar() } } })',
    }

    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          weappViteConfig: {
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'components/panel',
        },
      },
      subPackageMeta: undefined,
      loadEntry: vi.fn(async () => rawResult),
      loadedEntrySet: new Set<string>([sourceId]),
    } as any)

    const pluginContext = {
      resolve: vi.fn(async () => ({ id: '@wevu/api' })),
      parse: vi.fn((code: string) => parseSync(sourceId, code).program),
    }

    const result = await load.call(pluginContext, sourceId)

    expect(result).toEqual(rawResult)
    expect(pluginContext.parse).not.toHaveBeenCalled()
  })

  it('fast rejects without rolldown parse when ast engine is oxc and source has no platform api access', async () => {
    const sourceId = '/project/src/components/panel.ts'
    const rawResult = {
      code: 'Component({ methods: { run() { return foo.bar() } } })',
    }

    const load = createLoadHook({
      ctx: {
        configService: {
          platform: 'weapp',
          weappViteConfig: {
            ast: {
              engine: 'oxc',
            },
            injectWeapi: {
              enabled: true,
              replaceWx: true,
            },
          },
          weappLibConfig: undefined,
          relativeAbsoluteSrcRoot: () => 'components/panel',
        },
      },
      subPackageMeta: undefined,
      loadEntry: vi.fn(async () => rawResult),
      loadedEntrySet: new Set<string>([sourceId]),
    } as any)

    const pluginContext = {
      resolve: vi.fn(async () => ({ id: '@wevu/api' })),
      parse: vi.fn((code: string) => parseSync(sourceId, code).program),
    }

    const result = await load.call(pluginContext, sourceId)

    expect(result).toEqual(rawResult)
    expect(pluginContext.parse).not.toHaveBeenCalled()
  })
})

describe('core lifecycle options hook', () => {
  beforeEach(() => {
    findJsEntryMock.mockReset()
    findJsEntryMock.mockResolvedValue({ path: undefined, predictions: [] })
    findVueEntryMock.mockReset()
    findVueEntryMock.mockResolvedValue(undefined)
  })

  it('builds input map from subPackageMeta entries', async () => {
    findJsEntryMock.mockImplementation(async (id: string) => ({
      path: `${id}.ts`,
      predictions: [`${id}.ts`],
    }))
    const state = {
      ctx: {
        configService: {
          absoluteSrcRoot: '/project/src',
        },
        scanService: {},
        buildService: {},
      },
      subPackageMeta: {
        entries: ['pages/a/index', 'pages/b/index'],
      },
    } as any
    const optionsHook = createOptionsHook(state)

    const options: Record<string, any> = {}
    await optionsHook(options)

    expect(options.input).toEqual({
      'pages/a/index': createLogicalEntryId('/project/src/pages/a/index.ts', 'page'),
      'pages/b/index': createLogicalEntryId('/project/src/pages/b/index.ts', 'page'),
    })
    expect(Array.from(state.hmrRootInputIds)).toEqual([
      '/project/src/pages/a/index.ts',
      '/project/src/pages/b/index.ts',
    ])
  })

  it('merges native WebRuntime inject defaults without replacing user mappings', async () => {
    findJsEntryMock.mockResolvedValue({ path: '/project/src/pages/home/index.ts', predictions: [] })
    const state = {
      ctx: {
        configService: {
          absoluteSrcRoot: '/project/src',
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
          weappViteConfig: {
            appPrelude: { mode: 'usage' },
            injectWebRuntimeGlobals: {
              enabled: true,
              targets: ['fetch'],
              networkDefaults: { request: { timeout: 1234 } },
            },
          },
        },
        scanService: {},
        buildService: {},
      },
      subPackageMeta: { entries: ['pages/home/index'] },
    } as any
    const options = {
      transform: {
        minify: false,
        inject: {
          fetch: ['virtual:user-fetch', 'default'],
          userGlobal: 'virtual:user-global',
        },
      },
    } as Record<string, any>

    await createOptionsHook(state).call({ resolve: async (id: string) => ({ id }) }, options)

    expect(state.nativeWebRuntimeInjectEnabled).toBe(true)
    expect(options.transform.minify).toBe(false)
    expect(options.transform.inject).toMatchObject({
      fetch: ['virtual:user-fetch', 'default'],
      userGlobal: 'virtual:user-global',
      URL: [WEB_RUNTIME_INJECT_VIRTUAL_ID, 'URL'],
      FormData: [WEB_RUNTIME_INJECT_VIRTUAL_ID, 'FormData'],
    })
  })

  it('loads the initial app entry without injecting a usage-mode custom prelude', async () => {
    const appSource = '/project/src/app.ts'
    const appEntry = {
      path: appSource,
      preludePath: '/project/src/app.prelude.ts',
      json: { pages: [] },
      type: 'app',
    }
    findJsEntryMock.mockResolvedValue({ path: appSource, predictions: [] })
    const scanService = {
      appEntry: undefined as typeof appEntry | undefined,
      loadAppEntry: vi.fn(async () => {
        scanService.appEntry = appEntry
        return appEntry
      }),
      loadSubPackages: vi.fn(async () => {}),
    }
    const state = {
      ctx: {
        configService: {
          absoluteSrcRoot: '/project/src',
          options: {},
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
          isDev: false,
          weappViteConfig: {
            injectWeapi: { enabled: false },
            appPrelude: { mode: 'usage' },
            injectWebRuntimeGlobals: { enabled: true, targets: ['fetch'], prelude: false },
          },
        },
        scanService,
        runtimeState: {
          build: { hmr: { fullEntryScan: true } },
          lib: { entries: new Map() },
        },
        buildService: {},
      },
      buildTarget: 'app',
      subPackageMeta: undefined,
      entriesMap: new Map(),
      loadedEntrySet: new Set(),
      resolvedEntryMap: new Map(),
      loadEntry: vi.fn(async () => ({ code: 'App({})' })),
    } as any
    const options: Record<string, any> = {}
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {})

    try {
      await createOptionsHook(state).call({ resolve: async (id: string) => ({ id }) }, options)

      expect(state.ctx.scanService.loadAppEntry).toHaveBeenCalledTimes(1)
      expect(warnSpy).toHaveBeenCalledTimes(1)
      expect(warnSpy).toHaveBeenCalledWith(`[weapp-vite] appPrelude.mode: 'usage' 下自定义 app prelude 无效，可安全移除 /project/src/app.prelude.ts。`)
      const loaded = await createLoadHook(state).call({}, appSource) as { code: string }
      // usage 模式已移除自定义 Prelude 注入，入口不再引用之前的 startup 虚拟模块。
      expect(loaded.code).not.toContain('weapp-vite:web-runtime:app-prelude')
      expect(loaded.code).not.toContain('runAppPrelude')
    }
    finally {
      warnSpy.mockRestore()
    }
  })

  it.each([
    ['usage mode disabled', { mode: 'usage', enabled: false }, true],
    ['require mode', { mode: 'require' }, true],
    ['appPrelude disabled', false, true],
    ['usage mode without a custom prelude', { mode: 'usage' }, false],
  ] as const)('does not warn about an ignored usage-mode app prelude for %s', async (_label, appPrelude, hasPrelude) => {
    const appSource = '/project/src/app.ts'
    const appEntry = {
      path: appSource,
      ...(hasPrelude ? { preludePath: '/project/src/app.prelude.ts' } : {}),
      json: { pages: [] },
      type: 'app',
    }
    findJsEntryMock.mockResolvedValue({ path: appSource, predictions: [] })
    const scanService = {
      appEntry: undefined as typeof appEntry | undefined,
      loadAppEntry: vi.fn(async () => {
        scanService.appEntry = appEntry
        return appEntry
      }),
      loadSubPackages: vi.fn(async () => {}),
    }
    const state = {
      ctx: {
        configService: {
          absoluteSrcRoot: '/project/src',
          options: {},
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
          isDev: false,
          weappViteConfig: {
            injectWeapi: { enabled: false },
            appPrelude,
            injectWebRuntimeGlobals: { enabled: false },
          },
        },
        scanService,
        runtimeState: {
          build: { hmr: { fullEntryScan: true } },
          lib: { entries: new Map() },
        },
        buildService: {},
      },
      buildTarget: 'app',
      subPackageMeta: undefined,
      entriesMap: new Map(),
      loadedEntrySet: new Set(),
      resolvedEntryMap: new Map(),
      loadEntry: vi.fn(async () => ({ code: 'App({})' })),
    } as any
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {})

    try {
      await createOptionsHook(state).call({ resolve: async (id: string) => ({ id }) }, {})
      expect(warnSpy).not.toHaveBeenCalled()
    }
    finally {
      warnSpy.mockRestore()
    }
  })

  it('does not load the main app entry for an independent subpackage build', async () => {
    const relativeEntry = 'subpackages/independent/pages/entry/index'
    const pageSource = `/project/src/${relativeEntry}.ts`
    const appEntry = {
      path: '/project/src/app.ts',
      preludePath: '/project/src/app.prelude.ts',
      json: { pages: [] },
      type: 'app',
    }
    findJsEntryMock.mockImplementation(async (id: string) => ({
      path: id === '/project/src/app' ? appEntry.path : pageSource,
      predictions: [],
    }))
    const scanService = {
      appEntry: undefined as typeof appEntry | undefined,
      loadAppEntry: vi.fn(async () => {
        scanService.appEntry = appEntry
        return appEntry
      }),
    }
    const state = {
      ctx: {
        configService: {
          absoluteSrcRoot: '/project/src',
          options: {},
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
          weappViteConfig: {
            injectWeapi: { enabled: false },
            appPrelude: { mode: 'usage' },
            injectWebRuntimeGlobals: { enabled: true, targets: ['fetch'], prelude: false },
          },
        },
        scanService,
        buildService: {},
      },
      subPackageMeta: { entries: [relativeEntry] },
      entriesMap: new Map([[relativeEntry, { path: pageSource, type: 'page' }]]),
      loadedEntrySet: new Set([pageSource]),
      resolvedEntryMap: new Map(),
      loadEntry: vi.fn(async () => ({ code: 'Page({})' })),
    } as any

    await createOptionsHook(state).call({ resolve: async (id: string) => ({ id }) }, {})
    const loaded = await createLoadHook(state).call({}, pageSource) as { code: string }

    expect(scanService.loadAppEntry).toHaveBeenCalledTimes(0)
    expect(loaded.code).not.toContain('weapp-vite:web-runtime:app-prelude')
  })

  it.each(['inline', 'entry', 'require'] as const)('keeps legacy injection behavior for appPrelude mode %s', async (mode) => {
    const sourceId = '/project/src/pages/home/index.ts'
    const source = 'export const read = () => fetch("/api")'
    findJsEntryMock.mockResolvedValue({ path: sourceId, predictions: [] })
    const userInject = {
      fetch: ['virtual:user-fetch', 'default'],
      userGlobal: 'virtual:user-global',
    }
    const state = {
      ctx: {
        configService: {
          absoluteSrcRoot: '/project/src',
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
          packageJson: { dependencies: {} },
          weappViteConfig: {
            injectWeapi: { enabled: false },
            appPrelude: { mode },
            injectWebRuntimeGlobals: { enabled: true, targets: ['fetch'], prelude: false },
          },
        },
        scanService: {},
        buildService: {},
      },
      subPackageMeta: { entries: ['pages/home/index'] },
      entriesMap: new Map(),
      loadedEntrySet: new Set([sourceId]),
      resolvedEntryMap: new Map(),
      loadEntry: vi.fn(async () => ({ code: source })),
    } as any
    const options = {
      transform: {
        inject: userInject,
      },
    }

    await createOptionsHook(state).call({ resolve: async (id: string) => ({ id }) }, options)
    const loaded = await createLoadHook(state).call({}, sourceId) as { code: string }

    expect(state.nativeWebRuntimeInjectEnabled).toBe(false)
    expect(state.nativeWebRuntimeInjectPlan).toBeNull()
    expect(options.transform.inject).toBe(userInject)
    expect(resolveRequestGlobalsTargetsForCodeMock).toHaveBeenCalled()
    expect(loaded.code).toContain('installWebRuntimeGlobals')
    expect(loaded.code).not.toContain(WEB_RUNTIME_INJECT_VIRTUAL_ID)
  })

  it('activates native bindings and globalTargets bridges in hooks created before options', async () => {
    const sourceId = '/project/src/pages/home/index.ts'
    const source = 'export const read = () => fetch()'
    findJsEntryMock.mockResolvedValue({ path: sourceId, predictions: [] })
    const state = {
      ctx: {
        configService: {
          absoluteSrcRoot: '/project/src',
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
          weappViteConfig: {
            injectWeapi: { enabled: false },
            appPrelude: { mode: 'usage', webRuntime: { targets: ['fetch'], globalTargets: ['fetch'] } },
          },
        },
        scanService: {},
        buildService: {},
      },
      subPackageMeta: { entries: ['pages/home/index'] },
      entriesMap: new Map(),
      loadedEntrySet: new Set([sourceId]),
      resolvedEntryMap: new Map(),
      loadEntry: vi.fn(async () => ({ code: source })),
    } as any
    const load = createLoadHook(state)
    const transform = createTransformHook(state)
    const options: Record<string, any> = {}

    expect(state.nativeWebRuntimeInjectEnabled).toBeUndefined()
    await createOptionsHook(state).call({ resolve: async (id: string) => ({ id }) }, options)

    const loaded = await load.call({}, sourceId) as { code: string }
    // globalTargets 声明的目标由根入口静态依赖桥接，隐藏全局访问在启动前完成安装。
    expect(loaded.code).toContain(`import ${JSON.stringify(getWebRuntimeGlobalVirtualId('fetch'))};`)
    expect(loaded.code.endsWith(source)).toBe(true)
    expect(loaded.code).not.toContain('installWebRuntimeGlobals')
    await expect(transform.call({}, source, sourceId)).resolves.toBeNull()
    expect(options.transform.inject.fetch).toEqual([WEB_RUNTIME_INJECT_VIRTUAL_ID, 'fetch'])
    expect(options.transform.inject['globalThis.fetch']).toEqual([WEB_RUNTIME_INJECT_VIRTUAL_ID, 'fetch'])
  })

  it('keeps native inject active without startup or legacy rewriting when prelude is disabled', async () => {
    const sourceId = '/project/src/pages/home/index.ts'
    const source = 'export const read = () => fetch()'
    findJsEntryMock.mockResolvedValue({ path: sourceId, predictions: [] })
    const state = {
      ctx: {
        configService: {
          absoluteSrcRoot: '/project/src',
          relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
          weappViteConfig: {
            injectWeapi: { enabled: false },
            appPrelude: { mode: 'usage' },
            injectWebRuntimeGlobals: { enabled: true, targets: ['fetch'], prelude: false },
          },
        },
        scanService: {},
        buildService: {},
      },
      subPackageMeta: { entries: ['pages/home/index'] },
      entriesMap: new Map(),
      loadedEntrySet: new Set([sourceId]),
      resolvedEntryMap: new Map(),
      loadEntry: vi.fn(async () => ({ code: source })),
    } as any
    const load = createLoadHook(state)
    const transform = createTransformHook(state)
    const options: Record<string, any> = {}

    await createOptionsHook(state).call({ resolve: async (id: string) => ({ id }) }, options)

    const loaded = await load.call({}, sourceId) as { code: string }
    expect(loaded.code).toBe(source)
    await expect(transform.call({}, loaded.code, sourceId)).resolves.toBeNull()
    expect(resolveRequestGlobalsTargetsForCodeMock).not.toHaveBeenCalled()
    expect(resolvePassiveRequestGlobalsTargetsMock).not.toHaveBeenCalled()
    expect(options.transform.inject.fetch).toEqual([WEB_RUNTIME_INJECT_VIRTUAL_ID, 'fetch'])
    expect(options.transform.inject['globalThis.fetch']).toEqual([WEB_RUNTIME_INJECT_VIRTUAL_ID, 'fetch'])
    expect(loaded.code).not.toContain('__weappViteInstallRequestGlobals')
    expect(loaded.code).not.toContain(WEB_RUNTIME_INJECT_VIRTUAL_ID)
  })

  it('only promotes physical app routes and local components to logical inputs', async () => {
    findJsEntryMock.mockImplementation(async (id: string) => ({
      path: id.endsWith('/pages/home/index') || id.endsWith('/components/card/index')
        ? `${id}.ts`
        : undefined,
      predictions: [`${id}.ts`],
    }))
    const runtimeState = {
      build: {
        independent: {
          outputs: new Map(),
          pendingOutputs: [],
        },
      },
      lib: {
        enabled: false,
        entries: new Map(),
      },
    }
    const configService = {
      absoluteSrcRoot: '/project/src',
      weappLibConfig: undefined,
      isDev: false,
      options: {},
      relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
      relativeOutputPath: (id: string) => id.replace('/project/src/', ''),
    }
    const appEntry = {
      path: '/project/src/app.ts',
      json: {
        pages: ['pages/home/index', 'pages/missing/index'],
        usingComponents: {
          card: '/components/card/index',
          vendor: 'vendor-ui/button/index',
        },
      },
    }
    const state = {
      ctx: {
        runtimeState,
        configService,
        scanService: {
          appEntry,
          loadAppEntry: vi.fn(async () => appEntry),
          loadSubPackages: vi.fn(),
          drainIndependentDirtyRoots: vi.fn(() => []),
          independentSubPackageMap: new Map(),
        },
        buildService: {},
      },
      entriesMap: new Map(),
    } as any

    const options: Record<string, any> = {}
    await createOptionsHook(state)(options)

    expect(options.input).toEqual({
      'app': createLogicalEntryId('/project/src/app.ts', 'app'),
      'pages/home/index': createLogicalEntryId('/project/src/pages/home/index.ts', 'page'),
      'components/card/index': createLogicalEntryId('/project/src/components/card/index.ts', 'component'),
    })
    expect(options.input).not.toHaveProperty('pages/missing/index')
    expect(options.input).not.toHaveProperty('vendor-ui/button/index')
  })

  it('promotes Vue components statically imported by page scripts to logical inputs', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'weapp-vite-logical-inputs-'))
    await writeFile(path.join(root, 'app.ts'), 'App({})')
    await mkdir(path.join(root, 'pages/home'), { recursive: true })
    await mkdir(path.join(root, 'components/card'), { recursive: true })
    await writeFile(path.join(root, 'pages/home/index.tsx'), 'import Card from "../../components/card/index.vue"; export default Card')
    await writeFile(path.join(root, 'components/card/index.vue'), '<template><view /></template>')

    findJsEntryMock.mockImplementation(async (id: string) => {
      if (id.endsWith('/pages/home/index')) {
        return { path: `${id}.tsx`, predictions: [] }
      }
      return { path: undefined, predictions: [] }
    })
    findVueEntryMock.mockImplementation(async (id: string) => {
      if (id.endsWith('/components/card/index')) {
        return `${id}.vue`
      }
      return undefined
    })

    const configService = {
      absoluteSrcRoot: root,
      weappLibConfig: undefined,
      isDev: false,
      options: {},
      relativeAbsoluteSrcRoot: (id: string) => id.replace(`${root}/`, ''),
      relativeOutputPath: (id: string) => id.replace(`${root}/`, ''),
    }
    const appEntry = {
      path: path.join(root, 'app.ts'),
      json: { pages: ['pages/home/index'] },
    }
    const state = {
      ctx: {
        runtimeState: {
          build: {
            independent: {
              outputs: new Map(),
              pendingOutputs: [],
            },
          },
          lib: { enabled: false, entries: new Map() },
        },
        configService,
        scanService: {
          appEntry,
          loadAppEntry: vi.fn(async () => appEntry),
          loadSubPackages: vi.fn(),
          drainIndependentDirtyRoots: vi.fn(() => []),
          independentSubPackageMap: new Map(),
        },
        buildService: {},
      },
      entriesMap: new Map(),
    } as any

    const options: Record<string, any> = {}
    await createOptionsHook(state)(options)

    expect(options.input).toHaveProperty(
      'components/card/index',
      createLogicalEntryId(path.join(root, 'components/card/index.vue'), 'component'),
    )
  })

  it.each(['/real-project/src/components/card.ts', 'C:\\real-project\\src\\components\\card.ts'])('loads lib entries under lexical and canonical identities: %s', async (canonical) => {
    vi.spyOn(realpathSync, 'native').mockReturnValueOnce(canonical)
    resolveWeappLibEntriesMock.mockResolvedValueOnce([
      {
        name: 'card',
        input: '/project/src/components/card.ts',
        relativeBase: 'components/card',
        outputBase: 'lib/card',
      },
    ])

    const runtimeState = {
      lib: {
        enabled: false,
        entries: new Map(),
      },
    }

    const configService = {
      absoluteSrcRoot: '/project/src',
      weappLibConfig: {
        enabled: true,
      },
      options: {},
    }

    const state = {
      ctx: {
        runtimeState,
        configService,
        scanService: {},
        buildService: {},
      },
      subPackageMeta: undefined,
    } as any
    const optionsHook = createOptionsHook(state)

    const options: Record<string, any> = {}
    await optionsHook(options)

    expect(options.input).toEqual({
      card: createLogicalEntryId('/project/src/components/card.ts', 'component'),
    })
    expect(runtimeState.lib.enabled).toBe(true)
    expect(runtimeState.lib.entries.size).toBe(2)
    expect(runtimeState.lib.entries.get(canonical.replaceAll('\\', '/'))).toBe(runtimeState.lib.entries.get('/project/src/components/card.ts'))
    expect(configService.options.weappLibOutputMap.get('components/card')).toBe('lib/card')
    expect(Array.from(state.hmrRootInputIds)).toEqual(['/project/src/components/card.ts'])
  })

  it('handles app entry and independent subpackage builds when lib mode is disabled', async () => {
    const runtimeState = {
      lib: {
        enabled: true,
        entries: new Map([['/project/src/old.ts', { input: '/project/src/old.ts' }]]),
      },
      build: {
        independent: {
          outputs: new Map(),
          pendingOutputs: [Promise.resolve({ output: [] })],
        },
      },
    }
    const configService = {
      absoluteSrcRoot: '/project/src',
      weappLibConfig: {
        enabled: false,
      },
      isDev: false,
      currentSubPackageRoot: 'pkgA',
      options: {
        weappLibOutputMap: new Map([['legacy', 'legacy']]),
      },
    }
    const pkgAMeta = { root: 'pkgA' }

    const scanService = {
      loadAppEntry: vi.fn(async () => ({ path: '/project/src/app.ts' })),
      loadSubPackages: vi.fn(),
      drainIndependentDirtyRoots: vi.fn(() => ['pkgA', 'pkg-missing']),
      independentSubPackageMap: new Map([
        ['pkgA', pkgAMeta],
      ]),
    }

    const buildService = {
      buildIndependentBundle: vi.fn(async () => {
        configService.currentSubPackageRoot = 'changed'
        return { ok: true }
      }),
    }

    const state = {
      ctx: {
        runtimeState,
        configService,
        scanService,
        buildService,
      },
      subPackageMeta: undefined,
    } as any

    const optionsHook = createOptionsHook(state)
    const options: Record<string, any> = {}
    await optionsHook(options)

    expect(options.input).toEqual({
      app: createLogicalEntryId('/project/src/app.ts', 'app'),
    })
    expect(runtimeState.lib.enabled).toBe(false)
    expect(runtimeState.lib.entries.size).toBe(0)
    expect(configService.options.weappLibOutputMap).toBeUndefined()
    expect(configService.options.currentSubPackageRoot).toBe('pkgA')
    expect(runtimeState.build.independent.pendingOutputs).toHaveLength(1)
    expect(buildService.buildIndependentBundle).toHaveBeenCalledWith('pkgA', pkgAMeta)
    expect(Array.from(state.hmrRootInputIds)).toEqual(['/project/src/app.ts'])

    scanService.drainIndependentDirtyRoots.mockReturnValueOnce([])
    await optionsHook({})
    expect(runtimeState.build.independent.pendingOutputs).toHaveLength(0)
  })

  it('waits for independent dev builds before resolving main inputs and restores the package root', async () => {
    let releaseIndependentBuild: (() => void) | undefined
    const configService = {
      absoluteSrcRoot: '/project/src',
      weappLibConfig: undefined,
      isDev: true,
      currentSubPackageRoot: undefined as string | undefined,
      options: {},
      relativeAbsoluteSrcRoot: (id: string) => id.replace('/project/src/', ''),
    }
    const appEntry = {
      path: '/project/src/app.ts',
      json: { pages: ['pages/index/index'] },
    }
    const scanService = {
      appEntry,
      loadAppEntry: vi.fn(async () => appEntry),
      loadSubPackages: vi.fn(),
      drainIndependentDirtyRoots: vi.fn(() => ['sub-independent']),
      independentSubPackageMap: new Map([
        ['sub-independent', { subPackage: { root: 'sub-independent' } }],
      ]),
    }
    const buildService = {
      buildIndependentBundle: vi.fn(async () => {
        configService.currentSubPackageRoot = 'sub-independent'
        await new Promise<void>((resolve) => {
          releaseIndependentBuild = resolve
        })
        return { output: [] }
      }),
    }
    const state = {
      ctx: {
        runtimeState: {
          lib: { enabled: false, entries: new Map() },
          build: {
            independent: {
              outputs: new Map(),
              pendingOutputs: [],
            },
          },
        },
        configService,
        scanService,
        buildService,
      },
      entriesMap: new Map(),
      resolvedEntryMap: new Map(),
    } as any

    const options: Record<string, any> = {}
    const task = createOptionsHook(state)(options)
    await vi.waitFor(() => {
      expect(buildService.buildIndependentBundle).toHaveBeenCalledTimes(1)
    })

    expect(options.input).toBeUndefined()
    releaseIndependentBuild?.()
    await task

    expect(configService.options.currentSubPackageRoot).toBeUndefined()
    expect(options.input).toEqual({
      app: createLogicalEntryId('/project/src/app.ts', 'app'),
    })
  })

  it('uses plugin main entry as root input in pluginOnly mode', async () => {
    findJsEntryMock.mockResolvedValueOnce({
      path: '/project/plugin/index.ts',
      predictions: ['/project/plugin/index.ts'],
    })
    findVueEntryMock.mockResolvedValueOnce(undefined)

    const runtimeState = {
      lib: {
        enabled: false,
        entries: new Map(),
      },
    }
    const configService = {
      absoluteSrcRoot: '/project/src',
      weappLibConfig: {
        enabled: false,
      },
      pluginOnly: true,
      isDev: false,
      options: {},
    }

    const scanService = {
      pluginJson: {
        main: 'index.js',
      },
      pluginJsonPath: '/project/plugin/plugin.json',
      loadAppEntry: vi.fn(async () => ({ path: '/project/src/app.ts' })),
      loadSubPackages: vi.fn(),
      drainIndependentDirtyRoots: vi.fn(() => []),
      independentSubPackageMap: new Map(),
    }

    const state = {
      ctx: {
        runtimeState,
        configService,
        scanService,
        buildService: {
          buildIndependentBundle: vi.fn(),
        },
      },
      subPackageMeta: undefined,
    } as any

    const optionsHook = createOptionsHook(state)
    const options: Record<string, any> = {}
    await optionsHook(options)

    expect(options.input).toEqual({
      index: createLogicalEntryId('/project/plugin/index.ts', 'app'),
    })
    expect(Array.from(state.hmrRootInputIds)).toEqual(['/project/plugin/index.ts'])
    expect(scanService.loadSubPackages).not.toHaveBeenCalled()
  })
})
