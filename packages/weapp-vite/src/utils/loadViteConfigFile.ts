import type { ConfigEnv, Logger, LogLevel, UserConfigExport } from 'vite'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import process from 'node:process'
import path from 'pathe'
import { createLogger, loadConfigFromFile } from 'vite'

const DEFAULT_VITE_CONFIG_FILES = [
  'vite.config.ts',
  'vite.config.mts',
  'vite.config.cts',
  'vite.config.js',
  'vite.config.mjs',
  'vite.config.cjs',
]

const DEFAULT_VITE_CONFIG_FILE_SET = new Set<string>(DEFAULT_VITE_CONFIG_FILES)
export const TYPELESS_PACKAGE_JSON_WARNING_CODE = 'MODULE_TYPELESS_PACKAGE_JSON'
export type ViteConfigLoader = 'bundle' | 'runner' | 'native'

/** 选择默认配置加载器；Bun 的原生 ESM 缓存不会为配置重载建立新的求值代次。 */
export function getDefaultViteConfigLoader(): Exclude<ViteConfigLoader, 'runner'> {
  return process.versions.bun ? 'bundle' : 'native'
}

function resolveWarningCode(
  warning: string | Error,
  typeOrOptions?: string | { code?: string },
  code?: string,
) {
  if (warning instanceof Error && typeof (warning as Error & { code?: string }).code === 'string') {
    return (warning as Error & { code?: string }).code
  }
  if (typeOrOptions && typeof typeOrOptions === 'object' && typeof typeOrOptions.code === 'string') {
    return typeOrOptions.code
  }
  return code
}

async function withSuppressedWarningCodes<T>(
  suppressedCodes: string[] | undefined,
  fn: () => Promise<T>,
) {
  if (!suppressedCodes || suppressedCodes.length === 0) {
    return fn()
  }

  const suppressedCodeSet = new Set(suppressedCodes)
  const originalEmitWarning = process.emitWarning.bind(process)

  process.emitWarning = ((warning: string | Error, typeOrOptions?: string | { code?: string }, code?: string) => {
    const warningCode = resolveWarningCode(warning, typeOrOptions, code)
    if (warningCode && suppressedCodeSet.has(warningCode)) {
      return undefined
    }
    return originalEmitWarning(warning, typeOrOptions as any, code)
  }) as typeof process.emitWarning

  try {
    return await fn()
  }
  finally {
    process.emitWarning = originalEmitWarning
  }
}

export function isDefaultViteConfigBasename(filePath: string) {
  return DEFAULT_VITE_CONFIG_FILE_SET.has(path.basename(filePath))
}

async function resolveImplicitConfigFile(configRoot: string) {
  for (const fileName of DEFAULT_VITE_CONFIG_FILES) {
    const filePath = path.resolve(configRoot, fileName)
    try {
      await fs.access(filePath)
      return filePath
    }
    catch {
      continue
    }
  }
  return undefined
}

async function pathExists(target: string) {
  try {
    await fs.access(target)
    return true
  }
  catch {
    return false
  }
}

async function findNearestDirectory(startDir: string, name: string) {
  let currentDir = path.resolve(startDir)
  while (true) {
    const candidate = path.join(currentDir, name)
    try {
      const stats = await fs.stat(candidate)
      if (stats.isDirectory()) {
        return candidate
      }
    }
    catch {
      // 与 Vite 的 tryStatSync 一致：无法读取的候选视为不存在，继续向上查找。
    }
    const parentDir = path.dirname(currentDir)
    if (parentDir === currentDir) {
      return undefined
    }
    currentDir = parentDir
  }
}

async function resolveConfigModuleType(configFile: string) {
  const extension = path.extname(configFile)
  if (extension === '.mts' || extension === '.mjs') {
    return 'module'
  }
  if (extension === '.cts' || extension === '.cjs') {
    return 'commonjs'
  }

  let currentDir = path.dirname(configFile)
  while (true) {
    try {
      const text = await fs.readFile(path.join(currentDir, 'package.json'), 'utf8')
      // 与 Vite 读取清单时一致，先移除 UTF-8 BOM。
      const contents: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))
      const record = contents as Record<string, unknown> | null
      const type = record && typeof record === 'object' ? record.type : undefined
      return typeof type === 'string' ? type : undefined
    }
    catch {
      // 与 Vite 的 findNearestPackageData 一致：损坏、不可读或非文件的清单视为不存在，继续向上查找。
    }
    const parentDir = path.dirname(currentDir)
    if (parentDir === currentDir) {
      return undefined
    }
    currentDir = parentDir
  }
}

function isSamePath(left: string, right: string) {
  const resolvedLeft = path.resolve(left)
  const resolvedRight = path.resolve(right)
  return process.platform === 'win32'
    ? resolvedLeft.toLowerCase() === resolvedRight.toLowerCase()
    : resolvedLeft === resolvedRight
}

function collectWrapperPathCandidates(wrapperPath: string) {
  const candidates = new Set([wrapperPath, wrapperPath.replaceAll('\\', '/')])
  if (process.platform === 'win32') {
    candidates.add(wrapperPath.replaceAll('/', '\\'))
  }
  return candidates
}

function rewriteWrapperPathInText(text: string, wrapperPaths: string[], configFile: string) {
  const resolvedConfigFile = path.resolve(configFile)
  let rewritten = text
  for (const wrapperPath of wrapperPaths) {
    for (const candidate of collectWrapperPathCandidates(wrapperPath)) {
      // 用函数替换，避免配置路径里的 `$&` 等替换模式被展开。
      rewritten = rewritten.replaceAll(candidate, () => resolvedConfigFile)
    }
  }
  return rewritten
}

function rewriteErrorText(error: Error, key: 'message' | 'stack', value: string) {
  try {
    error[key] = value
  }
  catch {
    // 配置可能抛出被冻结的异常，改写失败时保留原始错误。
  }
}

function rewriteConfigWrapperError(error: unknown, wrapperPaths: string[], configFile: string) {
  if (!(error instanceof Error)) {
    return error
  }
  rewriteErrorText(error, 'message', rewriteWrapperPathInText(error.message, wrapperPaths, configFile))
  if (error.stack) {
    rewriteErrorText(error, 'stack', rewriteWrapperPathInText(error.stack, wrapperPaths, configFile))
  }
  return error
}

/**
 * Vite 在 reject 前会先用自己的 logger 输出临时入口路径，复用同一 logger 并改写诊断信息。
 */
function createWrapperAwareLogger(
  logLevel: LogLevel | undefined,
  wrapperPaths: string[],
  configFile: string,
): Logger {
  const logger = createLogger(logLevel)
  const rewrite = (message: string) => rewriteWrapperPathInText(message, wrapperPaths, configFile)
  return {
    ...logger,
    info: (message, options) => logger.info(rewrite(message), options),
    warn: (message, options) => logger.warn(rewrite(message), options),
    warnOnce: (message, options) => logger.warnOnce(rewrite(message), options),
    error: (message, options) => logger.error(rewrite(message), options),
  }
}

const ESM_ONLY_REQUIRE_ERROR_RE = /is ESM only but it was tried to load by `require`/

/**
 * Vite 的 bundle 加载器把无 `type` 的配置按 CommonJS 处理；只有外部依赖必须按 ESM
 * 解析时才会失败。仅在捕获到该错误后改用临时 ESM 入口，保持其余配置的原始语义。
 */
function isEsmOnlyRequireError(error: unknown) {
  return error instanceof Error && ESM_ONLY_REQUIRE_ERROR_RE.test(error.message)
}

/**
 * 首次按 Vite 原生语义加载时暂存 `failed to load config` 日志；重试成功则丢弃，
 * 避免把已恢复的失败输出给用户。
 */
function createRetryLogger(logLevel: LogLevel | undefined) {
  const logger = createLogger(logLevel)
  const pending: Array<() => void> = []
  return {
    logger: {
      ...logger,
      error: (message, options) => {
        if (message.includes('failed to load config from')) {
          pending.push(() => logger.error(message, options))
          return
        }
        logger.error(message, options)
      },
    } satisfies Logger,
    flush: () => {
      for (const write of pending.splice(0)) {
        write()
      }
    },
    discard: () => {
      pending.length = 0
    },
  }
}

async function writeEsmConfigWrapper(wrapperDir: string, configFile: string) {
  await fs.mkdir(wrapperDir, { recursive: true })
  const wrapperPath = path.join(wrapperDir, `.weapp-vite-config-${process.pid}-${randomUUID()}.mts`)
  const specifier = path.resolve(configFile).replaceAll('\\', '/')
  // 动态读取默认导出：配置缺少默认导出时仍交给 Vite 报出与原生 ESM 相同的错误，
  // 同时避免 Rolldown 输出带临时入口路径的静态分析警告（该警告不经过 Vite logger）。
  await fs.writeFile(wrapperPath, `import * as mod from ${JSON.stringify(specifier)}\nexport default Reflect.get(mod, 'default')\n`)
  return wrapperPath
}

/**
 * 以 ESM 临时入口加载无 `type` 的配置，避免 CJS 配置包把 ESM 外部依赖改成 require。
 */
async function withEsmConfigWrapper<T>(
  configFile: string,
  load: (wrapperPath: string, wrapperRealPath: string) => Promise<T>,
) {
  const configDir = path.dirname(configFile)
  const nodeModulesDir = await findNearestDirectory(configDir, 'node_modules')
  const viteTempDir = nodeModulesDir ? path.join(nodeModulesDir, '.vite-temp') : undefined
  let wrapperPath: string | undefined
  if (viteTempDir && !isSamePath(viteTempDir, configDir)) {
    try {
      wrapperPath = await writeEsmConfigWrapper(viteTempDir, configFile)
    }
    catch {
      // 目录只读时回退到配置目录。
    }
  }
  // Vite 把最终 bundle 写在入口同目录：回退入口必须留在项目内，
  // 否则变量形式的运行时 import() 会从临时目录解析，找不到项目依赖。
  wrapperPath ??= await writeEsmConfigWrapper(configDir, configFile)
  const wrapperRealPath = await fs.realpath(wrapperPath).catch(() => wrapperPath)
  try {
    return await load(wrapperPath, wrapperRealPath)
  }
  finally {
    await fs.rm(wrapperPath, { force: true }).catch(() => {})
  }
}

const NATIVE_CONFIG_IGNORE_WARNING_ENV = 'VITE_CONFIG_NATIVE_IGNORE_WARNING'
let nativeConfigWarningSuppressionDepth = 0
let nativeConfigWarningPreviousValue: string | undefined

function suppressNativeConfigIncompatWarning() {
  if (nativeConfigWarningSuppressionDepth === 0) {
    nativeConfigWarningPreviousValue = process.env[NATIVE_CONFIG_IGNORE_WARNING_ENV]
    process.env[NATIVE_CONFIG_IGNORE_WARNING_ENV] = 'true'
  }
  nativeConfigWarningSuppressionDepth += 1
  let released = false
  return () => {
    if (released) {
      return
    }
    released = true
    nativeConfigWarningSuppressionDepth -= 1
    if (nativeConfigWarningSuppressionDepth > 0) {
      return
    }
    if (nativeConfigWarningPreviousValue === undefined) {
      delete process.env[NATIVE_CONFIG_IGNORE_WARNING_ENV]
    }
    else {
      process.env[NATIVE_CONFIG_IGNORE_WARNING_ENV] = nativeConfigWarningPreviousValue
    }
    nativeConfigWarningPreviousValue = undefined
  }
}

export async function loadViteConfigFile(
  configEnv: ConfigEnv,
  configFile: string | undefined,
  configRoot: string,
  configFileDependencies?: string[],
  configFileExport?: UserConfigExport,
  configLoader?: ViteConfigLoader,
  suppressedWarningCodes?: string[],
  logLevel?: LogLevel,
) {
  void configFileDependencies
  void configFileExport
  const resolvedConfigLoader = configLoader ?? 'bundle'
  // bundle 模式屏蔽 Vite 针对未来 native 默认的兼容性提示。
  const restoreNativeWarning = resolvedConfigLoader === 'bundle'
    ? suppressNativeConfigIncompatWarning()
    : undefined
  try {
    const resolvedConfigFile = configFile ?? await resolveImplicitConfigFile(configRoot)
    // 无 `type` 的项目先按 Vite 原始语义加载；只有 ESM-only 外部依赖导致失败时才改用 ESM 临时入口。
    const typelessConfig = resolvedConfigLoader === 'bundle'
      && resolvedConfigFile !== undefined
      && await pathExists(resolvedConfigFile)
      && (await resolveConfigModuleType(resolvedConfigFile)) === undefined
    return await withSuppressedWarningCodes(
      suppressedWarningCodes,
      async () => {
        if (!resolvedConfigFile || !typelessConfig) {
          return loadConfigFromFile(
            configEnv,
            resolvedConfigFile,
            configRoot,
            logLevel,
            undefined,
            resolvedConfigLoader,
          )
        }
        const retry = createRetryLogger(logLevel)
        try {
          return await loadConfigFromFile(
            configEnv,
            resolvedConfigFile,
            configRoot,
            logLevel,
            retry.logger,
            resolvedConfigLoader,
          )
        }
        catch (error) {
          if (!isEsmOnlyRequireError(error)) {
            retry.flush()
            throw error
          }
          retry.discard()
        }
        return withEsmConfigWrapper(resolvedConfigFile, async (wrapperPath, wrapperRealPath) => {
          const wrapperPaths = wrapperPath === wrapperRealPath ? [wrapperPath] : [wrapperPath, wrapperRealPath]
          try {
            const loaded = await loadConfigFromFile(
              configEnv,
              wrapperPath,
              configRoot,
              logLevel,
              createWrapperAwareLogger(logLevel, wrapperPaths, resolvedConfigFile),
              resolvedConfigLoader,
            )
            return loaded && {
              ...loaded,
              path: resolvedConfigFile,
              dependencies: loaded.dependencies?.filter(dependency => !wrapperPaths.some(wrapper => isSamePath(dependency, wrapper))),
            }
          }
          catch (error) {
            throw rewriteConfigWrapperError(error, wrapperPaths, resolvedConfigFile)
          }
        })
      },
    )
  }
  finally {
    restoreNativeWarning?.()
  }
}

export { DEFAULT_VITE_CONFIG_FILES }
