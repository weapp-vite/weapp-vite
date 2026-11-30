import type { ViteBuilder } from 'vite'
import type { CompilerContext } from '../../context'
import { readFile } from 'node:fs/promises'
import path from 'pathe'
import { BuildEnvironment, createBuilder } from 'vite'
import { getWxmlWatchFiles } from '../../wxml/processing/dependencies'
import { CompilerSession } from '../compilerSession'
import { waitForBuildTasks } from '../compilerSession/tasks'
import { attachHmrRuntimeSession, getHmrRuntimeSession } from '../hmrRuntimeSession'
import { createSharedBuildConfig } from '../sharedBuildConfig'
import { resolvePollingWatchOptions } from '../watch/options'
import { isWatcherServiceClosing } from '../watcherPlugin'
import { collectIndependentWatchFiles } from './independentWatch'
import { cleanOutputs, resetEmittedOutputCaches, shouldCleanOutputs } from './outputs'

// 插件会话由宿主上下文拥有。宿主的配置重启和关闭必须能等待同一个会话。
const sessions = new WeakMap<CompilerContext, CompilerSession>()
const pluginManifestSignatures = new WeakMap<CompilerContext, string | undefined>()

/** 插件入口重启也属于会话任务，宿主关闭必须等待它结束。 */
export function runPluginProjectRestart(ctx: CompilerContext, restart: () => Promise<void>) {
  const session = sessions.get(ctx)
  return session?.isClosing || isWatcherServiceClosing(ctx.watcherService)
    ? Promise.resolve()
    : session ? session.run(restart) : restart()
}

export function isPluginProjectClosing(ctx: CompilerContext) {
  return sessions.get(ctx)?.isClosing === true
}

const options = new WeakMap<CompilerContext, { skipNpm?: boolean }>()

export function setPluginProjectBuildOptions(ctx: CompilerContext, value: { skipNpm?: boolean }) {
  options.set(ctx, value)
}

/** 两个目标可以嵌套，但插件输出不能覆盖宿主根目录。 */
export function assertPluginProjectOutput(ctx: CompilerContext) {
  const service = ctx.configService
  const pluginOutput = service.absolutePluginOutputRoot
  if (service.pluginOnly || !pluginOutput) {
    return
  }
  const relative = path.relative(pluginOutput, service.outDir)
  if (!relative || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
    throw new Error('[weapp-vite] 插件输出目录不能等于或包含宿主应用输出目录。')
  }
}

/** 插件项目借用父会话已加载的配置，拥有自己的编译上下文和资源。 */
export async function createPluginProjectSession(ctx: CompilerContext) {
  const owner = ctx.configService
  const previous = sessions.get(ctx)
  if (previous) {
    await previous.close()
  }
  const session = new CompilerSession()
  session.onClose(attachHmrRuntimeSession(session.context, getHmrRuntimeSession(ctx), { borrowed: true }))
  session.onClose(() => {
    if (sessions.get(ctx) === session) {
      sessions.delete(ctx)
    }
    if (sessions.get(session.context) === session) {
      sessions.delete(session.context)
    }
  })
  sessions.set(ctx, session)
  sessions.set(session.context, session)
  const ownerInlineConfig = owner.loadOptions.inlineConfig ?? owner.inlineConfig
  const isBuildWatch = Boolean(ownerInlineConfig?.build?.watch)
  const shouldWatchPlugin = owner.isDev || isBuildWatch
  const pollingWatch = resolvePollingWatchOptions({ inlineConfig: ownerInlineConfig })
  const buildWatch = ownerInlineConfig?.build?.watch
  const buildWatchOptions = typeof buildWatch === 'object' && buildWatch ? buildWatch : {}
  const childBuildWatch = shouldWatchPlugin
    ? {
        ...buildWatchOptions,
        chokidar: {
          ...('chokidar' in buildWatchOptions && typeof buildWatchOptions.chokidar === 'object' && buildWatchOptions.chokidar
            ? buildWatchOptions.chokidar
            : {}),
          ...pollingWatch,
        },
      }
    : undefined
  const sourceConfig = owner.options.sourceConfig ?? {}
  const pluginManifest = ctx.scanService.pluginJsonPath
    ?? path.join(owner.absolutePluginRoot ?? '', 'plugin.json')
  let pluginManifestSignature = pluginManifestSignatures.get(ctx)
  const dependencyWatchPlugin = {
    name: 'weapp-vite:plugin-project-dependency-watch',
    enforce: 'pre' as const,
    async buildStart() {
      if (owner.isDev) {
        return
      }
      const signature = await readFile(pluginManifest, 'utf8').catch(() => undefined)
      if (pluginManifestSignature !== undefined && pluginManifestSignature !== signature) {
        session.context.scanService.markDirty()
        await cleanOutputs(session.context.configService)
        resetEmittedOutputCaches(session.context.runtimeState)
      }
      pluginManifestSignature = signature
      pluginManifestSignatures.set(ctx, signature)
    },
    watchChange(id: string) {
      if (!owner.isDev && path.normalize(id) === path.normalize(pluginManifest)) {
        session.context.scanService.markDirty()
      }
    },
    buildEnd(this: { getModuleIds: () => Iterable<string>, addWatchFile: (file: string) => void }) {
      if (!owner.isDev && path.isAbsolute(pluginManifest)) {
        this.addWatchFile(pluginManifest)
      }
      for (const id of this.getModuleIds()) {
        if (path.isAbsolute(id) && !id.includes('\0') && path.normalize(id) !== path.normalize(pluginManifest)
          && !id.endsWith('.json') && !id.endsWith('.wxml')) {
          this.addWatchFile(id)
        }
      }
    },
  }
  try {
    await session.initialize({
      ...owner.loadOptions,
      cwd: owner.cwd,
      mode: owner.mode,
      // build --watch 仍走生产构建路径，避免开发配置合并删除 build.watch。
      // 输出所有权账本只由真正的开发服务使用，生产 watch 由 Rolldown 维护。
      isDev: owner.isDev,
      pluginOnly: true,
      cliPlatform: owner.platform,
      // 默认配置与显式平台配置的 private 文件命名不同，保留调用方的原始解析策略。
      projectConfigPath: owner.loadOptions.projectConfigPath,
      hostConfig: {
        config: {
          ...sourceConfig,
          plugins: [...sourceConfig.plugins ?? [], dependencyWatchPlugin],
        },
        path: owner.configFilePath,
        dependencies: owner.configFileDependencies,
      },
      inlineConfig: {
        ...owner.loadOptions?.inlineConfig,
        build: {
          ...owner.loadOptions?.inlineConfig?.build,
          outDir: owner.absolutePluginOutputRoot,
          ...(childBuildWatch ? { watch: childBuildWatch } : {}),
          // 增量发布由输出所有权账本裁剪旧文件；默认保留上一代字节，显式策略仍由调用方控制。
          emptyOutDir: owner.loadOptions.inlineConfig?.build?.emptyOutDir ?? false,
        },
      },
      emitDefaultAutoImportOutputs: false,
      syncSupportFiles: false,
      preloadAppEntry: false,
    })
    session.context.currentBuildTarget = 'plugin'
    return session
  }
  catch (error) {
    await session.close().catch(() => {})
    throw error
  }
}

/** 父应用完成落盘后执行插件环境，避免嵌套输出被父环境清空。 */
export async function buildPluginProject(ctx: CompilerContext, files: Map<string, Set<string>>, hostBuilder?: ViteBuilder) {
  const session = await createPluginProjectSession(ctx)
  const child = session.context
  try {
    return await session.run(() => child.autoImportService.runWithoutOutputWrites(async () => {
      await child.scanService.loadAppEntry()
      const config = child.configService.merge(undefined, createSharedBuildConfig(child.configService, child.scanService))
      config.configFile = false
      config.builder = { sharedConfigBuild: true }
      config.build = {
        ...config.build,
        watch: null,
        // npm 发布与插件 bundler 并行写入同一输出根，不能让 bundler 清空 npm 产物。
        emptyOutDir: false,
      }
      const watch = collectIndependentWatchFiles(files, 'plugin', source => [
        ...child.moduleGraphService.getEntryDependencies(source).map(entry => entry.sourceId),
        ...getWxmlWatchFiles(child),
        ...child.scanService.pluginJsonPath ? [child.scanService.pluginJsonPath] : [],
      ])
      config.plugins = [...config.plugins ?? [], watch.plugin]
      if (shouldCleanOutputs(child.configService, 'startup')) {
        await cleanOutputs(child.configService)
      }
      const local = await createBuilder(config, true)
      local.config.environments.weapp_plugin = local.config.environments.client!
      const environment = new BuildEnvironment('weapp_plugin', local.config)
      await environment.init()
      const builder = hostBuilder ?? local
      builder.environments.weapp_plugin = environment
      const [output] = await waitForBuildTasks([
        builder.build(environment),
        options.get(ctx)?.skipNpm ? Promise.resolve() : child.npmService.build(),
      ])
      watch.commit()
      return output
    }))
  }
  finally {
    await session.close()
  }
}
