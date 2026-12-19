import type { HotUpdateOptions, InlineConfig, Plugin, ResolvedConfig, ViteDevServer } from 'vite'
import type { CompilerContext, MutableCompilerContext } from '../context'
import type { NativeWatchCreate } from '../runtime/watch/nativeWatch'
import type { HmrProfileSourceEvent } from '../utils/hmrProfile/provenance'
import { existsSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { createLogger, createServer, transformWithOxc } from 'vite'
import { readAndParseSfc } from 'wevu/compiler'
import {
  AUTO_ROUTES_ID,
  resolveAutoRoutesVirtualId,
  VIRTUAL_MODULE_ID,
  WEVU_AUTO_ROUTES_MODULE_ID,
  WEVU_AUTO_ROUTES_RESOLVED_MODULE_ID,
  WEVU_AUTO_ROUTES_VIRTUAL_MODULE_ID,
} from '../plugins/autoRoutes.shared'
import { createPackageImportsQueryPlugin } from '../plugins/packageImports'
import { getHmrRuntimeSession } from '../runtime/hmrRuntimeSession'
import { resolveNpmBuildCandidateDependenciesSync } from '../runtime/npmPlugin/service/dependencies'
import { createBuildWatchFilter } from '../runtime/watch/buildWatch'
import { addHostWatchTargets, createViteWatchBridge, createWatchTargetRawObserver, isHostWatchEventInScope } from '../runtime/watch/nativeWatch'
import { createDevConfigWatchFiles, createDevWatchIgnored, isDevConfigWatchFile, resolvePollingWatchOptions } from '../runtime/watch/options'
import { createViteInputRegistration } from '../runtime/watch/viteRegistration'
import { deduplicateCleanupErrors } from '../runtime/watcher/cleanupErrors'
import { isPathInside } from '../utils/path'
import { withRealpathScope } from '../utils/realpathScope'
import { isCSSRequest } from '../utils/regexp'
import { bindWxmlDependencyWatch, ownsExternalWxmlWatch } from '../wxml/processing/watch'
import { appendNativeAsyncImports } from './asyncDependencies'
import { connectDevModuleGraphHost } from './host'
import { createLogicalEntryModuleCode, createSidecarModuleCode } from './logicalEntry'
import { createProfileOutputMatcher } from './profileOutput'
import {
  createSidecarSourceSpecifier,
  parseLogicalEntryId,
  parseSidecarModuleId,
  parseSidecarSourceMetadata,
  parseSidecarSourceRequest,
  resolveVirtualModuleId,
} from './protocol'
import { collectResolverPlugins } from './resolverPlugins'
import { getDevModuleGraphSourceObservation } from './sourceObservation'
import { normalizeSourceId } from './traversal'

const DEV_EXTERNAL_PREFIX = '\0weapp-vite:module-graph-external:'

type DevModuleGraphCompilerContext = Pick<CompilerContext, 'moduleGraphService' | 'runtimeState'>
  & Pick<MutableCompilerContext, 'configService'>
  & Partial<Pick<CompilerContext, 'autoRoutesService'>>

export interface DevModuleGraphProvider {
  close: () => Promise<void>
  /** 补充根外输入目标，由宿主 Vite watcher 原生接管。 */
  addWatchTargets?: (targets: string[]) => void
  /** 订阅宿主 watcher 未经 module-graph hotUpdate 交付的新建输入。 */
  subscribeNewInputs?: (listener: (change: NativeWatchCreate) => void) => () => void
  /** 等待目标内现存输入已由宿主 watcher 登记；用于替代私有 sidecar 的就绪屏障。 */
  createInputRegistration?: (roots: string[]) => ReturnType<typeof createViteInputRegistration>
}

export interface DevModuleGraphChange {
  event: HotUpdateOptions['type']
  file: string
  sourceEvent?: HmrProfileSourceEvent
}

export interface DevModuleGraphObservedChange extends DevModuleGraphChange {
  settleSourceRead?: (source: string) => DevModuleGraphChange
}

export type DevModuleGraphObserver = (change: DevModuleGraphChange) => DevModuleGraphObservedChange

async function transformVueSource(code: string, id: string, config?: ResolvedConfig) {
  const { descriptor, errors } = await readAndParseSfc(id, { source: code })
  if (errors.length) {
    throw errors[0]
  }
  const blocks = [descriptor.script, descriptor.scriptSetup].filter(block => block?.content || block?.src)
  const source = blocks.map(block => block!.src
    ? `import ${JSON.stringify(block!.src)};`
    : block!.content).join('\n') || 'export default {}'
  const lang = blocks.some(block => block?.lang === 'tsx')
    ? 'tsx'
    : blocks.some(block => block?.lang === 'ts') ? 'ts' : 'js'
  return await transformWithOxc(source, id, {
    lang,
    sourcemap: false,
    target: 'esnext',
    tsconfig: false,
    // 模板使用的值导入在脚本中可能没有引用，仍然属于真实依赖图。
    typescript: { onlyRemoveTypeImports: true },
  }, undefined, config)
}

async function isExternalRequest(
  source: string,
  importer: string | undefined,
  config: InlineConfig,
) {
  const buildOptions = config.build as (NonNullable<InlineConfig['build']> & {
    rolldownOptions?: { external?: unknown }
  }) | undefined
  const external = buildOptions?.rolldownOptions?.external
    ?? buildOptions?.rollupOptions?.external
  if (typeof external === 'function') {
    return await external(source, importer, false)
  }
  const patterns = Array.isArray(external) ? external : external ? [external] : []
  return patterns.some((pattern) => {
    if (typeof pattern === 'string') {
      return pattern === source
    }
    pattern.lastIndex = 0
    return pattern.test(source)
  })
}

export function createDevModuleGraphPlugin(
  ctx: DevModuleGraphCompilerContext,
  config: InlineConfig,
  onChange: (change: DevModuleGraphChange) => void,
  observe?: DevModuleGraphObserver,
  registerRawWatch?: (server: Pick<ViteDevServer, 'watcher' | 'config'>) => ReturnType<typeof createWatchTargetRawObserver>,
): Plugin {
  const sourceObservation = observe ? undefined : getDevModuleGraphSourceObservation(ctx)
  const observeSource = observe ?? sourceObservation!.observe
  const isProfileOutput = createProfileOutputMatcher(ctx.configService)
  let watchHost: ViteDevServer | undefined
  const npmExternalPackages = Array.from(
    ctx.configService?.packageJson
      ? resolveNpmBuildCandidateDependenciesSync(ctx, ctx.configService.packageJson)
      : [],
  )
  return {
    name: 'weapp-vite:module-graph-provider',
    enforce: 'pre',
    config(config) {
      return {
        ...(config.server?.watch === null ? {} : { server: { watch: { ignored: [isProfileOutput] } } }),
        resolve: {
          alias: [
            { find: WEVU_AUTO_ROUTES_MODULE_ID, replacement: WEVU_AUTO_ROUTES_VIRTUAL_MODULE_ID },
            { find: AUTO_ROUTES_ID, replacement: VIRTUAL_MODULE_ID },
          ],
        },
      }
    },
    async resolveId(id, importer) {
      const autoRoutesId = resolveAutoRoutesVirtualId(id)
      if (autoRoutesId) {
        return autoRoutesId
      }
      const virtualId = resolveVirtualModuleId(id)
      if (virtualId) {
        return virtualId
      }
      if (parseSidecarSourceMetadata(id)) {
        return id
      }
      if (npmExternalPackages.some(pkg => id === pkg || id.startsWith(`${pkg}/`))) {
        return `${DEV_EXTERNAL_PREFIX}${encodeURIComponent(id)}`
      }
      if (await isExternalRequest(id, importer, config)) {
        return `${DEV_EXTERNAL_PREFIX}${encodeURIComponent(id)}`
      }
      const isBareRequest = !id.startsWith('.')
        && !id.startsWith('/')
        && !id.startsWith('\0')
        && !/^[a-z]:[\\/]/i.test(id)
      if (isBareRequest) {
        const resolved = await this.resolve(id, importer, { skipSelf: true })
        if (!resolved || resolved.external) {
          return `${DEV_EXTERNAL_PREFIX}${encodeURIComponent(id)}`
        }
        return resolved
      }
      return null
    },
    load(id) {
      const autoRoutesId = resolveAutoRoutesVirtualId(id)
      const service = ctx.autoRoutesService
      if (autoRoutesId && service) {
        return service.ensureFresh().then(() => autoRoutesId === WEVU_AUTO_ROUTES_RESOLVED_MODULE_ID
          ? service.getNamedModuleCode()
          : service.getModuleCode())
      }
      if (id.startsWith(DEV_EXTERNAL_PREFIX)) {
        return 'export default {}'
      }
      return withRealpathScope(() => {
        const logicalEntry = parseLogicalEntryId(id)
        if (logicalEntry) {
          return createLogicalEntryModuleCode(
            logicalEntry,
            ctx.moduleGraphService.getEntryDependencies(logicalEntry.sourceId),
          )
        }
        const sidecar = parseSidecarModuleId(id)
        if (sidecar) {
          if (sidecar.kind === 'style') {
            // 此宿主仅分析依赖，不发射小程序产物。交由 Vite CSS 管线登记嵌套
            // import、预处理器和 PostCSS 依赖，避免 raw 字符串截断样式模块图。
            const source = createSidecarSourceSpecifier(sidecar.ownerId, sidecar.sourceId, 'style')
            return `import ${JSON.stringify(source)};\nexport default ${JSON.stringify(sidecar.sourceId)};\n`
          }
          return createSidecarModuleCode(sidecar.ownerId, sidecar.sourceId, sidecar.kind)
        }
        const sidecarSource = parseSidecarSourceRequest(id)
        if (sidecarSource) {
          if (sidecarSource.kind === 'style' && !sidecarSource.dependencyOnly) {
            return null
          }
          return `export default ${JSON.stringify(sidecarSource.sourceId)};`
        }
        return null
      })
    },
    async transform(code, id) {
      if (isCSSRequest(id) && !id.startsWith('\0')) {
        // CSS 本身始终是转换输入。Vite 在本轮没有 watch 声明时不会替换 CSS
        // 依赖集合，因此保留源码声明，让最后一个外部依赖移除后也由 Vite 清理旧边。
        this.addWatchFile(normalizeSourceId(id))
      }
      for (const dependency of ctx.moduleGraphService.getTransformDependencies?.(id) ?? []) {
        this.addWatchFile(dependency)
      }
      const transformed = id.endsWith('.vue')
        ? await transformVueSource(code, id, this?.environment?.config)
        : undefined
      const source = transformed?.code ?? code
      if (!/\.(?:[cm]?[jt]sx?|vue)(?:\?|$)/.test(id) || !/\brequire\s*(?:\.|\()/.test(source)) {
        return transformed ?? null
      }
      const lang = /\.[cm]?tsx(?:\?|$)/.test(id) ? 'tsx' : /\.[cm]?ts(?:\?|$)/.test(id) ? 'ts' : /\.[cm]?jsx(?:\?|$)/.test(id) ? 'jsx' : 'js'
      const withAsyncImports = appendNativeAsyncImports(source, this.parse(source, { lang }))
      return withAsyncImports ? { code: withAsyncImports, map: null } : transformed ?? null
    },
    configureServer(server) {
      watchHost = server
      const rawWatch = registerRawWatch?.(server)
      // publicDir 位于项目根外且启动时缺失时，Vite 只观察项目根；必须在首轮基线前登记最近存在的父目录，
      // 否则启动后创建目录和文件会落入 ignoreInitial 窗口，资产会话收不到任何事件。
      const publicDir = server.config.publicDir
      if (server.config.build.copyPublicDir && publicDir) {
        let target = path.resolve(publicDir)
        while (!existsSync(target) && path.dirname(target) !== target) {
          target = path.dirname(target)
        }
        if (!isPathInside(server.config.root, target)) {
          if (rawWatch) {
            rawWatch.add([target])
          }
          else {
            addHostWatchTargets(server, [target])
          }
        }
      }
      // Vite 在 server.hmr === false 时不会调用 hotUpdate；资产复制和文件发现仍需消费同一个宿主 watcher。
      if (server.config.server.hmr !== false) {
        return
      }
      const onWatcherEvent = (event: string, file?: string) => {
        if (!file || (event !== 'add' && event !== 'change' && event !== 'unlink')) {
          return
        }
        if (!isHostWatchEventInScope(server, file) || isProfileOutput(file) || ownsExternalWxmlWatch(ctx, file)
          || (ctx.configService && isDevConfigWatchFile(ctx.configService, file))) {
          return
        }
        const { settleSourceRead: _settleSourceRead, ...change } = observeSource({
          event: event === 'add' ? 'create' : event === 'unlink' ? 'delete' : 'update',
          file,
        })
        // 关闭 HMR 后没有客户端更新可等待读取，直接按宿主事件交付原始变化。
        onChange(change)
      }
      server.watcher.on('all', onWatcherEvent)
      server.watcher.once('close', () => server.watcher.off('all', onWatcherEvent))
    },
    async hotUpdate({ type, file, read }) {
      if (this.environment.name !== 'client' || (watchHost && !isHostWatchEventInScope(watchHost, file))
        || isProfileOutput(file) || ownsExternalWxmlWatch(ctx, file)) {
        return
      }
      const { settleSourceRead, ...change } = observeSource({ event: type, file })
      if (type === 'delete') {
        onChange(change)
        return
      }
      let settledChange = change
      try {
        const source = await read()
        settledChange = settleSourceRead?.(source) ?? change
      }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          return
        }
        throw error
      }
      onChange(settledChange)
    },
  }
}

export async function createDevModuleGraphProvider(
  ctx: DevModuleGraphCompilerContext,
  buildConfig: InlineConfig,
  onChange: (change: DevModuleGraphChange) => void,
  observe?: DevModuleGraphObserver,
): Promise<DevModuleGraphProvider> {
  const host = connectDevModuleGraphHost(ctx, onChange, observe)
  if (host) {
    return host
  }
  const configService = ctx.configService
  const root = buildConfig.root ?? configService?.cwd ?? process.cwd()
  const userWatch = buildConfig.server?.watch
  const userBuildWatch = configService
    ? configService.inlineConfig?.build?.watch
    : buildConfig.build?.watch
  const preserveSymlinks = configService
    ? configService.inlineConfig?.resolve?.preserveSymlinks
    : buildConfig.resolve?.preserveSymlinks
  const buildWatch = { ...userBuildWatch, preserveSymlinks }
  const alwaysWatch = () => configService ? createDevConfigWatchFiles(configService, root) : []
  const pollingWatchOptions = resolvePollingWatchOptions({ inlineConfig: configService?.inlineConfig ?? {} })
  const ignored = createDevWatchIgnored(
    root,
    configService?.outDir,
    userWatch?.ignored,
    [],
    configService,
    getHmrRuntimeSession(ctx).projectConfigOutput,
  )
  let rawWatch: ReturnType<typeof createWatchTargetRawObserver> | undefined
  const server: ViteDevServer = await createServer({
    ...buildConfig,
    root,
    appType: 'custom',
    configFile: false,
    customLogger: createLogger('silent'),
    plugins: [
      createDevModuleGraphPlugin(ctx, buildConfig, onChange, observe, (watcher) => {
        rawWatch = createWatchTargetRawObserver(watcher.watcher, onChange, watcher)
        return rawWatch
      }),
      createPackageImportsQueryPlugin(),
      ...await collectResolverPlugins(buildConfig),
    ],
    server: {
      ...(buildConfig.server ?? {}),
      hmr: true,
      middlewareMode: true,
      watch: userWatch === null
        ? null
        : {
            ...userWatch,
            ...Object.fromEntries(Object.entries(pollingWatchOptions).filter(([, value]) => value !== undefined)),
            ignored,
          },
    },
    build: {
      ...(buildConfig.build ?? {}),
      watch: undefined,
      write: false,
    },
  })
  const releaseServer = ctx.moduleGraphService.bindDevServer(server)
  const watchBridge = createViteWatchBridge(server)
  let unobserveWxml: ReturnType<typeof bindWxmlDependencyWatch> | undefined
  const closeResources = async (priorFailures: unknown[] = []) => {
    const results = await Promise.allSettled([
      async () => rawWatch?.dispose(),
      async () => watchBridge?.dispose(),
      async () => await unobserveWxml?.(),
      async () => await server.close(),
    ].map(async close => await close()))
    try {
      releaseServer()
    }
    catch (error) {
      priorFailures.push(error)
    }
    const failures = deduplicateCleanupErrors([
      ...priorFailures,
      ...results.flatMap(result => result.status === 'rejected' ? [result.reason] : []),
    ])
    if (failures.length) {
      throw failures.length === 1 ? failures[0] : new AggregateError(failures, 'Development module graph provider cleanup failed', { cause: failures[0] })
    }
  }
  try {
    const buildWatchFilter = createBuildWatchFilter(buildWatch, root, alwaysWatch)
    addHostWatchTargets(server, buildWatchFilter.targets)
    unobserveWxml = bindWxmlDependencyWatch(ctx, server, onChange)
    await unobserveWxml.ready
  }
  catch (error) {
    await closeResources([error])
    throw error
  }
  let closePromise: Promise<void> | undefined

  return {
    close() {
      closePromise ??= closeResources()
      return closePromise
    },
    addWatchTargets(targets) {
      if (rawWatch) {
        rawWatch.add(targets)
      }
      else {
        addHostWatchTargets(server, targets)
      }
    },
    createInputRegistration(roots) {
      return createViteInputRegistration(server, roots)
    },
    subscribeNewInputs(listener) {
      return watchBridge!.bridge.subscribeNewInputs(listener)
    },
  }
}
