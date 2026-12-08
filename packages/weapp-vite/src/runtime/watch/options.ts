import type { Matcher } from 'vite'
import type { ProjectConfigOutput } from '../../utils/projectConfigOutput'
import type { ConfigService } from '../config/types'
import process from 'node:process'
import path from 'pathe'
import { isPathInside } from '../../utils/path'
import { resolveProjectConfigSyncDirs } from '../../utils/projectConfig'
import { normalizeFsResolvedId } from '../../utils/resolvedId'
import { resolveBaseDir, WEAPP_VITE_INTERNAL_DIRNAME } from '../autoImport/config/base'

type MatcherPattern = Exclude<Matcher, unknown[]>
interface WatchConfigShape {
  build?: { watch?: unknown }
  server?: { watch?: unknown }
}
interface WatchConfigService {
  inlineConfig?: WatchConfigShape
}

function normalizeMatchers(matcher: Matcher | undefined): MatcherPattern[] {
  if (matcher === undefined) {
    return []
  }
  return Array.isArray(matcher)
    ? matcher.flatMap(item => normalizeMatchers(item))
    : [matcher]
}

/**
 * 解析主 watcher 与 sidecar watcher 共享的轮询配置。
 */
function resolveWatchBackend(configService: WatchConfigService) {
  const buildWatch = configService.inlineConfig?.build?.watch
  const chokidar = buildWatch && typeof buildWatch === 'object' && 'chokidar' in buildWatch
    ? (buildWatch as { chokidar?: Record<string, unknown> }).chokidar
    : undefined
  const watcher = buildWatch && typeof buildWatch === 'object' && 'watcher' in buildWatch
    ? (buildWatch as { watcher?: Record<string, unknown> }).watcher
    : undefined
  const serverWatch = configService.inlineConfig?.server?.watch as Record<string, unknown> | undefined

  const envUsePolling = process.env.CHOKIDAR_USEPOLLING
  const envInterval = process.env.CHOKIDAR_INTERVAL
  const envBinaryInterval = process.env.CHOKIDAR_BINARY_INTERVAL

  const backendFrom = (source?: Record<string, unknown>) => {
    const backend = source?.backend
    if (backend === 'auto' || backend === 'native' || backend === 'native-recursive' || backend === 'polling') {
      return backend
    }
    return typeof source?.usePolling === 'boolean' ? (source.usePolling ? 'polling' : 'native') : undefined
  }
  const backend = backendFrom(chokidar) ?? backendFrom(watcher) ?? backendFrom(serverWatch)
    ?? (envUsePolling === '1' || envUsePolling === 'true'
      ? 'polling'
      : envUsePolling === '0' || envUsePolling === 'false'
        ? 'native'
        : process.platform === 'darwin'
          ? 'polling'
          : undefined)
  const intervalCandidate = chokidar?.pollingInterval ?? chokidar?.interval
    ?? watcher?.pollInterval ?? watcher?.interval
    ?? serverWatch?.pollingInterval ?? serverWatch?.interval ?? (envInterval ? Number(envInterval) : undefined)
  const binaryIntervalCandidate = chokidar?.pollingBinaryInterval ?? chokidar?.binaryInterval
    ?? watcher?.binaryInterval
    ?? serverWatch?.pollingBinaryInterval ?? serverWatch?.binaryInterval ?? (envBinaryInterval ? Number(envBinaryInterval) : undefined)

  return {
    backend,
    interval: typeof intervalCandidate === 'number' && Number.isFinite(intervalCandidate)
      ? intervalCandidate
      : backend === 'polling' && process.platform === 'darwin' ? 100 : undefined,
    binaryInterval: typeof binaryIntervalCandidate === 'number' && Number.isFinite(binaryIntervalCandidate) ? binaryIntervalCandidate : undefined,
  }
}

/** 为 Vite 内置监听器保留兼容选项。 */
export function resolvePollingWatchOptions(configService: WatchConfigService) {
  const { backend, interval, binaryInterval } = resolveWatchBackend(configService)
  return {
    usePolling: backend === 'polling'
      ? true
      : backend !== undefined
        ? false
        : undefined,
    interval,
    binaryInterval,
  }
}

type DevConfigWatchService = Pick<ConfigService, 'cwd' | 'inlineConfig' | 'configFileDependencies' | 'configFilePath'>

export function createDevConfigDependencyFiles(configService: DevConfigWatchService) {
  const files = [...(configService.configFileDependencies ?? [])]
  if (configService.configFilePath) {
    files.push(configService.configFilePath)
  }
  return files
}

/** 与 Vite 宿主一致，只登记当前模式的四个环境文件。 */
export function resolveEnvWatchFiles(envDir: string | false, mode: string) {
  if (envDir === false) {
    return []
  }
  return ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`]
    .map(file => path.join(envDir, file))
}

export function createDevEnvWatchFiles(configService: DevConfigWatchService, root = configService.cwd) {
  const envDir = configService.inlineConfig?.envDir
  const resolvedEnvDir = envDir === false ? false : path.resolve(root, envDir || '.')
  return resolveEnvWatchFiles(resolvedEnvDir, configService.inlineConfig?.mode ?? 'development')
}

export function createDevConfigWatchFiles(configService: DevConfigWatchService, root = configService.cwd) {
  return [
    ...createDevConfigDependencyFiles(configService),
    ...createDevEnvWatchFiles(configService, root),
  ]
}

type OutputWatchConfig = Pick<ConfigService, 'cwd' | 'multiPlatform' | 'absoluteSrcRoot' | 'projectConfigPath' | 'configFilePath' | 'configFileDependencies' | 'absolutePluginOutputRoot' | 'inlineConfig'>

/** 防止输出清理或忽略规则覆盖整个项目。 */
export function assertDevOutputDirectory(root: string, outDir: string) {
  if (isPathInside(path.resolve(root, outDir), root)) {
    throw new Error('[weapp-vite] 输出目录 outDir 不能与项目根目录相同或包含项目根目录，请修改 build.outDir / mpDistRoot 配置。')
  }
}

/** 每代宿主与快照共用输出边界；同步目录与输入重叠时只能排除生成配置。 */
export function createDevOutputMatcher(
  root: string,
  outDir?: string,
  additional: readonly string[] = [],
  config?: OutputWatchConfig,
  projectConfigOutput?: ProjectConfigOutput,
) {
  const resolve = (id: string) => normalizeFsResolvedId(path.resolve(root, id))
  const dirs = [resolve(WEAPP_VITE_INTERNAL_DIRNAME)]
  if (config) {
    const support = resolve(path.join(resolveBaseDir(config), WEAPP_VITE_INTERNAL_DIRNAME))
    if (support !== dirs[0]) {
      dirs.push(support)
    }
  }
  for (const dir of [outDir, config?.absolutePluginOutputRoot, ...additional]) {
    if (dir) {
      assertDevOutputDirectory(root, dir)
      dirs.push(resolve(dir))
    }
  }
  const reserved = new Set<string>()
  const configInputs = config && new Set(createDevConfigWatchFiles(config, root).map(resolve))
  if (outDir && config?.multiPlatform?.enabled && config.projectConfigPath && configInputs) {
    const sync = resolveProjectConfigSyncDirs({ outDir: resolve(outDir), projectConfigPath: resolve(config.projectConfigPath) })
    if (sync.shouldSync) {
      const outputRoot = sync.resolvedOutputRoot
      const inputDirs = [resolve(config.absoluteSrcRoot), sync.resolvedSourceDir]
      const { publicDir, build } = config.inlineConfig ?? {}
      if (publicDir !== false && publicDir !== '' && build?.copyPublicDir !== false) {
        inputDirs.push(resolve(publicDir ?? 'public'))
      }
      const overlapsInputs = isPathInside(outputRoot, root)
        || inputDirs.some(input => isPathInside(outputRoot, input) || isPathInside(input, outputRoot))
        || [...configInputs].some(input => isPathInside(outputRoot, input))
      if (overlapsInputs) {
        reserved.add(resolve(path.join(outputRoot, path.basename(sync.sourceBasePath))))
        reserved.add(resolve(path.join(outputRoot, 'project.private.config.json')))
      }
      else {
        dirs.push(resolve(outputRoot))
      }
    }
  }
  return (id: string) => {
    const file = resolve(id)
    return dirs.some(dir => isPathInside(dir, file))
      || (!configInputs?.has(file) && (reserved.has(file) || projectConfigOutput?.has(file) === true))
  }
}

/**
 * 合并用户配置并排除 Vite 开发服务器不应监听的构建输出目录。
 */
export function createViteWatchIgnored(
  root: string,
  outDir: string | undefined,
  ignored?: Matcher,
  additionalOutDirs: readonly string[] = [],
  config?: OutputWatchConfig,
  projectConfigOutput?: ProjectConfigOutput,
): MatcherPattern[] {
  return [...normalizeMatchers(ignored), createDevOutputMatcher(root, outDir, additionalOutDirs, config, projectConfigOutput)]
}

export function isDevConfigWatchFile(configService: DevConfigWatchService, file: string, root = configService.cwd) {
  const normalizedFile = normalizeFsResolvedId(file)
  return createDevConfigWatchFiles(configService, root)
    .some(dependency => normalizeFsResolvedId(dependency) === normalizedFile)
}

export { createViteWatchIgnored as createDevWatchIgnored }
