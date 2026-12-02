import type chokidar from 'chokidar'
import type { Matcher } from 'vite'
import type { ConfigService } from '../config/types'
import process from 'node:process'
import path from 'pathe'
import { isPathInside } from '../../utils/path'
import { normalizeFsResolvedId } from '../../utils/resolvedId'

type ChokidarWatchOptions = NonNullable<Parameters<typeof chokidar.watch>[1]>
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

interface SidecarWatchOptionsInput {
  persistent?: boolean
  ignoreInitial?: boolean
  ignored?: ChokidarWatchOptions['ignored']
  awaitWriteFinish?: {
    stabilityThreshold?: number
    pollInterval?: number
  }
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

export function createSidecarWatchOptions(
  configService: WatchConfigService,
  input: SidecarWatchOptionsInput,
) {
  const polling = resolveWatchBackend(configService)

  return {
    ...input,
    ...(polling.backend !== undefined ? { backend: polling.backend } : {}),
    ...(typeof polling.interval === 'number' ? { pollingInterval: polling.interval } : {}),
    ...(typeof polling.binaryInterval === 'number' ? { pollingBinaryInterval: polling.binaryInterval } : {}),
  } as ChokidarWatchOptions
}

/**
 * 合并用户配置并排除 Vite 开发服务器不应监听的构建输出目录。
 */
export function createViteWatchIgnored(
  root: string,
  outDir: string,
  ignored?: Matcher,
  additionalOutDirs: readonly string[] = [],
): MatcherPattern[] {
  const normalizedRoot = normalizeFsResolvedId(root)
  const normalizedOutDirs = [outDir, ...additionalOutDirs]
    .filter((directory): directory is string => Boolean(directory))
    .map(directory => normalizeFsResolvedId(
      path.isAbsolute(directory) ? directory : path.resolve(root, directory),
    ))
  const patterns = normalizeMatchers(ignored)

  return [
    ...patterns,
    (id: string) => {
      const normalizedId = normalizeFsResolvedId(
        path.isAbsolute(id) ? id : path.resolve(normalizedRoot, id),
      )
      return normalizedOutDirs.some(directory => isPathInside(directory, normalizedId))
    },
  ]
}

type DevConfigWatchService = Pick<ConfigService, 'cwd' | 'inlineConfig' | 'configFileDependencies' | 'configFilePath'>

export function createDevConfigDependencyFiles(configService: DevConfigWatchService) {
  const files = [...(configService.configFileDependencies ?? [])]
  if (configService.configFilePath) {
    files.push(configService.configFilePath)
  }
  return files
}

export function createDevEnvWatchFiles(configService: DevConfigWatchService, root = configService.cwd) {
  const envDir = configService.inlineConfig?.envDir
  if (envDir === false) {
    return []
  }
  const resolvedEnvDir = envDir ? path.resolve(root, envDir) : root
  const mode = configService.inlineConfig?.mode ?? 'development'
  return ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`]
    .map(file => path.join(resolvedEnvDir, file))
}

export function createDevConfigWatchFiles(configService: DevConfigWatchService, root = configService.cwd) {
  return [
    ...createDevConfigDependencyFiles(configService),
    ...createDevEnvWatchFiles(configService, root),
  ]
}

export function isDevConfigWatchFile(configService: DevConfigWatchService, file: string, root = configService.cwd) {
  const normalizedFile = normalizeFsResolvedId(file)
  return createDevConfigWatchFiles(configService, root)
    .some(dependency => normalizeFsResolvedId(dependency) === normalizedFile)
}

export function createDevWatchIgnored(
  root: string,
  outDir: string | undefined,
  ignored: Matcher | undefined,
  additionalOutDirs: readonly string[] = [],
): MatcherPattern[] {
  const [primaryOutDir, ...otherOutDirs] = [outDir, ...additionalOutDirs]
    .filter((directory): directory is string => Boolean(directory))
  return primaryOutDir
    ? createViteWatchIgnored(root, primaryOutDir, ignored, otherOutDirs)
    : normalizeMatchers(ignored)
}
