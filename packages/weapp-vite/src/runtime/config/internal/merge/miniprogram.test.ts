import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import process from 'node:process'
import { WEAPP_VITE_REACT_RENDERER_DEFINE } from '@weapp-core/constants'
import path from 'pathe'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  mergeMiniprogram,
  resolveMiniprogramWatchInclude,
} from './miniprogram'

const arrangePluginsMock = vi.hoisted(() => vi.fn())
const resolveBuiltinPackageAliasesMock = vi.hoisted(() => vi.fn(() => []))
const cleanupTargets = new Set<string>()

vi.mock('./plugins', async (importOriginal) => {
  return {
    ...await importOriginal<typeof import('./plugins')>(),
    arrangePlugins: arrangePluginsMock,
  }
})

vi.mock('../../../packageAliases', () => {
  return {
    resolveBuiltinPackageAliases: resolveBuiltinPackageAliasesMock,
  }
})

async function createTempProject(prefix: string) {
  const root = await mkdtemp(path.join(tmpdir(), prefix))
  cleanupTargets.add(root)
  return root
}

function mergeMiniprogramForTsconfig(
  cwd: string,
  config: Record<string, unknown> = {},
  configFilePath?: string,
  platform = 'weapp',
  reactConfig?: { renderer?: 'legacy' | 'auto' | 'native-dom' },
  wevuConfig?: { renderer?: 'legacy' | 'auto' | 'native-dom' },
  oxcRolldownPlugin?: { name: string },
  isDev = true,
) {
  return mergeMiniprogram(
    {
      ctx: {
        configService: {
          platform,
          weappViteConfig: { react: reactConfig, wevu: wevuConfig },
        },
      } as any,
      subPackageMeta: undefined,
      config: config as any,
      cwd,
      srcRoot: 'src',
      configFilePath,
      configFileDependencies: [],
      packageJson: undefined,
      isDev,
      applyRuntimePlatform: vi.fn(),
      injectBuiltinAliases: vi.fn(),
      getDefineImportMetaEnv: () => ({}),
      setOptions: vi.fn(),
      oxcRolldownPlugin,
    },
    undefined,
  )
}

afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(
    Array.from(cleanupTargets).map(async (target) => {
      await rm(target, { recursive: true, force: true })
    }),
  )
  cleanupTargets.clear()
})

describe('runtime config merge miniprogram', () => {
  it('defaults development directory watching to polling on macOS', () => {
    vi.stubEnv('CHOKIDAR_USEPOLLING', '')
    const result = mergeMiniprogramForTsconfig('/project')

    if (process.platform === 'darwin') {
      expect(result.server?.watch).toMatchObject({ usePolling: true, interval: 100 })
      expect((result.build?.watch as any)?.chokidar).toMatchObject({ usePolling: true, interval: 100 })
      expect(result.build?.watch?.watcher).toBeUndefined()
      return
    }

    expect(result.server?.watch?.usePolling).toBeUndefined()
  })

  it('preserves explicit native and polling watcher settings over the macOS defaults', () => {
    const result = mergeMiniprogramForTsconfig('/project', {
      build: { watch: { chokidar: { backend: 'native' }, watcher: { usePolling: false } } },
    })

    expect(result.server?.watch).toMatchObject({ usePolling: false })
    expect((result.build?.watch as any)?.chokidar).toMatchObject({ backend: 'native' })
    expect(result.build?.watch?.watcher).toMatchObject({ usePolling: false })
  })

  it('仅允许 TT 显式启用 Wevu 原生 DOM，其他平台 auto 保留 legacy', () => {
    expect(() => mergeMiniprogramForTsconfig('/project', {}, undefined, 'tt', undefined, { renderer: 'native-dom' })).not.toThrow()
    expect(() => mergeMiniprogramForTsconfig('/project', {}, undefined, 'weapp', undefined, { renderer: 'auto' })).not.toThrow()
    expect(() => mergeMiniprogramForTsconfig('/project', {}, undefined, 'weapp', undefined, { renderer: 'native-dom' })).toThrow('[wevu] renderer:')
  })
  it('injects React renderer mode and target platform into the runtime define', () => {
    const result = mergeMiniprogramForTsconfig('/project', {}, undefined, 'tt', { renderer: 'native-dom' })

    expect(result.define?.[WEAPP_VITE_REACT_RENDERER_DEFINE]).toBe(JSON.stringify({
      mode: 'native-dom',
      platform: 'tt',
    }))
    expect(() => mergeMiniprogramForTsconfig('/project', {}, undefined, 'weapp', { renderer: 'native-dom' }))
      .toThrow(/仅支持 tt 平台/)
  })

  it.each([true, false])('preserves configured Rolldown plugins in dev=%s', async (isDev) => {
    const root = await createTempProject('weapp-merge-plugins-')
    const legacy = { name: 'weapp-runtime:swc-es5-transform' }
    const user = { name: 'user-output-transform' }
    const oxc = { name: 'oxc' }
    for (const builtin of [undefined, oxc]) {
      const result = mergeMiniprogramForTsconfig(root, {
        build: { rolldownOptions: { plugins: [builtin, [legacy, false, user]] } },
      }, undefined, 'weapp', undefined, undefined, builtin, isDev)
      const plugins = result.build?.rolldownOptions?.plugins
      expect(plugins).toEqual(builtin ? [oxc, legacy, user] : [legacy, user])
    }
  })

  it('resolves miniprogram watch include patterns for src and plugin roots', () => {
    expect(resolveMiniprogramWatchInclude({
      cwd: '/project',
      srcRoot: 'src',
    })).toEqual([
      '**',
      '/project/src/**',
    ])

    expect(resolveMiniprogramWatchInclude({
      cwd: '/project',
      srcRoot: 'src',
      pluginRoot: '../plugin-root',
    })).toEqual([
      '**',
      '/project/src/**',
      '/plugin-root/**',
    ])

    expect(resolveMiniprogramWatchInclude({
      cwd: '/project',
      srcRoot: 'src',
      pluginRoot: 'src/plugin',
    })).toEqual([
      '**',
      '/project/src/**',
      '/project/src/plugin/**',
    ])
  })

  it('narrows miniprogram watch include patterns when build scope is enabled', () => {
    expect(resolveMiniprogramWatchInclude({
      cwd: '/project',
      srcRoot: 'src',
      buildScope: {
        enabled: true,
        includeMainPackage: true,
        subPackageRoots: ['packages/order'],
        source: 'config',
      },
    })).toEqual([
      '**',
      '/project/src/pages/**',
      '/project/src/packages/order/**',
    ])
  })

  it('keeps a user include as a whitelist while retaining config dependencies', () => {
    expect(resolveMiniprogramWatchInclude({
      cwd: '/project',
      srcRoot: 'src',
      pluginRoot: '../plugin-root',
      userInclude: ['/workspace/packages/ui/**'],
      configFileDependencies: ['/project/vite.config.mts'],
    })).toEqual([
      '/workspace/packages/ui/**',
      '/project/vite.config.mts',
    ])
  })

  it('builds development inline config with watch include/exclude and plugin root outside src', () => {
    const applyRuntimePlatform = vi.fn()
    const injectBuiltinAliases = vi.fn()
    const setOptions = vi.fn()

    const result = mergeMiniprogram(
      {
        ctx: {
          configService: {
            platform: 'alipay',
          },
        } as any,
        subPackageMeta: undefined,
        config: {
          weapp: {
            pluginRoot: '../plugin-root',
          },
          build: {
            watch: {
              include: ['../shared/**'],
              exclude: ['**/ignored/**'],
            },
          },
        } as any,
        cwd: '/project',
        srcRoot: 'src',
        mpDistRoot: 'custom-dist',
        configFileDependencies: [],
        packageJson: {
          dependencies: {
            '@scope/pkg': '^1.0.0',
            'lodash': '^4.0.0',
          },
        },
        isDev: true,
        applyRuntimePlatform,
        injectBuiltinAliases,
        getDefineImportMetaEnv: () => ({
          __DEV__: true,
        }),
        setOptions,
        oxcRolldownPlugin: undefined,
      },
      {
        build: {
          rollupOptions: {
            input: 'src/main.ts',
          },
        },
      } as any,
    )

    expect(applyRuntimePlatform).toHaveBeenCalledWith('miniprogram')
    expect(result.mode).toBe('development')
    expect(result.root).toBe('/project')
    expect(result.weappVite).toEqual({
      name: 'weapp-vite',
      runtime: 'miniprogram',
      platform: 'alipay',
    })
    expect(result.define).toMatchObject({
      __DEV__: true,
      __VITE_IS_MODERN__: 'false',
    })
    expect(result.build?.minify).toBe(false)
    expect(result.build?.emptyOutDir).toBe(false)
    expect(result.build?.modulePreload).toBe(false)
    expect(result.build?.sourcemap).toBe(false)
    expect((result.build as any).rollupOptions).toBeUndefined()
    expect(result.build?.watch?.include).toEqual(['../shared/**'])
    expect(result.build?.watch?.buildDelay).toBe(10)
    expect(result.build?.watch?.watcher).toBeUndefined()
    expect(result.build?.watch?.exclude).toContain('**/ignored/**')
    expect(result.build?.watch?.exclude).toContain('/project/custom-dist/**')
    expect((result.build as any).rolldownOptions.tsconfig).toBe(false)
    expect(injectBuiltinAliases).toHaveBeenCalledWith(result)
    expect(arrangePluginsMock).toHaveBeenCalledWith(result, expect.objectContaining({
      configService: {
        platform: 'alipay',
      },
    }), undefined)
    expect(setOptions).not.toHaveBeenCalled()
  })

  it('prefers managed app tsconfig for default rolldown tsconfig', async () => {
    const root = await createTempProject('weapp-vite-miniprogram-tsconfig-')
    const rootTsconfig = path.join(root, 'tsconfig.json')
    const appTsconfig = path.join(root, '.weapp-vite/tsconfig.app.json')
    await writeFile(rootTsconfig, `${JSON.stringify({ references: [{ path: '../other-app' }] }, null, 2)}\n`, 'utf8')
    await mkdir(path.dirname(appTsconfig), { recursive: true })
    await writeFile(appTsconfig, `${JSON.stringify({ include: ['../src/**/*'] }, null, 2)}\n`, 'utf8')

    const result = mergeMiniprogramForTsconfig(root)

    expect((result.build as any)?.rolldownOptions?.tsconfig).toBe(appTsconfig)
  })

  it('falls back to project tsconfig when managed app tsconfig is missing', async () => {
    const root = await createTempProject('weapp-vite-miniprogram-root-tsconfig-')
    const rootTsconfig = path.join(root, 'tsconfig.json')
    await writeFile(rootTsconfig, `${JSON.stringify({ include: ['src/**/*'] }, null, 2)}\n`, 'utf8')

    const result = mergeMiniprogramForTsconfig(root)

    expect((result.build as any)?.rolldownOptions?.tsconfig).toBe(rootTsconfig)
  })

  it('anchors default tsconfig resolution to the config project when cwd is a workspace root', async () => {
    const workspaceRoot = await createTempProject('weapp-vite-workspace-root-')
    const projectRoot = path.join(workspaceRoot, 'templates/plugin')
    const appTsconfig = path.join(projectRoot, '.weapp-vite/tsconfig.app.json')
    await mkdir(path.dirname(appTsconfig), { recursive: true })
    await writeFile(appTsconfig, `${JSON.stringify({ include: ['../src/**/*'] }, null, 2)}\n`, 'utf8')
    const configFilePath = path.join(projectRoot, 'weapp-vite.config.ts')

    const result = mergeMiniprogramForTsconfig(workspaceRoot, {}, configFilePath)

    expect((result.build as any)?.rolldownOptions?.tsconfig).toBe(false)
  })

  it('disables implicit rolldown tsconfig discovery when project tsconfig files are missing', async () => {
    const root = await createTempProject('weapp-vite-miniprogram-no-tsconfig-')

    const result = mergeMiniprogramForTsconfig(root)

    expect((result.build as any)?.rolldownOptions?.tsconfig).toBe(false)
  })

  it('preserves shared output options when merging user rolldown options', () => {
    const sharedOutput = {
      codeSplitting: {
        groups: [{ name: 'weapp-vendors/wevu-src' }],
      },
      chunkFileNames: '[name].js',
      minifyInternalExports: false,
    }
    const result = mergeMiniprogram(
      {
        ctx: {
          configService: {
            platform: 'weapp',
          },
        } as any,
        subPackageMeta: undefined,
        config: {
          build: {
            rolldownOptions: {
              output: {
                entryFileNames: '[name].js',
              },
            },
          },
        } as any,
        cwd: '/project',
        srcRoot: 'src',
        configFileDependencies: [],
        packageJson: undefined,
        isDev: true,
        applyRuntimePlatform: vi.fn(),
        injectBuiltinAliases: vi.fn(),
        getDefineImportMetaEnv: () => ({}),
        setOptions: vi.fn(),
        oxcRolldownPlugin: undefined,
      },
      {
        build: {
          rolldownOptions: {
            output: sharedOutput,
          },
        },
      },
    )

    expect((result.build as any)?.rolldownOptions?.output).toMatchObject({
      codeSplitting: sharedOutput.codeSplitting,
      chunkFileNames: '[name].js',
      entryFileNames: '[name].js',
      minifyInternalExports: false,
    })
  })

  it('preserves explicit rolldown tsconfig options', () => {
    const explicitTsconfig = '/workspace/custom-tsconfig.json'
    const result = mergeMiniprogramForTsconfig('/project', {
      build: {
        rolldownOptions: {
          tsconfig: explicitTsconfig,
        },
      },
    })

    expect((result.build as any)?.rolldownOptions?.tsconfig).toBe(explicitTsconfig)
    expect(result.tsconfig).toBe(explicitTsconfig)
  })

  it('preserves Vite tsconfig precedence when both levels are explicit', () => {
    const result = mergeMiniprogramForTsconfig('/project', {
      tsconfig: '/workspace/vite-tsconfig.json',
      build: { rolldownOptions: { tsconfig: '/workspace/rolldown-tsconfig.json' } },
    })

    expect(result.tsconfig).toBe('/workspace/vite-tsconfig.json')
    expect(result.build?.rolldownOptions?.tsconfig).toBe('/workspace/rolldown-tsconfig.json')
  })

  it('preserves deprecated resolve tsconfig filename for user compatibility', () => {
    const explicitTsconfig = '/workspace/resolve-tsconfig.json'
    const result = mergeMiniprogramForTsconfig('/project', {
      build: {
        rolldownOptions: {
          resolve: {
            tsconfigFilename: explicitTsconfig,
          },
        },
      },
    })

    expect((result.build as any)?.rolldownOptions?.tsconfig).toBeUndefined()
    expect((result.build as any)?.rolldownOptions?.resolve?.tsconfigFilename).toBe(explicitTsconfig)
    expect(result.tsconfig).toBe(explicitTsconfig)
  })

  it('builds development watch with plugin root inside src and default dist exclusion', () => {
    const result = mergeMiniprogram(
      {
        ctx: {
          configService: {
            platform: 'tt',
          },
        } as any,
        subPackageMeta: undefined,
        config: {
          weapp: {
            pluginRoot: 'src/plugin',
          },
        } as any,
        cwd: '/project',
        srcRoot: 'src',
        configFileDependencies: [],
        packageJson: undefined,
        isDev: true,
        applyRuntimePlatform: vi.fn(),
        injectBuiltinAliases: vi.fn(),
        getDefineImportMetaEnv: () => ({}),
        setOptions: vi.fn(),
        oxcRolldownPlugin: undefined,
      },
      undefined,
    )

    expect(result.build?.watch?.include).toEqual([
      '**',
      '/project/src/**',
      '/project/src/plugin/**',
    ])
    expect(result.build?.watch?.exclude).toContain('/project/dist/**')
    expect(result.build?.modulePreload).toBe(false)
  })

  it('preserves explicit dev watch options', () => {
    const result = mergeMiniprogram(
      {
        ctx: {
          configService: {
            platform: 'weapp',
          },
        } as any,
        subPackageMeta: undefined,
        config: {
          build: {
            watch: {
              buildDelay: 500,
              include: ['/workspace/packages/ui/**'],
              watcher: {
                useDebounce: false,
              },
            },
          },
        } as any,
        cwd: '/project',
        srcRoot: 'src',
        configFileDependencies: ['/project/vite.config.mts'],
        packageJson: undefined,
        isDev: true,
        applyRuntimePlatform: vi.fn(),
        injectBuiltinAliases: vi.fn(),
        getDefineImportMetaEnv: () => ({}),
        setOptions: vi.fn(),
        oxcRolldownPlugin: undefined,
      },
      undefined,
    )

    expect(result.build?.watch?.buildDelay).toBe(500)
    expect(result.build?.watch?.watcher?.useDebounce).toBe(false)
    expect(result.build?.watch?.include).toEqual([
      '/workspace/packages/ui/**',
      '/project/vite.config.mts',
    ])
  })

  it('builds production inline config and sets current subpackage root', () => {
    const setOptions = vi.fn()
    const applyRuntimePlatform = vi.fn()
    const injectBuiltinAliases = vi.fn()

    const result = mergeMiniprogram(
      {
        ctx: {
          configService: {
            platform: 'tt',
          },
        } as any,
        subPackageMeta: {
          subPackage: {
            root: 'packageA',
          },
        } as any,
        config: {} as any,
        cwd: '/project',
        srcRoot: 'src',
        packageJson: {
          dependencies: {
            vue: '^3.0.0',
          },
        },
        isDev: false,
        applyRuntimePlatform,
        injectBuiltinAliases,
        getDefineImportMetaEnv: () => ({
          __PROD__: true,
        }),
        setOptions,
        oxcRolldownPlugin: undefined,
      },
      {
        build: {
          rollupOptions: {
            input: 'src/main.ts',
          },
        },
      } as any,
    )

    expect(applyRuntimePlatform).toHaveBeenCalledWith('miniprogram')
    expect(result.mode).toBe('production')
    expect(result.root).toBe('/project')
    expect(result.weappVite).toEqual({
      name: 'weapp-vite',
      runtime: 'miniprogram',
      platform: 'tt',
    })
    expect(result.logLevel).toBe('warn')
    expect(result.define).toMatchObject({
      __PROD__: true,
      __VITE_IS_MODERN__: 'false',
    })
    expect(result.build?.minify).toBe(false)
    expect(result.build?.emptyOutDir).toBe(false)
    expect(result.build?.modulePreload).toBe(false)
    expect((result.build as any).rollupOptions).toBeUndefined()
    expect(arrangePluginsMock).toHaveBeenCalled()
    expect(injectBuiltinAliases).toHaveBeenCalledWith(result)
    expect(setOptions).toHaveBeenCalledWith({
      currentSubPackageRoot: 'packageA',
    })
  })

  it('removes user build.watch from production inline config', () => {
    const result = mergeMiniprogram(
      {
        ctx: {
          configService: {
            platform: 'weapp',
          },
        } as any,
        subPackageMeta: undefined,
        config: {
          build: {
            watch: {
              include: ['/workspace/packages/ui/**'],
            },
          },
        } as any,
        cwd: '/project',
        srcRoot: 'src',
        packageJson: undefined,
        isDev: false,
        applyRuntimePlatform: vi.fn(),
        injectBuiltinAliases: vi.fn(),
        getDefineImportMetaEnv: () => ({}),
        setOptions: vi.fn(),
        oxcRolldownPlugin: undefined,
      },
      undefined,
    )

    expect(result.build?.watch).toBeUndefined()
  })

  it('externalizes explicit npm build candidates and matching builtin alias paths', () => {
    resolveBuiltinPackageAliasesMock.mockReturnValue([
      {
        find: 'wevu',
        replacement: '/project/node_modules/wevu/dist/index.mjs',
      },
      {
        find: 'wevu/router',
        replacement: '/project/node_modules/wevu/dist/router.mjs',
      },
      {
        find: 'wevu/internal-reactivity',
        replacement: '/project/node_modules/wevu/dist/internal-reactivity.mjs',
      },
      {
        find: 'wevu/internal-template',
        replacement: '/project/node_modules/wevu/dist/internal-template.mjs',
      },
      {
        find: '@vant/weapp',
        replacement: '/project/node_modules/@vant/weapp/dist/index.js',
      },
    ])

    const result = mergeMiniprogram(
      {
        ctx: {
          configService: {
            cwd: '/project',
            weappViteConfig: {
              npm: {
                include: ['wevu'],
              },
            },
          },
        } as any,
        subPackageMeta: undefined,
        config: {} as any,
        cwd: '/project',
        srcRoot: 'src',
        packageJson: {
          dependencies: {
            dayjs: '^1.0.0',
          },
          devDependencies: {
            'wevu': '^1.0.0',
            '@vant/weapp': '^1.11.6',
          },
        } as any,
        isDev: false,
        applyRuntimePlatform: vi.fn(),
        injectBuiltinAliases: vi.fn(),
        getDefineImportMetaEnv: () => ({}),
        setOptions: vi.fn(),
        oxcRolldownPlugin: undefined,
      },
      undefined,
    )

    const external = ((result.build as any)?.rolldownOptions?.external ?? []) as RegExp[]

    expect(external.some(pattern => pattern.test('wevu'))).toBe(true)
    expect(external.some(pattern => pattern.test('wevu/router'))).toBe(true)
    expect(external.some(pattern => pattern.test('wevu/internal-reactivity'))).toBe(true)
    expect(external.some(pattern => pattern.test('wevu/internal-template'))).toBe(true)
    expect(external.some(pattern => pattern.test('/project/node_modules/wevu/dist/index.mjs'))).toBe(true)
    expect(external.some(pattern => pattern.test('/project/node_modules/wevu/dist/router.mjs'))).toBe(true)
    expect(external.some(pattern => pattern.test('/project/node_modules/wevu/dist/internal-reactivity.mjs'))).toBe(true)
    expect(external.some(pattern => pattern.test('/project/node_modules/wevu/dist/internal-template.mjs'))).toBe(true)
    expect(external.some(pattern => pattern.test('@vant/weapp'))).toBe(false)
    expect(external.some(pattern => pattern.test('/project/node_modules/@vant/weapp/dist/index.js'))).toBe(false)
  })

  it('resolves builtin alias externals with the configured wevu runtime mode', () => {
    resolveBuiltinPackageAliasesMock.mockReturnValue([
      {
        find: 'wevu',
        replacement: '/project/node_modules/wevu/dist/dev/index.mjs',
      },
    ])

    const result = mergeMiniprogram(
      {
        ctx: {
          configService: {
            cwd: '/project',
            weappViteConfig: {
              npm: {
                include: ['wevu'],
              },
            },
          },
        } as any,
        subPackageMeta: undefined,
        config: {
          weapp: {
            wevu: {
              runtime: 'dev',
            },
          },
        } as any,
        cwd: '/project',
        srcRoot: 'src',
        packageJson: {
          dependencies: {
            wevu: '^1.0.0',
          },
        } as any,
        isDev: false,
        applyRuntimePlatform: vi.fn(),
        injectBuiltinAliases: vi.fn(),
        getDefineImportMetaEnv: () => ({}),
        setOptions: vi.fn(),
        oxcRolldownPlugin: undefined,
      },
      undefined,
    )

    const external = ((result.build as any)?.rolldownOptions?.external ?? []) as RegExp[]

    expect(resolveBuiltinPackageAliasesMock).toHaveBeenCalledWith({
      cwd: '/project',
      isDev: false,
      wevuRuntime: 'dev',
    })
    expect(external.some(pattern => pattern.test('/project/node_modules/wevu/dist/dev/index.mjs'))).toBe(true)
  })

  it('does not externalize ordinary dependencies in explicit mode when they are not npm build candidates', () => {
    resolveBuiltinPackageAliasesMock.mockReturnValue([
      {
        find: 'wevu',
        replacement: '/project/node_modules/wevu/dist/index.mjs',
      },
    ])

    const result = mergeMiniprogram(
      {
        ctx: {
          configService: {
            cwd: '/project',
            weappViteConfig: {},
          },
        } as any,
        subPackageMeta: undefined,
        config: {} as any,
        cwd: '/project',
        srcRoot: 'src',
        packageJson: {
          dependencies: {
            wevu: '^1.0.0',
          },
          devDependencies: {
            dayjs: '^1.0.0',
          },
        } as any,
        isDev: false,
        applyRuntimePlatform: vi.fn(),
        injectBuiltinAliases: vi.fn(),
        getDefineImportMetaEnv: () => ({}),
        setOptions: vi.fn(),
        oxcRolldownPlugin: undefined,
      },
      undefined,
    )

    expect(((result.build as any)?.rolldownOptions?.external ?? [])).toEqual([])
  })

  it('externalizes root dependencies in legacy mode', () => {
    resolveBuiltinPackageAliasesMock.mockReturnValue([
      {
        find: 'wevu',
        replacement: '/project/node_modules/wevu/dist/index.mjs',
      },
    ])

    const result = mergeMiniprogram(
      {
        ctx: {
          configService: {
            cwd: '/project',
            weappViteConfig: {
              npm: {
                strategy: 'legacy',
              },
            },
          },
        } as any,
        subPackageMeta: undefined,
        config: {} as any,
        cwd: '/project',
        srcRoot: 'src',
        packageJson: {
          dependencies: {
            wevu: '^1.0.0',
          },
        } as any,
        isDev: false,
        applyRuntimePlatform: vi.fn(),
        injectBuiltinAliases: vi.fn(),
        getDefineImportMetaEnv: () => ({}),
        setOptions: vi.fn(),
        oxcRolldownPlugin: undefined,
      },
      undefined,
    )

    const external = ((result.build as any)?.rolldownOptions?.external ?? []) as RegExp[]
    expect(external.some(pattern => pattern.test('wevu'))).toBe(true)
    expect(external.some(pattern => pattern.test('/project/node_modules/wevu/dist/index.mjs'))).toBe(true)
  })

  it('keeps user externals alongside npm dependency externals', () => {
    const result = mergeMiniprogram(
      {
        ctx: {
          configService: {
            cwd: '/project',
            weappViteConfig: { npm: { strategy: 'legacy' } },
          },
        } as any,
        subPackageMeta: undefined,
        config: {
          build: {
            rolldownOptions: {
              external: [/^echarts(?:\/.*)?$/],
            },
          },
        } as any,
        cwd: '/project',
        srcRoot: 'src',
        packageJson: { dependencies: { wevu: '^1.0.0' } },
        isDev: false,
        applyRuntimePlatform: vi.fn(),
        injectBuiltinAliases: vi.fn(),
        getDefineImportMetaEnv: () => ({}),
        setOptions: vi.fn(),
        oxcRolldownPlugin: undefined,
      },
      undefined,
    )

    const external = result.build?.rolldownOptions?.external as (string | RegExp)[]

    expect(external.some(pattern => typeof pattern === 'string' && pattern === 'echarts')).toBe(false)
    expect(external.some(pattern => pattern instanceof RegExp && pattern.test('echarts/core'))).toBe(true)
    expect(external.some(pattern => pattern instanceof RegExp && pattern.test('wevu'))).toBe(true)
  })

  it('composes user external callbacks with npm dependency externals', () => {
    const result = mergeMiniprogram(
      {
        ctx: {
          configService: {
            cwd: '/project',
            weappViteConfig: { npm: { strategy: 'legacy' } },
          },
        } as any,
        subPackageMeta: undefined,
        config: {
          build: {
            rolldownOptions: {
              external: (id: string) => id === 'custom-runtime',
            },
          },
        } as any,
        cwd: '/project',
        srcRoot: 'src',
        packageJson: { dependencies: { wevu: '^1.0.0' } },
        isDev: false,
        applyRuntimePlatform: vi.fn(),
        injectBuiltinAliases: vi.fn(),
        getDefineImportMetaEnv: () => ({}),
        setOptions: vi.fn(),
        oxcRolldownPlugin: undefined,
      },
      undefined,
    )

    const external = result.build?.rolldownOptions?.external as (id: string) => boolean

    expect(external('custom-runtime')).toBe(true)
    expect(external('wevu')).toBe(true)
    expect(external('bundled-module')).toBe(false)
  })

  it('keeps user-defined modulePreload when explicitly configured', () => {
    const result = mergeMiniprogram(
      {
        ctx: {} as any,
        subPackageMeta: undefined,
        config: {
          build: {
            modulePreload: {
              polyfill: true,
            },
          },
        } as any,
        cwd: '/project',
        srcRoot: 'src',
        packageJson: undefined,
        isDev: false,
        applyRuntimePlatform: vi.fn(),
        injectBuiltinAliases: vi.fn(),
        getDefineImportMetaEnv: () => ({}),
        setOptions: vi.fn(),
        oxcRolldownPlugin: undefined,
      },
      undefined,
    )

    expect(result.build?.modulePreload).toEqual({
      polyfill: true,
    })
  })

  it('forces __VITE_IS_MODERN__ to false in miniprogram runtime', () => {
    const result = mergeMiniprogram(
      {
        ctx: {} as any,
        subPackageMeta: undefined,
        config: {
          define: {
            __VITE_IS_MODERN__: 'true',
          },
        } as any,
        cwd: '/project',
        srcRoot: 'src',
        packageJson: undefined,
        isDev: false,
        applyRuntimePlatform: vi.fn(),
        injectBuiltinAliases: vi.fn(),
        getDefineImportMetaEnv: () => ({
          __PROD__: true,
        }),
        setOptions: vi.fn(),
        oxcRolldownPlugin: undefined,
      },
      undefined,
    )

    expect(result.define).toMatchObject({
      __PROD__: true,
      __VITE_IS_MODERN__: 'false',
    })
  })
})
