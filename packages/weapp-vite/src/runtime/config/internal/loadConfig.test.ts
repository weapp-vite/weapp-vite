import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createOwnedPluginGeneration } from '../../../plugins/ownedInstances'
import {
  createLoadConfig,
  resolveConfigFilePath,
  shouldReuseLoadedWeappConfig,
} from './loadConfig'

const loadConfigMocks = vi.hoisted(() => {
  const shared = vi.fn()
  return {
    loadViteConfigFileMock: shared,
  }
})
const loadViteConfigFileMock = loadConfigMocks.loadViteConfigFileMock
const tsconfigPathsMock = vi.hoisted(() => vi.fn((options?: Record<string, unknown>) => ({ name: 'tsconfig-paths', options })))
const getOutputExtensionsMock = vi.hoisted(() => vi.fn(() => ({ json: 'json' })))
const getWeappViteConfigMock = vi.hoisted(() => vi.fn(() => ({})))
const normalizeMiniPlatformMock = vi.hoisted(() => vi.fn((value?: string) => value))
const resolveMiniPlatformMock = vi.hoisted(() => vi.fn())
const getSupportedMiniProgramPlatformsMock = vi.hoisted(() => vi.fn())
const resolveWeappConfigFileMock = vi.hoisted(() => vi.fn(async () => undefined))
const createCjsConfigLoadErrorMock = vi.hoisted(() => vi.fn(() => null))
const getAliasEntriesMock = vi.hoisted(() => vi.fn(() => []))
const getProjectConfigMock = vi.hoisted(() => vi.fn(async () => ({ miniprogramRoot: 'dist' })))
const getProjectPrivateConfigMock = vi.hoisted(() => vi.fn(async () => ({})))
const getProjectConfigFileNameMock = vi.hoisted(() => vi.fn(() => 'project.config.json'))
const getProjectPrivateConfigFileNameMock = vi.hoisted(() => vi.fn(() => 'project.private.config.json'))
const resolveProjectConfigRootMock = vi.hoisted(() => vi.fn(() => 'dist'))
const getProjectConfigRootKeysMock = vi.hoisted(() => vi.fn(() => ['miniprogramRoot']))
const hasLibEntryMock = vi.hoisted(() => vi.fn(() => false))
const resolveWeappLibConfigMock = vi.hoisted(() => vi.fn(() => undefined))
const createLibEntryFileNameResolverMock = vi.hoisted(() => vi.fn(() => undefined))
const hasDeprecatedEnhanceUsageMock = vi.hoisted(() => vi.fn(() => false))
const migrateEnhanceOptionsMock = vi.hoisted(() => vi.fn())
const createLegacyEs5PluginMock = vi.hoisted(() => vi.fn(() => ({ name: 'weapp-runtime:swc-es5-transform' })))
const sanitizeBuildTargetMock = vi.hoisted(() => vi.fn(() => ({ hasTarget: false, sanitized: undefined })))
const getDefaultBuildTargetMock = vi.hoisted(() => vi.fn(() => undefined))
const isNonConcreteBuildTargetMock = vi.hoisted(() => vi.fn(() => false))
const resolveWeappWebConfigMock = vi.hoisted(() => vi.fn(() => ({ enabled: false })))
const inspectTsconfigPathsUsageMock = vi.hoisted(() => vi.fn(async () => ({
  enabled: false,
  root: false,
  references: false,
  aliases: [],
  referenceAliases: [],
})))
const loggerWarnMock = vi.hoisted(() => vi.fn())

vi.mock('vite', () => ({
  loadConfigFromFile: loadConfigMocks.loadConfigFromFileMock,
}))

vi.mock('vite-tsconfig-paths', () => ({
  default: tsconfigPathsMock,
}))

vi.mock('../../../defaults', () => ({
  getOutputExtensions: getOutputExtensionsMock,
  getWeappViteConfig: getWeappViteConfigMock,
}))

vi.mock('../../../logger', () => ({
  default: {
    warn: loggerWarnMock,
  },
}))

vi.mock('../../../platform', async () => {
  const actual = await vi.importActual<typeof import('../../../platform')>('../../../platform')
  getSupportedMiniProgramPlatformsMock.mockImplementation(actual.getSupportedMiniProgramPlatforms)
  normalizeMiniPlatformMock.mockImplementation(actual.normalizeMiniPlatform)
  resolveMiniPlatformMock.mockImplementation(actual.resolveMiniPlatform)
  return {
    ...actual,
    getSupportedMiniProgramPlatforms: getSupportedMiniProgramPlatformsMock,
    normalizeMiniPlatform: normalizeMiniPlatformMock,
    resolveMiniPlatform: resolveMiniPlatformMock,
  }
})

vi.mock('../../../utils', () => ({
  TYPELESS_PACKAGE_JSON_WARNING_CODE: 'MODULE_TYPELESS_PACKAGE_JSON',
  createCjsConfigLoadError: createCjsConfigLoadErrorMock,
  getDefaultViteConfigLoader: () => 'native',
  getAliasEntries: getAliasEntriesMock,
  getProjectConfig: getProjectConfigMock,
  getProjectPrivateConfig: getProjectPrivateConfigMock,
  getProjectConfigFileName: getProjectConfigFileNameMock,
  getProjectConfigRootKeys: getProjectConfigRootKeysMock,
  getProjectPrivateConfigFileName: getProjectPrivateConfigFileNameMock,
  loadViteConfigFile: loadConfigMocks.loadViteConfigFileMock,
  resolveProjectConfigRoot: resolveProjectConfigRootMock,
  resolveWeappConfigFile: resolveWeappConfigFileMock,
}))

vi.mock('../../lib', () => ({
  createLibEntryFileNameResolver: createLibEntryFileNameResolverMock,
  hasLibEntry: hasLibEntryMock,
  resolveWeappLibConfig: resolveWeappLibConfigMock,
}))

vi.mock('../enhance', () => ({
  hasDeprecatedEnhanceUsage: hasDeprecatedEnhanceUsageMock,
  migrateEnhanceOptions: migrateEnhanceOptionsMock,
}))

vi.mock('../legacyEs5', () => ({
  createLegacyEs5Plugin: createLegacyEs5PluginMock,
}))

vi.mock('../targets', () => ({
  getDefaultBuildTarget: getDefaultBuildTargetMock,
  isNonConcreteBuildTarget: isNonConcreteBuildTargetMock,
  sanitizeBuildTarget: sanitizeBuildTargetMock,
}))

vi.mock('../web', () => ({
  resolveWeappWebConfig: resolveWeappWebConfigMock,
}))

vi.mock('./tsconfigPaths', () => ({
  inspectTsconfigPathsUsage: inspectTsconfigPathsUsageMock,
}))

function createFactory() {
  return createLoadConfig({
    injectBuiltinAliases: vi.fn(),
    oxcRolldownPlugin: { name: 'oxc-rolldown' } as any,
    oxcVitePlugin: { name: 'oxc-vite' } as any,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  inspectTsconfigPathsUsageMock.mockResolvedValue({
    enabled: false,
    root: false,
    references: false,
    aliases: [],
    referenceAliases: [],
  })
  loadViteConfigFileMock.mockResolvedValue({
    config: {},
    path: '/project/vite.config.ts',
  })
  getProjectPrivateConfigMock.mockResolvedValue({})
})

describe('runtime config internal loadConfig', () => {
  it('normalizes host config without discovering or executing configuration files', async () => {
    const hostConfig = { weapp: { srcRoot: 'mini', platform: 'weapp' as const } }
    const result = await createFactory()({
      cwd: '/project',
      mode: 'test',
      isDev: false,
      hostConfig: { config: hostConfig, path: 'vite.config.ts', dependencies: ['shared.ts'] },
    })
    expect(loadViteConfigFileMock).not.toHaveBeenCalled()
    expect(resolveWeappConfigFileMock).not.toHaveBeenCalled()
    expect(result.config.weapp?.srcRoot).toBe('mini')
    expect(result.config.configFile).toBe(false)
    expect(result.configFileDependencies).toEqual(['/project/vite.config.ts', '/project/shared.ts'])
    expect(result.configMergeInfo?.merged).toBe(false)
    expect(hostConfig).toEqual({ weapp: { srcRoot: 'mini', platform: 'weapp' } })
  })

  it('keeps source plugins unchanged when preparation and snapshot compilation load the same config', async () => {
    const plugin = { name: 'user-plugin' }
    const plugins = [plugin]
    Object.freeze(plugins)
    const hostConfig = { plugins, weapp: { srcRoot: 'mini', platform: 'weapp' as const, tsconfigPaths: { projects: ['tsconfig.json'] } } }
    const loadConfig = createFactory()
    for (let iteration = 0; iteration < 2; iteration++) {
      const result = await loadConfig({ cwd: '/project', mode: 'test', isDev: true, hostConfig: { config: hostConfig } })
      expect(result.sourceConfig).toBe(hostConfig)
      expect(result.config.plugins).not.toBe(plugins)
      expect(result.config.plugins?.filter(value => value && typeof value === 'object' && 'name' in value).map(value => (value as { name: string }).name)).toEqual([
        'oxc-vite',
        'user-plugin',
        'tsconfig-paths',
      ])
      expect(plugins).toEqual([plugin])
    }
  })

  it('isolates internally created tsconfig hooks while preserving same-named user plugins', async () => {
    const receiver = { environment: { name: 'current-generation' } }
    const resolved = { id: 'resolved-alias' }
    const metadata = { owner: 'factory' }
    const handler = Object.assign(function (this: unknown, id: string, importer: string | undefined) {
      expect(this).toBe(receiver)
      expect(id).toBe('aliased-entry')
      expect(importer).toBe('entry.ts')
      return resolved
    }, { metadata })
    const hook = { order: 'pre' as const, filter: { id: /^aliased-/ }, handler }
    const internal = { name: 'vite-tsconfig-paths', options: undefined, resolveId: hook, api: metadata }
    const user = { name: internal.name, resolveId: { ...hook } }
    tsconfigPathsMock.mockReturnValueOnce(internal)
    const hostConfig = {
      plugins: [user],
      weapp: { platform: 'weapp' as const, tsconfigPaths: { projects: ['tsconfig.json'] } },
    }
    const result = await createFactory()({ cwd: '/project', mode: 'test', isDev: true, hostConfig: { config: hostConfig } })
    const plugins = result.config.plugins!
    expect(plugins).toContain(user)
    expect(plugins).toContain(internal)
    const first = createOwnedPluginGeneration()(plugins)
    const second = createOwnedPluginGeneration()(plugins)
    const index = plugins.indexOf(internal)
    const firstInternal = first[index] as typeof internal
    const secondInternal = second[index] as typeof internal
    expect(first[plugins.indexOf(user)]).toBe(user)
    expect(second[plugins.indexOf(user)]).toBe(user)
    expect(user.resolveId.handler).toBe(handler)
    expect(firstInternal).not.toBe(internal)
    expect(secondInternal).not.toBe(firstInternal)
    expect(firstInternal.resolveId).not.toBe(hook)
    expect(secondInternal.resolveId).not.toBe(firstInternal.resolveId)
    expect(firstInternal.resolveId.handler).not.toBe(handler)
    expect(secondInternal.resolveId.handler).not.toBe(firstInternal.resolveId.handler)
    expect(firstInternal.resolveId.filter).toBe(hook.filter)
    expect(firstInternal.resolveId.order).toBe('pre')
    expect(firstInternal.api).toBe(metadata)
    expect(firstInternal.resolveId.handler.metadata).toBe(metadata)
    expect(firstInternal.resolveId.handler.call(receiver, 'aliased-entry', 'entry.ts')).toBe(resolved)
    expect(secondInternal.resolveId.handler.call(receiver, 'aliased-entry', 'entry.ts')).toBe(resolved)
    Reflect.set(firstInternal.resolveId, 'order', 'post')
    expect(secondInternal.resolveId.order).toBe('pre')
    expect(Object.getOwnPropertyDescriptor(hook, 'order')).toEqual({ value: 'pre', writable: true, enumerable: true, configurable: true })
    expect(Object.getOwnPropertyDescriptor(hook, 'filter')?.value).toBe(hook.filter)
    expect(hostConfig.plugins).toEqual([user])
  })

  it('resolves config file paths and loaded weapp config reuse checks', () => {
    expect(resolveConfigFilePath('/project', 'configs/vite.config.ts')).toBe('/project/configs/vite.config.ts')
    expect(resolveConfigFilePath('/project', '/abs/vite.config.ts')).toBe('/abs/vite.config.ts')
    expect(resolveConfigFilePath('/project', undefined)).toBeUndefined()

    expect(shouldReuseLoadedWeappConfig('/project/weapp.config.ts', '/project/weapp.config.ts')).toBe(true)
    expect(shouldReuseLoadedWeappConfig('/project/weapp.config.ts', '/project/./weapp.config.ts')).toBe(true)
    expect(shouldReuseLoadedWeappConfig('/project/weapp.config.ts', '/project/vite.config.ts')).toBe(false)
    expect(shouldReuseLoadedWeappConfig('/project/weapp.config.ts', undefined)).toBe(false)
  })

  it('wraps cjs config load errors', async () => {
    const wrapped = new Error('cjs wrapped')
    loadViteConfigFileMock.mockRejectedValueOnce(new Error('boom'))
    createCjsConfigLoadErrorMock.mockReturnValueOnce(wrapped)

    const loadConfig = createFactory()

    await expect(loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      configLoader: 'bundle',
      cliPlatform: undefined,
      configFile: '/project/vite.config.ts',
    } as any)).rejects.toThrow('cjs wrapped')
  })

  it('passes through an explicit config loader and suppresses native typeless warnings', async () => {
    const loadConfig = createFactory()

    await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'development',
      inlineConfig: {},
      configLoader: 'native',
      cliPlatform: undefined,
      configFile: '/project/vite.config.ts',
    } as any)

    expect(loadViteConfigFileMock).toHaveBeenCalledWith(
      { command: 'build', mode: 'development' },
      '/project/vite.config.ts',
      '/project',
      undefined,
      undefined,
      'native',
      ['MODULE_TYPELESS_PACKAGE_JSON'],
      'silent',
    )
  })

  it('uses native config loading by default and suppresses typeless warnings', async () => {
    const loadConfig = createFactory()

    await loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: undefined,
      configFile: '/project/vite.config.ts',
    } as any)

    expect(loadViteConfigFileMock).toHaveBeenCalledWith(
      { command: 'serve', mode: 'development' },
      '/project/vite.config.ts',
      '/project',
      undefined,
      undefined,
      'native',
      ['MODULE_TYPELESS_PACKAGE_JSON'],
      'silent',
    )
  })

  it('falls back to runner when native config loading fails', async () => {
    loadViteConfigFileMock
      .mockRejectedValueOnce(new Error('Cannot find module'))
      .mockResolvedValueOnce({
        config: {},
        path: '/project/vite.config.ts',
      })

    const loadConfig = createFactory()

    await expect(loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'development',
      inlineConfig: {},
      configLoader: 'native',
      cliPlatform: undefined,
      configFile: '/project/vite.config.ts',
    } as any)).resolves.toBeTruthy()

    expect(loadViteConfigFileMock).toHaveBeenNthCalledWith(
      1,
      { command: 'build', mode: 'development' },
      '/project/vite.config.ts',
      '/project',
      undefined,
      undefined,
      'native',
      ['MODULE_TYPELESS_PACKAGE_JSON'],
      'silent',
    )
    expect(loadViteConfigFileMock).toHaveBeenNthCalledWith(
      2,
      { command: 'build', mode: 'development' },
      '/project/vite.config.ts',
      '/project',
      undefined,
      undefined,
      'runner',
      undefined,
      undefined,
    )
    expect(loggerWarnMock).toHaveBeenCalledWith(
      '[prepare] 原生配置加载失败，已回退到 runner：Cannot find module',
    )
  })

  it('rethrows original error when cjs wrapper is unavailable', async () => {
    loadViteConfigFileMock.mockRejectedValueOnce(new Error('raw boom'))
    createCjsConfigLoadErrorMock.mockReturnValueOnce(null)

    const loadConfig = createFactory()

    await expect(loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      configLoader: 'bundle',
      cliPlatform: undefined,
      configFile: '/project/vite.config.ts',
    } as any)).rejects.toThrow('raw boom')
  })

  it('throws when weapp.lib is configured without a valid entry', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          lib: {},
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()

    await expect(loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)).rejects.toThrow('未提供有效的 entry')
  })

  it('throws when multiPlatform is enabled but cli platform is not provided', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          multiPlatform: true,
        },
      },
      path: '/project/vite.config.ts',
    })
    normalizeMiniPlatformMock.mockReturnValueOnce(undefined)

    const loadConfig = createFactory()

    await expect(loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: undefined,
      configFile: '/project/vite.config.ts',
    } as any)).rejects.toThrow('请通过 weapp.platform 或 --platform 指定目标小程序平台')
  })

  it('throws when platform is outside configured multiPlatform targets', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'xhs',
          multiPlatform: {
            enabled: true,
            targets: ['weapp', 'alipay'],
          },
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()

    await expect(loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'xhs',
      configFile: '/project/vite.config.ts',
    } as any)).rejects.toThrow('当前平台 "xhs" 不在 weapp.multiPlatform.targets 配置中')
  })

  it.each([
    { outputRoot: undefined, mpDistRoot: 'dist/weapp/dist', outDir: 'custom-code' },
    { outputRoot: 'cli-code', mpDistRoot: 'cli-code', outDir: 'cli-code' },
  ])('preserves native file-mode output precedence: %j', async ({ outputRoot, mpDistRoot, outDir }) => {
    const result = await createFactory()({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      cliPlatform: 'weapp',
      outputRoot,
      inlineConfig: {
        build: { outDir: 'custom-code' },
        weapp: { multiPlatform: true },
      },
    })

    expect(result.mpDistRoot).toBe(mpDistRoot)
    expect(result.config.build?.outDir).toBe(outDir)
    expect(result.projectConfigPath).toBe('/project/config/weapp/project.config.json')
    expect(result.projectPrivateConfigPath).toBe('/project/config/weapp/project.private.config.json')
    expect(result.multiPlatform.projectConfigs).toBeUndefined()
  })

  it.each(['weapp', 'alipay', 'tt', 'swan', 'jd', 'xhs'] as const)('resolves inline %s config without native or private file reads', async (platform) => {
    const entry = Object.freeze({ appid: `${platform}-app`, setting: Object.freeze({ urlCheck: false }) })
    const projectConfigs = Object.freeze({ [platform]: entry })
    const result = await createFactory()({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      cliPlatform: platform,
      inlineConfig: { weapp: { platform, multiPlatform: { projectConfigs } } },
    })

    expect(result.projectConfig).toEqual({
      ...entry,
      compileType: 'miniprogram',
      [platform === 'swan' ? 'smartProgramRoot' : 'miniprogramRoot']: '.',
    })
    expect(result.mpDistRoot).toBe(`dist/${platform}/dist`)
    expect(result.config.build?.outDir).toBe(result.mpDistRoot)
    expect(result.multiPlatform.targets).toEqual([platform])
    expect(result.multiPlatform.projectConfigs).toEqual(projectConfigs)
    expect(result.projectConfigPath).toBeUndefined()
    expect(result.projectPrivateConfigPath).toBeUndefined()
    expect(result.projectPrivateConfig).toEqual({})
    expect(getProjectConfigMock).not.toHaveBeenCalled()
    expect(getProjectPrivateConfigMock).not.toHaveBeenCalled()
    expect(entry).toEqual({ appid: `${platform}-app`, setting: { urlCheck: false } })
  })

  it.each([
    { outDir: 'custom-code', outputRoot: undefined, expected: 'custom-code' },
    { outDir: 'custom-code', outputRoot: 'cli-code', expected: 'cli-code' },
  ])('uses known inline output directory $expected without changing the SDK root', async ({ outDir, outputRoot, expected }) => {
    const result = await createFactory()({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      cliPlatform: 'swan',
      outputRoot,
      inlineConfig: {
        build: { outDir },
        weapp: {
          platform: 'swan',
          multiPlatform: { projectConfigs: { swan: { appId: 'swan-app', compileType: 'native-mode' } } },
        },
      },
    })

    expect(result.mpDistRoot).toBe(expected)
    expect(result.config.build?.outDir).toBe(expected)
    expect(result.projectConfig.smartProgramRoot).toBe('.')
    expect(result.projectConfig.miniprogramRoot).toBeUndefined()
    expect(result.projectConfig.compileType).toBe('native-mode')
  })

  it('rejects a missing selected entry even when explicitly allowed by targets', async () => {
    await expect(createFactory()({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      cliPlatform: 'xhs',
      inlineConfig: {
        weapp: {
          platform: 'xhs',
          multiPlatform: { targets: ['weapp', 'xhs'], projectConfigs: { weapp: {} } },
        },
      },
    })).rejects.toThrow()
    expect(getProjectConfigMock).not.toHaveBeenCalled()
    expect(getProjectPrivateConfigMock).not.toHaveBeenCalled()
  })

  it('preserves an explicit allowlist even when the selected platform has an inline entry', async () => {
    await expect(createFactory()({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      cliPlatform: 'xhs',
      inlineConfig: {
        weapp: {
          platform: 'xhs',
          multiPlatform: { targets: ['weapp'], projectConfigs: { weapp: {}, xhs: {} } },
        },
      },
    })).rejects.toThrow()
    expect(getProjectConfigMock).not.toHaveBeenCalled()
  })

  it.each([
    { projectConfigs: null },
    { projectConfigs: { weapp: { appid: null } } },
    { projectConfigs: { weapp: { miniprogramRoot: undefined } } },
    { projectConfigs: { weapp: {} }, projectConfigRoot: '' },
    { projectConfigs: { weapp: {} }, enabled: false },
  ])('rejects invalid inline values before config defaults can discard them: %j', async (multiPlatform) => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: { weapp: { multiPlatform } },
      path: '/project/vite.config.ts',
    })

    await expect(createFactory()({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      cliPlatform: 'weapp',
    })).rejects.toThrow()
    expect(getProjectConfigMock).not.toHaveBeenCalled()
    expect(getProjectPrivateConfigMock).not.toHaveBeenCalled()
  })

  it('does not fall through to native files for inline plugin-only builds', async () => {
    await expect(createFactory()({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      cliPlatform: 'weapp',
      pluginOnly: true,
      inlineConfig: {
        weapp: { multiPlatform: { projectConfigs: { weapp: {} } } },
      },
    })).rejects.toThrow()
    expect(getProjectConfigMock).not.toHaveBeenCalled()
    expect(getProjectPrivateConfigMock).not.toHaveBeenCalled()
  })

  it('keeps Web builds independent of the selected mini-program entry', async () => {
    const result = await createFactory()({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      cliPlatform: 'web',
      inlineConfig: {
        build: { outDir: 'web-code' },
        weapp: { multiPlatform: { projectConfigs: { xhs: {} } } },
      },
    })

    expect(result.projectConfig).toEqual({})
    expect(result.projectPrivateConfig).toEqual({})
    expect(result.projectConfigPath).toBeUndefined()
    expect(result.projectPrivateConfigPath).toBeUndefined()
    expect(result.config.build?.outDir).toBe('web-code')
    expect(getProjectConfigMock).not.toHaveBeenCalled()
    expect(getProjectPrivateConfigMock).not.toHaveBeenCalled()
  })

  it('keeps library output independent of inline project JSON', async () => {
    hasLibEntryMock.mockReturnValueOnce(true)
    resolveWeappLibConfigMock.mockReturnValueOnce({
      enabled: true,
      outDir: 'dist-lib',
      root: '/project/lib-src',
      entry: 'index.ts',
    })
    const result = await createFactory()({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      cliPlatform: 'weapp',
      inlineConfig: {
        weapp: {
          lib: { entry: 'index.ts' },
          multiPlatform: { targets: 'all', projectConfigs: { xhs: {} } },
        },
      },
    })

    expect(result.projectConfig).toEqual({})
    expect(result.projectPrivateConfig).toEqual({})
    expect(result.projectConfigPath).toBeUndefined()
    expect(result.projectPrivateConfigPath).toBeUndefined()
    expect(result.mpDistRoot).toBe('dist-lib')
    expect(result.config.build?.outDir).toBe('dist-lib')
    expect(getProjectConfigMock).not.toHaveBeenCalled()
    expect(getProjectPrivateConfigMock).not.toHaveBeenCalled()
  })

  it('resolves project config paths and injects rolldown/vite plugins on success path', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        build: {
          rolldownOptions: {},
        },
        weapp: {
          platform: 'weapp',
          multiPlatform: {
            enabled: true,
            projectConfigRoot: 'config',
          },
          tsconfigPaths: {
            projects: ['tsconfig.json'],
          },
          jsFormat: 'cjs',
          es5: true,
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)
    const injectBuiltinAliases = vi.fn()
    const oxcRolldownPlugin = { name: 'oxc-rolldown' } as any
    const oxcVitePlugin = { name: 'oxc-vite' } as any
    const loadConfig = createLoadConfig({
      injectBuiltinAliases,
      oxcRolldownPlugin,
      oxcVitePlugin,
    })

    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
      projectConfigPath: undefined,
    } as any)

    expect(result.platform).toBe('weapp')
    expect(result.mpDistRoot).toBe('dist/weapp/dist')
    expect(result.config.build?.target).toBe('es2015')
    const rolldownPlugins = result.config.build?.rolldownOptions?.plugins as any[]
    expect(rolldownPlugins[0]).toBe(oxcRolldownPlugin)
    expect(rolldownPlugins.some(plugin => plugin?.name === 'weapp-runtime:swc-es5-transform')).toBe(true)
    expect(loggerWarnMock).toHaveBeenCalledWith(expect.stringContaining('`weapp.es5` / `@swc/core` 降级方案已废弃'))
    expect(result.config.plugins?.[0]).toBe(oxcVitePlugin)
    expect(result.config.plugins?.some((plugin: any) => plugin?.name === 'tsconfig-paths')).toBe(true)
    expect(result.config.build?.outDir).toBe('dist/weapp/dist')
    expect(result.relativeSrcRoot('/project/src/pages/index.ts')).toBe('/project/src/pages/index.ts')
    expect(injectBuiltinAliases).toHaveBeenCalledTimes(1)
    expect(getProjectConfigMock).toHaveBeenCalledWith('/project', {
      basePath: 'config/weapp/project.config.json',
      privatePath: 'config/weapp/project.private.config.json',
    })
  })

  it('records merged config metadata when vite.config.ts and weapp-vite.config.ts both exist', async () => {
    loadViteConfigFileMock
      .mockResolvedValueOnce({
        config: {
          define: {
            __FROM_VITE_CONFIG__: '"vite"',
            __MERGED_PRIORITY__: '"vite"',
          },
          build: {
            sourcemap: true,
          },
          plugins: [
            { name: 'vite-plugin' },
          ],
          css: {
            postcss: {
              plugins: ['vite-postcss'],
            },
          },
          resolve: {
            alias: {
              '@priority': '/project/src/vite-priority',
              '@vite-only': '/project/src/vite-only',
            },
          },
          weapp: {
            srcRoot: 'src-from-vite',
          },
        },
        path: '/project/vite.config.ts',
        dependencies: [
          '/project/vite.config.ts',
          './config/shared.ts',
        ],
      })
      .mockResolvedValueOnce({
        config: {
          define: {
            __FROM_WEAPP_CONFIG__: '"weapp"',
            __MERGED_PRIORITY__: '"weapp"',
          },
          build: {
            minify: false,
          },
          plugins: [
            { name: 'weapp-plugin' },
          ],
          css: {
            postcss: {
              plugins: ['weapp-postcss'],
            },
          },
          resolve: {
            alias: {
              '@priority': '/project/src/weapp-priority',
              '@weapp-only': '/project/src/weapp-only',
            },
          },
          weapp: {
            srcRoot: 'src-from-weapp',
          },
        },
        path: '/project/weapp-vite.config.ts',
        dependencies: [
          '/project/config/shared.ts',
          '/project/weapp-vite.config.ts',
        ],
      })
    resolveWeappConfigFileMock.mockResolvedValueOnce('/project/weapp-vite.config.ts')

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: undefined,
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.weapp?.srcRoot).toBe('src-from-weapp')
    expect(result.config.define?.__FROM_VITE_CONFIG__).toBe('"vite"')
    expect(result.config.define?.__FROM_WEAPP_CONFIG__).toBe('"weapp"')
    expect(result.config.define?.__MERGED_PRIORITY__).toBe('"weapp"')
    expect(result.config.build?.sourcemap).toBe(true)
    expect(result.config.build?.minify).toBe(false)
    expect(result.config.plugins).toEqual([
      { name: 'oxc-vite' },
      { name: 'weapp-plugin' },
      { name: 'vite-plugin' },
    ])
    expect(result.config.css?.postcss?.plugins).toEqual([
      'weapp-postcss',
      'vite-postcss',
    ])
    expect(result.config.resolve?.alias).toEqual([
      {
        find: '@',
        replacement: '/project/src-from-weapp',
      },
      {
        find: '@priority',
        replacement: '/project/src/weapp-priority',
      },
      {
        find: '@vite-only',
        replacement: '/project/src/vite-only',
      },
      {
        find: '@weapp-only',
        replacement: '/project/src/weapp-only',
      },
    ])
    expect(result.configFilePath).toBe('/project/weapp-vite.config.ts')
    expect(result.configFileDependencies).toEqual([
      '/project/vite.config.ts',
      '/project/config/shared.ts',
      '/project/weapp-vite.config.ts',
    ])
    expect(result.configMergeInfo).toEqual({
      merged: true,
      viteConfigPath: '/project/vite.config.ts',
      weappConfigPath: '/project/weapp-vite.config.ts',
    })
  })

  it('treats standalone weapp-vite.config.ts as the primary full config', async () => {
    loadViteConfigFileMock
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({
        config: {
          plugins: [{ name: 'user-plugin' }],
          css: {
            postcss: {
              plugins: ['postcss-user-plugin'],
            },
          },
          resolve: {
            alias: {
              '@': '/project/src',
            },
          },
          weapp: {
            srcRoot: 'src',
          },
        },
        path: '/project/weapp-vite.config.ts',
      })
    resolveWeappConfigFileMock.mockResolvedValueOnce('/project/weapp-vite.config.ts')
    resolveProjectConfigRootMock.mockReturnValueOnce('dist')

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
    } as any)

    expect(result.config.plugins).toEqual([
      { name: 'oxc-vite' },
      { name: 'user-plugin' },
    ])
    expect(result.config.css?.postcss?.plugins).toEqual(['postcss-user-plugin'])
    expect(result.config.resolve?.alias).toEqual([
      {
        find: '@',
        replacement: '/project/src',
      },
    ])
    expect(result.config.weapp?.srcRoot).toBe('src')
    expect(result.configFilePath).toBe('/project/weapp-vite.config.ts')
    expect(result.configMergeInfo).toEqual({
      merged: false,
      viteConfigPath: undefined,
      weappConfigPath: '/project/weapp-vite.config.ts',
    })
  })

  it('does not merge an explicitly loaded weapp config with itself', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        plugins: [{ name: 'user-plugin' }],
        css: {
          postcss: {
            plugins: ['postcss-user-plugin'],
          },
        },
        weapp: {
          srcRoot: 'src',
        },
      },
      path: '/project/weapp-vite.config.ts',
    })
    resolveWeappConfigFileMock.mockResolvedValueOnce('/project/weapp-vite.config.ts')
    resolveProjectConfigRootMock.mockReturnValueOnce('dist')

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/weapp-vite.config.ts',
    } as any)

    expect(loadViteConfigFileMock).toHaveBeenCalledTimes(1)
    expect(result.config.plugins).toEqual([
      { name: 'oxc-vite' },
      { name: 'user-plugin' },
    ])
    expect(result.config.css?.postcss?.plugins).toEqual(['postcss-user-plugin'])
  })

  it('does not merge root weapp config when an explicit custom config file is passed', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          lib: {
            entry: 'src/index.ts',
          },
        },
      },
      path: '/project/weapp-vite.lib.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(true)
    resolveWeappConfigFileMock.mockResolvedValueOnce(undefined)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/weapp-vite.lib.config.ts',
    } as any)

    expect(result.configFilePath).toBe('/project/weapp-vite.lib.config.ts')
    expect(result.configMergeInfo).toEqual({
      merged: false,
      viteConfigPath: '/project/weapp-vite.lib.config.ts',
      weappConfigPath: undefined,
    })
    expect(result.config.weapp?.lib).toEqual({
      entry: 'src/index.ts',
    })
  })

  it('does not enable native resolve.tsconfigPaths when the current project has no tsconfig paths', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
          srcRoot: 'src',
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.resolve?.tsconfigPaths).toBeUndefined()
    expect(result.config.resolve?.alias).toEqual(expect.arrayContaining([
      expect.objectContaining({
        find: '@',
        replacement: '/project/src',
      }),
    ]))
    expect(result.config.plugins?.some((plugin: any) => plugin?.name === 'tsconfig-paths')).toBe(false)
    expect(tsconfigPathsMock).not.toHaveBeenCalled()
  })

  it('injects static aliases when the current project uses tsconfig paths by default', async () => {
    inspectTsconfigPathsUsageMock.mockResolvedValueOnce({
      enabled: true,
      root: true,
      references: false,
      aliases: [
        {
          find: '@shared',
          replacement: '/project/shared',
        },
      ],
      referenceAliases: [
        {
          find: '@shared',
          replacement: '/project/shared',
        },
      ],
    })
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
          srcRoot: 'src',
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.resolve?.tsconfigPaths).toBeUndefined()
    expect(result.config.resolve?.alias).toEqual(expect.arrayContaining([
      expect.objectContaining({
        find: '@',
        replacement: '/project/src',
      }),
      expect.objectContaining({
        find: '@shared',
        replacement: '/project/shared',
      }),
    ]))
    expect(result.config.plugins?.some((plugin: any) => plugin?.name === 'tsconfig-paths')).toBe(false)
    expect(tsconfigPathsMock).not.toHaveBeenCalled()
  })

  it('does not override user-defined @ alias', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        resolve: {
          alias: {
            '@': '/project/custom-src',
          },
        },
        weapp: {
          platform: 'weapp',
          srcRoot: 'src',
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.resolve?.alias).toEqual(expect.arrayContaining([
      expect.objectContaining({
        find: '@',
        replacement: '/project/custom-src',
      }),
    ]))
  })

  it('injects default @ alias when tsconfig paths are auto-detected', async () => {
    inspectTsconfigPathsUsageMock.mockResolvedValueOnce({
      enabled: true,
      root: true,
      references: false,
      aliases: [],
      referenceAliases: [],
    })
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
          srcRoot: 'src',
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.resolve?.tsconfigPaths).toBeUndefined()
    expect(result.config.resolve?.alias).toEqual(expect.arrayContaining([
      expect.objectContaining({
        find: '@',
        replacement: '/project/src',
      }),
    ]))
  })

  it('combines static aliases with native resolve.tsconfigPaths when explicitly enabled', async () => {
    inspectTsconfigPathsUsageMock.mockResolvedValueOnce({
      enabled: true,
      root: true,
      references: false,
      aliases: [
        {
          find: '@shared',
          replacement: '/project/shared',
        },
      ],
      referenceAliases: [
        {
          find: '@shared',
          replacement: '/project/shared',
        },
      ],
    })
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
          tsconfigPaths: true,
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.resolve?.tsconfigPaths).toBe(true)
    expect(result.config.resolve?.alias).toEqual(expect.arrayContaining([
      expect.objectContaining({
        find: '@shared',
        replacement: '/project/shared',
      }),
    ]))
    expect(result.config.plugins?.some((plugin: any) => plugin?.name === 'tsconfig-paths')).toBe(false)
    expect(tsconfigPathsMock).not.toHaveBeenCalled()
  })

  it('uses extracted aliases when native tsconfig paths have inherited mappings', async () => {
    inspectTsconfigPathsUsageMock.mockResolvedValueOnce({
      enabled: true,
      root: true,
      references: false,
      aliases: [{ find: '@shared', replacement: '/project/shared', wildcard: true }],
      referenceAliases: [{ find: '@shared', replacement: '/project/shared', wildcard: true }],
    })
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
          tsconfigPaths: true,
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const result = await createFactory()({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.resolve?.tsconfigPaths).toBe(true)
    const wildcardAlias = (result.config.resolve?.alias as Array<{ find: string | RegExp, replacement: string }>).find(({ find }) => {
      return find instanceof RegExp && find.test('@shared/value')
    })
    expect(wildcardAlias).toEqual({ find: /^@shared\/(.*)$/, replacement: '/project/shared/$1' })
    expect(tsconfigPathsMock).not.toHaveBeenCalled()
  })

  it('preserves extracted regular-expression aliases', async () => {
    const patternAlias = {
      find: /^@pattern\/(.*)\/data$/,
      replacement: '/project/shared/$1/data',
    }
    inspectTsconfigPathsUsageMock.mockResolvedValueOnce({
      enabled: true,
      root: true,
      references: false,
      aliases: [patternAlias],
      referenceAliases: [patternAlias],
    })
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
          tsconfigPaths: true,
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const result = await createFactory()({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.resolve?.alias).toContainEqual(patternAlias)
    expect(result.config.resolve?.tsconfigPaths).toBe(true)
    expect(tsconfigPathsMock).not.toHaveBeenCalled()
  })

  it('injects default @ alias when tsconfig paths only exist in referenced configs', async () => {
    inspectTsconfigPathsUsageMock.mockResolvedValueOnce({
      enabled: true,
      root: false,
      references: true,
      aliases: [
        {
          find: '@',
          replacement: '/project/src',
        },
      ],
      referenceAliases: [
        {
          find: '@',
          replacement: '/project/src',
        },
      ],
    })
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
          srcRoot: 'src',
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.resolve?.tsconfigPaths).toBeUndefined()
    expect(result.config.resolve?.alias).toEqual(expect.arrayContaining([
      expect.objectContaining({
        find: '@',
        replacement: '/project/src',
      }),
    ]))
  })

  it('prefers current weapp.typescript path aliases over stale referenced aliases', async () => {
    inspectTsconfigPathsUsageMock.mockResolvedValueOnce({
      enabled: true,
      root: false,
      references: true,
      aliases: [
        {
          find: '@',
          replacement: '/project/miniprogram',
        },
      ],
      referenceAliases: [
        {
          find: '@',
          replacement: '/project/miniprogram',
        },
      ],
    })
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          srcRoot: 'miniprogram',
          typescript: {
            app: {
              compilerOptions: {
                paths: {
                  '@/*': ['./*'],
                  '@shared/*': ['./shared/*'],
                },
              },
            },
          },
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.resolve?.alias).toEqual(expect.arrayContaining([
      { find: /^@\/(.*)$/, replacement: '/project/$1' },
      { find: /^@shared\/(.*)$/, replacement: '/project/shared/$1' },
    ]))
    expect(result.config.resolve?.alias).not.toContainEqual(expect.objectContaining({
      find: '@',
      replacement: '/project/miniprogram',
    }))
  })

  it('does not use tsconfig paths as default json aliases', async () => {
    inspectTsconfigPathsUsageMock.mockResolvedValueOnce({
      enabled: true,
      root: true,
      references: false,
      aliases: [
        {
          find: '@',
          replacement: '/project/src',
        },
      ],
      referenceAliases: [
        {
          find: '@',
          replacement: '/project/src',
        },
      ],
    })
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
          srcRoot: 'src',
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.resolve?.tsconfigPaths).toBeUndefined()
    expect(result.aliasEntries).toEqual([])
  })

  it('uses only explicit json aliases when tsconfig paths are enabled', async () => {
    getAliasEntriesMock.mockReturnValueOnce([
      {
        find: '@',
        replacement: '/project/custom-components',
      },
    ])
    inspectTsconfigPathsUsageMock.mockResolvedValueOnce({
      enabled: true,
      root: true,
      references: false,
      aliases: [
        {
          find: '@',
          replacement: '/project/src',
        },
        {
          find: '@shared',
          replacement: '/project/shared',
        },
      ],
      referenceAliases: [
        {
          find: '@',
          replacement: '/project/src',
        },
        {
          find: '@shared',
          replacement: '/project/shared',
        },
      ],
    })
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
          jsonAlias: {
            entries: {
              '@': '/project/custom-components',
            },
          },
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.resolve?.tsconfigPaths).toBeUndefined()
    expect(result.aliasEntries).toEqual([
      {
        find: '@',
        replacement: '/project/custom-components',
      },
    ])
  })

  it('disables all json aliases when weapp.jsonAlias is false', async () => {
    inspectTsconfigPathsUsageMock.mockResolvedValueOnce({
      enabled: true,
      root: true,
      references: false,
      aliases: [
        {
          find: '@',
          replacement: '/project/src',
        },
      ],
      referenceAliases: [
        {
          find: '@',
          replacement: '/project/src',
        },
      ],
    })
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
          jsonAlias: false,
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.resolve?.tsconfigPaths).toBeUndefined()
    expect(getAliasEntriesMock).not.toHaveBeenCalled()
    expect(result.aliasEntries).toEqual([])
  })

  it('throws when es5 is enabled but jsFormat is not cjs', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          jsFormat: 'esm',
          es5: true,
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()

    await expect(loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)).rejects.toThrow('`weapp.es5` 仅支持在 `weapp.jsFormat` 为 "cjs" 时使用')
  })

  it('throws when project config root is missing in non-lib runtime', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)
    resolveProjectConfigRootMock.mockReturnValueOnce('')
    getProjectConfigRootKeysMock.mockReturnValueOnce(['miniprogramRoot', 'compileType'])

    const loadConfig = createFactory()

    await expect(loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)).rejects.toThrow('请在 project.config.json 里设置 miniprogramRoot 或 compileType')
  })

  it('throws when multiPlatform is enabled and --project-config is passed', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
          multiPlatform: {
            enabled: true,
            projectConfigRoot: 'config',
          },
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()

    await expect(loadConfig({
      cwd: '/project',
      isDev: true,
      mode: 'development',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
      projectConfigPath: 'project.config.json',
    } as any)).rejects.toThrow('已开启 weapp.multiPlatform，--project-config 不再支持，请使用 config/weapp/project.config.json')
  })

  it('reuses loaded config when resolved weapp config path equals loaded path', async () => {
    resolveWeappConfigFileMock.mockResolvedValueOnce('/project/vite.config.ts')
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)
    resolveProjectConfigRootMock.mockReturnValueOnce('dist')

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(loadViteConfigFileMock).toHaveBeenCalledTimes(1)
    expect(result.configFilePath).toBe('/project/vite.config.ts')
  })

  it('wraps cjs errors from weapp-specific config loading', async () => {
    resolveWeappConfigFileMock.mockResolvedValueOnce('/project/weapp-vite.config.ts')
    loadViteConfigFileMock
      .mockResolvedValueOnce({
        config: {
          weapp: {
            platform: 'weapp',
          },
        },
        path: '/project/vite.config.ts',
      })
      .mockRejectedValueOnce(new Error('weapp config boom'))
    createCjsConfigLoadErrorMock.mockReturnValueOnce(new Error('weapp wrapped'))

    const loadConfig = createFactory()

    await expect(loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      configLoader: 'bundle',
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)).rejects.toThrow('weapp wrapped')
  })

  it('uses explicit project config path when multiPlatform is disabled', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
          multiPlatform: false,
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)
    resolveProjectConfigRootMock.mockReturnValueOnce('dist')
    getProjectPrivateConfigMock.mockResolvedValueOnce({
      setting: { compileHotReLoad: true },
    })

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
      projectConfigPath: 'foo/custom.project.config.json',
    } as any)

    expect(getProjectConfigMock).toHaveBeenCalledWith('/project', {
      basePath: 'foo/custom.project.config.json',
      privatePath: 'foo/project.private.config.weapp.json',
    })
    expect(getProjectPrivateConfigMock).toHaveBeenCalledWith('/project', {
      privatePath: 'foo/project.private.config.weapp.json',
    })
    expect(result.projectPrivateConfig.setting.compileHotReLoad).toBe(true)
    expect(result.projectConfigPath).toBe('/project/foo/custom.project.config.json')
    expect(result.projectPrivateConfigPath).toBe('/project/foo/project.private.config.weapp.json')
  })

  it('keeps default rolldown entryFileNames pattern on success path', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        weapp: {
          platform: 'weapp',
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)
    resolveProjectConfigRootMock.mockReturnValueOnce('dist')

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    const entryFileNames = result.config.build?.rolldownOptions?.output?.entryFileNames as (chunk: { name: string }) => string
    expect(entryFileNames({ name: 'pages/index/index' })).toBe('pages/index/index.js')
  })

  it('skips project config loading in lib mode and keeps existing swc plugin', async () => {
    const existingSwcPlugin = { name: 'weapp-runtime:swc-es5-transform' }
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        build: {
          rolldownOptions: {
            output: [{}, {}],
            plugins: [existingSwcPlugin],
          },
        },
        weapp: {
          platform: 'weapp',
          jsFormat: 'cjs',
          es5: true,
          lib: {
            entry: 'index.ts',
            root: '/project/lib-src',
          },
          tsconfigPaths: false,
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(true)
    resolveWeappLibConfigMock.mockReturnValueOnce({
      enabled: true,
      outDir: 'dist-lib',
      root: '/project/lib-src',
      entry: 'index.ts',
    })

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    const outputs = result.config.build?.rolldownOptions?.output as Array<{ format?: string }>
    expect(outputs.every(output => output.format === 'cjs')).toBe(true)
    expect(result.mpDistRoot).toBe('dist-lib')
    expect(result.projectConfigPath).toBeUndefined()
    expect(result.projectPrivateConfigPath).toBeUndefined()
    expect(getProjectConfigMock).not.toHaveBeenCalled()
    expect(createLegacyEs5PluginMock).not.toHaveBeenCalled()
    expect(result.config.plugins?.some((plugin: any) => plugin?.name === 'tsconfig-paths')).toBe(false)
    expect(result.relativeSrcRoot('/project/lib-src/components/button/index.ts')).toBe('components/button/index.ts')
  })

  it('applies lib entry file name resolver on object output and falls back to dist outDir', async () => {
    const entryFileNames = vi.fn((chunk: { name: string }) => `lib/${chunk.name}.js`)
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        build: {
          rolldownOptions: {},
        },
        weapp: {
          platform: 'weapp',
          jsFormat: 'cjs',
          lib: {
            entry: 'index.ts',
            root: '/project/lib-src',
          },
          tsconfigPaths: false,
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(true)
    resolveWeappLibConfigMock.mockReturnValueOnce({
      enabled: true,
      root: '/project/lib-src',
      entry: 'index.ts',
    })
    createLibEntryFileNameResolverMock.mockReturnValueOnce(entryFileNames)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.build?.outDir).toBe('dist')
    const output = result.config.build?.rolldownOptions?.output as { entryFileNames?: typeof entryFileNames, format?: string }
    expect(output.format).toBe('cjs')
    expect(output.entryFileNames).toBe(entryFileNames)
    expect(result.mpDistRoot).toBe('dist')
    expect(getProjectConfigMock).not.toHaveBeenCalled()
  })

  it('preserves plugin entry exports in pluginOnly mode', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        build: {
          rolldownOptions: {},
        },
        weapp: {
          platform: 'weapp',
          pluginRoot: 'plugin',
          tsconfigPaths: false,
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {
        build: {
          outDir: 'dist-plugin',
        },
      },
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
      pluginOnly: true,
    } as any)

    expect(result.config.build?.rolldownOptions?.preserveEntrySignatures).toBe('exports-only')
    expect(result.mpDistRoot).toBe('dist-plugin')
  })

  it('removes rollupOptions and applies lib entryFileNames on array outputs', async () => {
    const entryFileNames = vi.fn((chunk: { name: string }) => `lib/${chunk.name}.js`)
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        build: {
          rollupOptions: {
            output: {
              format: 'esm',
            },
          },
          rolldownOptions: {
            output: [{}, {}],
          },
        },
        weapp: {
          platform: 'weapp',
          jsFormat: 'cjs',
          lib: {
            entry: 'index.ts',
            root: '/project/lib-src',
          },
          tsconfigPaths: false,
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(true)
    resolveWeappLibConfigMock.mockReturnValueOnce({
      enabled: true,
      outDir: 'dist-lib',
      root: '/project/lib-src',
      entry: 'index.ts',
    })
    createLibEntryFileNameResolverMock.mockReturnValueOnce(entryFileNames)
    getDefaultBuildTargetMock.mockReturnValueOnce('es2021')

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.build?.rollupOptions).toBeUndefined()
    expect(result.config.build?.target).toBe('es2021')
    const outputs = result.config.build?.rolldownOptions?.output as Array<{ entryFileNames?: typeof entryFileNames }>
    expect(outputs.every(output => output.entryFileNames === entryFileNames)).toBe(true)
  })

  it('uses default target for non-concrete build target', async () => {
    loadViteConfigFileMock.mockResolvedValueOnce({
      config: {
        build: {
          target: 'esnext',
        },
        weapp: {
          platform: 'weapp',
        },
      },
      path: '/project/vite.config.ts',
    })
    hasLibEntryMock.mockReturnValueOnce(false)
    sanitizeBuildTargetMock.mockReturnValueOnce({
      hasTarget: true,
      sanitized: 'esnext',
    })
    getDefaultBuildTargetMock.mockReturnValueOnce('es2020')
    isNonConcreteBuildTargetMock.mockReturnValueOnce(true)
    resolveProjectConfigRootMock.mockReturnValueOnce('dist')

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(result.config.build?.target).toBe('es2020')
  })

  it('loads weapp-specific config file and keeps target from sanitize result', async () => {
    resolveWeappConfigFileMock.mockResolvedValueOnce('/project/weapp-vite.config.ts')
    loadViteConfigFileMock
      .mockResolvedValueOnce({
        config: {
          build: {
            target: 'esnext',
          },
          weapp: {
            platform: 'weapp',
          },
        },
        path: '/project/vite.config.ts',
      })
      .mockResolvedValueOnce({
        config: {
          weapp: {
            platform: 'weapp',
            chunks: {
              duplicateWarningBytes: 1,
            },
          },
        },
        path: '/project/weapp-vite.config.ts',
      })
    hasLibEntryMock.mockReturnValueOnce(false)
    sanitizeBuildTargetMock.mockReturnValueOnce({
      hasTarget: true,
      sanitized: 'es2020',
    })
    isNonConcreteBuildTargetMock.mockReturnValueOnce(false)
    resolveProjectConfigRootMock.mockReturnValueOnce('dist')

    const loadConfig = createFactory()
    const result = await loadConfig({
      cwd: '/project',
      isDev: false,
      mode: 'production',
      inlineConfig: {},
      cliPlatform: 'weapp',
      configFile: '/project/vite.config.ts',
    } as any)

    expect(loadViteConfigFileMock).toHaveBeenCalledTimes(2)
    expect(result.configFilePath).toBe('/project/weapp-vite.config.ts')
    expect(result.chunksConfigured).toBe(true)
    expect(result.config.build?.target).toBe('es2020')
  })
})
