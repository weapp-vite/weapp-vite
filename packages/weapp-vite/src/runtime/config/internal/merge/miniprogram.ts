import type { RolldownPluginOption } from 'rolldown'
import type { InlineConfig, Logger } from 'vite'
import type { MutableCompilerContext } from '../../../../context'
import type { WeappVitePlatform } from '../../../../runtimeTarget'
import type { SubPackageMetaValue } from '../../../../types'
import { existsSync, readFileSync } from 'node:fs'
import { WEAPP_VITE_REACT_RENDERER_DEFINE } from '@weapp-core/constants'
import { defu } from '@weapp-core/shared'
import { parse as parseJson } from 'comment-json'
import path from 'pathe'
import { createLogger } from 'vite'
import { defaultExcluded } from '../../../../defaults'
import { applyWeappViteHostMeta } from '../../../../pluginHost'
import { resolveBuildScope } from '../../../buildScope'
import { resolveNpmBuildCandidateDependenciesSync } from '../../../npmPlugin/service'
import { withNpmPackageFacts } from '../../../npmPlugin/service/dependencies'
import { resolveBuiltinPackageAliases } from '../../../packageAliases'
import { normalizePreserveModulesRolldownOptions } from '../../../preserveModules'
import { assertDevOutputDirectory, resolvePollingWatchOptions } from '../../../watch/options'
import { stripRollupOptions } from './inline'
import { arrangePlugins, normalizePluginOptions } from './plugins'

const PACKAGE_NAME_REGEX = /[-/\\^$*+?.()|[\]{}]/g
const PATH_SEPARATOR_SPLIT_REGEX = /[/\\]+/
const pollingFields = new Set(['usePolling', 'interval', 'binaryInterval', 'pollingInterval', 'pollingBinaryInterval', 'backend'])
type WatchIncludePattern = string | RegExp

function escapeRegex(value: string) {
  return value.replace(PACKAGE_NAME_REGEX, '\\$&')
}

function createAbsolutePathPattern(value: string) {
  return value
    .split(PATH_SEPARATOR_SPLIT_REGEX)
    .map(segment => escapeRegex(segment))
    .join('[/\\\\]+')
}

function externalizes(option: unknown, id: string, importer?: string, isResolved?: boolean): unknown {
  if (typeof option === 'function') {
    return option(id, importer, isResolved)
  }

  const patterns = Array.isArray(option) ? option : [option]
  for (const pattern of patterns) {
    if (typeof pattern === 'string' && pattern === id) {
      return true
    }
    if (pattern instanceof RegExp) {
      pattern.lastIndex = 0
      if (pattern.test(id)) {
        return true
      }
    }
  }
  return false
}

function mergeExternalOptions(userExternal: unknown, runtimeExternal: unknown): unknown {
  if (typeof userExternal !== 'function' && typeof runtimeExternal !== 'function') {
    const userPatterns = userExternal == null ? [] : Array.isArray(userExternal) ? userExternal : [userExternal]
    const runtimePatterns = runtimeExternal == null ? [] : Array.isArray(runtimeExternal) ? runtimeExternal : [runtimeExternal]
    return [...userPatterns, ...runtimePatterns]
  }

  return (id: string, importer?: string, isResolved?: boolean) => {
    const userResult = externalizes(userExternal, id, importer, isResolved)
    if (userResult) {
      return userResult
    }
    return externalizes(runtimeExternal, id, importer, isResolved)
  }
}

function hasTsconfigReference(tsconfig: string, target: string) {
  if (!existsSync(tsconfig)) {
    return false
  }

  try {
    const parsed = parseJson(readFileSync(tsconfig, 'utf8'), undefined, true) as { references?: unknown }
    const references = Array.isArray(parsed.references) ? parsed.references : []
    const tsconfigDir = path.dirname(tsconfig)
    return references.some((reference) => {
      if (!reference || typeof reference !== 'object' || typeof (reference as { path?: unknown }).path !== 'string') {
        return false
      }

      return path.resolve(tsconfigDir, (reference as { path: string }).path) === target
    })
  }
  catch {
    return false
  }
}

function resolveDefaultRolldownTsconfig(cwd: string, configFilePath?: string) {
  const configRoot = configFilePath ? path.dirname(configFilePath) : undefined
  const projectRoot = configRoot && existsSync(path.resolve(configRoot, '.weapp-vite/tsconfig.app.json'))
    ? configRoot
    : cwd
  const appTsconfig = path.resolve(projectRoot, '.weapp-vite/tsconfig.app.json')
  const rootTsconfig = path.resolve(projectRoot, 'tsconfig.json')
  if (existsSync(appTsconfig)) {
    return appTsconfig
  }

  if (hasTsconfigReference(rootTsconfig, appTsconfig)) {
    return appTsconfig
  }

  if (existsSync(rootTsconfig)) {
    return rootTsconfig
  }

  return undefined
}

function normalizeInlineConfigAfterDefu(
  inline: InlineConfig,
  options: {
    cwd: string
    configFilePath?: string
    ctx: MutableCompilerContext
    platform: WeappVitePlatform | undefined
    rolldownOptions: Record<string, unknown>
    subPackageMeta: SubPackageMetaValue | undefined
  },
) {
  const { cwd, configFilePath, ctx, platform, rolldownOptions, subPackageMeta } = options
  const build = inline.build ?? (inline.build = {})
  const userRolldownOptions = build.rolldownOptions as Record<string, any> | undefined
  const mergedRolldownOptions: Record<string, any> = {
    ...(userRolldownOptions ?? {}),
    ...rolldownOptions,
    external: mergeExternalOptions(userRolldownOptions?.external, rolldownOptions.external),
    // defu 已合入内置插件；保留降级和用户插件，并去掉重复的同实例插件。
    plugins: [...new Set(normalizePluginOptions(userRolldownOptions?.plugins ?? rolldownOptions.plugins))],
    output: {
      ...(rolldownOptions.output as Record<string, unknown> | undefined),
      ...(userRolldownOptions?.output ?? {}),
    },
  }
  if (ctx.configService) {
    normalizePreserveModulesRolldownOptions(ctx.configService, mergedRolldownOptions)
  }
  // Vite 8.4 优先使用顶层 tsconfig；显式的底层路径也必须用于转换和解析。
  if (inline.tsconfig === undefined) {
    const explicitTsconfig = mergedRolldownOptions.tsconfig ?? mergedRolldownOptions.resolve?.tsconfigFilename
    if (typeof explicitTsconfig === 'string') {
      inline.tsconfig = explicitTsconfig
    }
  }
  const defaultTsconfig = resolveDefaultRolldownTsconfig(cwd, configFilePath)
  const resolveOptions = mergedRolldownOptions.resolve as Record<string, unknown> | undefined
  if (defaultTsconfig) {
    if (!Object.prototype.hasOwnProperty.call(mergedRolldownOptions, 'tsconfig')) {
      mergedRolldownOptions.tsconfig = configFilePath && !resolveOptions?.tsconfigFilename
        ? false
        : defaultTsconfig
    }
  }
  else if (
    !Object.prototype.hasOwnProperty.call(mergedRolldownOptions, 'tsconfig')
    && !resolveOptions?.tsconfigFilename
  ) {
    // 禁止 Rolldown 沿依赖路径向上探测 workspace 根 tsconfig，避免加载无关项目引用。
    mergedRolldownOptions.tsconfig = false
  }
  build.rolldownOptions = mergedRolldownOptions
  inline.define = {
    ...(inline.define ?? {}),
    __VITE_IS_MODERN__: 'false',
  }
  applyWeappViteHostMeta(inline, 'miniprogram', platform)
  stripRollupOptions(inline)
  arrangePlugins(inline, ctx, subPackageMeta)
}

function resolveReactRendererDefine(ctx: MutableCompilerContext) {
  const platform = ctx.configService?.platform
  if (ctx.configService?.weappViteConfig?.wevu?.renderer === 'native-dom' && platform !== 'tt') {
    throw new Error(`[wevu] renderer: 'native-dom' 仅支持 tt 平台，当前目标为 ${platform ?? 'unknown'}`)
  }
  const react = ctx.configService?.weappViteConfig?.react
  const mode = typeof react === 'object' && react ? react.renderer ?? 'legacy' : 'legacy'
  if (mode === 'native-dom' && platform !== 'tt') {
    throw new Error(`[react] renderer: 'native-dom' 仅支持 tt 平台，当前目标为 ${platform ?? 'unknown'}`)
  }
  return JSON.stringify({ mode, platform })
}

interface MergeMiniprogramOptions {
  ctx: MutableCompilerContext
  subPackageMeta: SubPackageMetaValue | undefined
  config: InlineConfig
  cwd: string
  srcRoot: string
  mpDistRoot?: string
  configFileDependencies?: string[]
  configFilePath?: string
  packageJson: { dependencies?: Record<string, string> } | undefined
  isDev: boolean
  applyRuntimePlatform: (runtime: 'miniprogram' | 'web') => void
  injectBuiltinAliases: (config: InlineConfig) => void
  resolveBuiltinAliases?: typeof resolveBuiltinPackageAliases
  getDefineImportMetaEnv: () => Record<string, any>
  setOptions: (current: { currentSubPackageRoot?: string }) => void
  oxcRolldownPlugin: RolldownPluginOption<any> | undefined
}

export function resolveMiniprogramWatchInclude(options: {
  cwd: string
  srcRoot: string
  pluginRoot?: string
  buildScope?: ReturnType<typeof resolveBuildScope>
  userInclude?: WatchIncludePattern | WatchIncludePattern[]
  configFileDependencies?: string[]
}) {
  const srcRoot = path.join(options.cwd, options.srcRoot)
  const userInclude = Array.isArray(options.userInclude)
    ? options.userInclude
    : options.userInclude
      ? [options.userInclude]
      : []
  const startupWatchInclude: WatchIncludePattern[] = options.buildScope?.enabled
    ? [
        ...options.buildScope.includeMainPackage ? [path.join(srcRoot, 'pages', '**')] : [],
        ...options.buildScope.subPackageRoots.map(root => path.join(srcRoot, root, '**')),
      ]
    : [
        path.join(srcRoot, '**'),
      ]
  const watchInclude: WatchIncludePattern[] = userInclude.length
    ? []
    : [
        // Rolldown 的 include 会过滤已发现的依赖图模块。保留一个全量兜底，
        // 避免 link / monorepo 中 srcRoot 外部模块通过 addWatchFile 进入图后被过滤。
        '**',
        ...startupWatchInclude,
      ]

  if (!userInclude.length && options.pluginRoot) {
    const absolutePluginRoot = path.resolve(options.cwd, options.pluginRoot)
    const relativeToSrc = path.relative(
      path.resolve(options.cwd, options.srcRoot),
      absolutePluginRoot,
    )
    const pluginPatternBase = relativeToSrc.startsWith('..')
      ? absolutePluginRoot
      : path.join(options.cwd, options.srcRoot, relativeToSrc)

    watchInclude.push(path.join(pluginPatternBase, '**'))
  }

  for (const dependency of options.configFileDependencies ?? []) {
    watchInclude.push(dependency)
  }

  const include = [...userInclude, ...watchInclude]
  const seen = new Set<string>()
  return include.filter((item) => {
    if (typeof item !== 'string') {
      return true
    }
    if (seen.has(item)) {
      return false
    }
    seen.add(item)
    return true
  })
}

function mergeWithPackageFacts(options: MergeMiniprogramOptions, ...configs: Partial<InlineConfig | undefined>[]) {
  const {
    ctx,
    subPackageMeta,
    config,
    cwd,
    srcRoot,
    mpDistRoot,
    configFileDependencies = [],
    configFilePath,
    packageJson,
    isDev,
    applyRuntimePlatform,
    injectBuiltinAliases,
    resolveBuiltinAliases = resolveBuiltinPackageAliases,
    getDefineImportMetaEnv,
    setOptions,
    oxcRolldownPlugin,
  } = options
  const platform = ctx.configService?.platform

  applyRuntimePlatform('miniprogram')

  const createMiniprogramCustomLogger = (): Logger => {
    return createLogger('warn')
  }

  const external: (string | RegExp)[] = []
  const npmBuildCandidates = packageJson
    ? resolveNpmBuildCandidateDependenciesSync(ctx, packageJson)
    : []
  if (npmBuildCandidates.length > 0) {
    const builtinAliases = resolveBuiltinAliases({
      cwd,
      isDev,
      wevuRuntime: config.weapp?.wevu?.runtime,
    })
    external.push(
      ...npmBuildCandidates.map((pkg) => {
        return new RegExp(`^${escapeRegex(pkg)}(\\/|$)`)
      }),
      ...builtinAliases
        .filter(({ find }) => {
          return npmBuildCandidates.some(dep => find === dep || find.startsWith(`${dep}/`))
        })
        .map(({ replacement }) => {
          return new RegExp(`^${createAbsolutePathPattern(replacement)}(?:\\?.*)?$`)
        }),
    )
  }

  const rolldownOptions = {
    external,
    plugins: oxcRolldownPlugin ? [oxcRolldownPlugin] : undefined,
  }

  const miniprogramDefines = {
    ...getDefineImportMetaEnv(),
    ...(ctx.configService?.platform === 'tt' && ['auto', 'native-dom'].includes(ctx.configService?.weappViteConfig?.wevu?.renderer ?? 'legacy')
      ? { __VUE_OPTIONS_API__: 'false', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' }
      : {}),
    [WEAPP_VITE_REACT_RENDERER_DEFINE]: resolveReactRendererDefine(ctx),
    // Vite 动态导入预加载 helper 依赖该标记，miniprogram 构建需稳定替换为 false。
    __VITE_IS_MODERN__: 'false',
  }

  if (isDev) {
    const hmrWatchBuildDelay = 10
    const userBuildWatch = config.build?.watch ?? configs.find(config => config?.build?.watch)?.build?.watch
    const userExclude = Array.isArray(userBuildWatch?.exclude)
      ? userBuildWatch.exclude
      : userBuildWatch?.exclude
        ? [userBuildWatch.exclude]
        : []
    const watchInclude = resolveMiniprogramWatchInclude({
      cwd,
      srcRoot,
      pluginRoot: config.weapp?.pluginRoot,
      buildScope: resolveBuildScope(config.weapp?.buildScope),
      configFileDependencies,
    })

    const inline = defu<InlineConfig, (InlineConfig | undefined)[]>(
      config,
      ...configs,
      {
        root: cwd,
        mode: 'development',
        customLogger: createMiniprogramCustomLogger(),
        define: miniprogramDefines,
        build: {
          modulePreload: false,
          watch: {
            buildDelay: hmrWatchBuildDelay,
            ...(typeof userBuildWatch === 'object' && userBuildWatch
              ? userBuildWatch
              : {}),
            exclude: [
              ...userExclude,
              ...defaultExcluded,
              path.join(path.resolve(cwd, mpDistRoot || 'dist'), '**'),
            ],
            include: watchInclude,
          },
          minify: false,
          emptyOutDir: false,
          // @ts-ignore
          rolldownOptions: {
            ...rolldownOptions,
          },
          sourcemap: false,
        },
      },
    )
    assertDevOutputDirectory(cwd, mpDistRoot || 'dist')
    if (inline.build?.outDir) {
      assertDevOutputDirectory(inline.root ?? cwd, inline.build.outDir)
    }
    const unsupported = Object.keys(userBuildWatch?.chokidar ?? {}).filter(key => !pollingFields.has(key))
    if (unsupported.length) {
      inline.customLogger!.warn(`[weapp-vite] build.watch.chokidar 的字段 ${unsupported.join('、')} 将被忽略：Vite/Rolldown 的 build.watch 仅转发轮询参数，请改用 server.watch 或 build.watch.exclude。`)
    }
    inline.build!.watch!.include = resolveMiniprogramWatchInclude({
      cwd,
      srcRoot,
      pluginRoot: config.weapp?.pluginRoot,
      buildScope: resolveBuildScope(config.weapp?.buildScope),
      userInclude: userBuildWatch?.include,
      configFileDependencies,
    })
    const pollingWatch = resolvePollingWatchOptions({ inlineConfig: inline })
    if (pollingWatch.usePolling !== undefined || pollingWatch.interval !== undefined) {
      inline.build!.watch!.chokidar = {
        ...inline.build!.watch!.chokidar,
        ...(pollingWatch.usePolling !== undefined ? { usePolling: pollingWatch.usePolling } : {}),
        ...(pollingWatch.interval !== undefined ? { interval: pollingWatch.interval } : {}),
      }
    }
    if (inline.server?.watch !== null
      && (pollingWatch.usePolling !== undefined || pollingWatch.interval !== undefined || pollingWatch.binaryInterval !== undefined)) {
      inline.server = {
        ...inline.server,
        watch: {
          ...inline.server?.watch,
          ...pollingWatch,
        },
      }
    }
    normalizeInlineConfigAfterDefu(inline, {
      cwd,
      configFilePath,
      ctx,
      platform,
      rolldownOptions,
      subPackageMeta,
    })
    injectBuiltinAliases(inline)
    return inline
  }

  const inlineConfig = defu<InlineConfig, (InlineConfig | undefined)[]>(
    config,
    ...configs,
    {
      root: cwd,
      mode: 'production',
      define: miniprogramDefines,
      build: {
        modulePreload: false,
        minify: false,
        emptyOutDir: false,
        // @ts-ignore
        rolldownOptions: {
          ...rolldownOptions,
        },
      },
    },
  )
  if (inlineConfig.build) {
    delete inlineConfig.build.watch
  }
  normalizeInlineConfigAfterDefu(inlineConfig, {
    cwd,
    configFilePath,
    ctx,
    platform,
    rolldownOptions,
    subPackageMeta,
  })
  inlineConfig.logLevel = 'warn'
  injectBuiltinAliases(inlineConfig)

  const currentRoot = subPackageMeta?.subPackage.root
  setOptions({
    currentSubPackageRoot: currentRoot,
  })

  return inlineConfig
}

export function mergeMiniprogram(options: MergeMiniprogramOptions, ...configs: Partial<InlineConfig | undefined>[]) {
  return withNpmPackageFacts(() => mergeWithPackageFacts(options, ...configs))
}
