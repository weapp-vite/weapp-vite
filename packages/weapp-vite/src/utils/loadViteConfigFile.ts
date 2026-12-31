import type { ConfigEnv, Logger, LogLevel, UserConfigExport } from 'vite'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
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
const WRAPPER_DIR_PREFIX = '.weapp-vite-config-'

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
  const candidates = DEFAULT_VITE_CONFIG_FILES.map(fileName => path.resolve(configRoot, fileName))
  const found = await Promise.all(candidates.map(async (file) => {
    try {
      await fs.access(file)
      return true
    }
    catch {
      return false
    }
  }))
  // 按配置文件优先级选择，不依赖文件系统的返回顺序。
  return candidates.find((_, index) => found[index])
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

function collectPathCandidates(targetPath: string) {
  const candidates = new Set([targetPath, targetPath.replaceAll('\\', '/')])
  if (process.platform === 'win32') {
    candidates.add(targetPath.replaceAll('/', '\\'))
  }
  return candidates
}

function rewriteWrapperPathInText(text: string, wrapperPaths: string[], configFile: string) {
  const resolvedConfigFile = path.resolve(configFile)
  let rewritten = text
  for (const wrapperPath of wrapperPaths) {
    for (const candidate of collectPathCandidates(wrapperPath)) {
      // 用函数替换，避免配置路径里的 `$&` 等替换模式被展开。
      rewritten = rewritten.replaceAll(candidate, () => resolvedConfigFile)
    }
  }
  return rewritten
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Vite 把最终 bundle 写成入口旁或入口目录 `node_modules/.vite-temp` 下的带时间戳 `.mjs`；
 * 运行时导入失败时 Node 会用该文件报告错误，需要按完整 bundle 路径整体映射回配置，
 * 不能按空格、括号或引号切分路径。
 * Node 的 ESM 调用帧以 `file://` URL 报告路径（目录含空格时会百分号编码），
 * 因此同一目录还要覆盖 URL 形式，否则配置函数抛错时堆栈仍指向临时 bundle。
 */
function collectBundleDirCandidates(bundleDir: string) {
  const candidates = collectPathCandidates(bundleDir)
  candidates.add(pathToFileURL(bundleDir).href.replace(/\/+$/, ''))
  return candidates
}

function rewriteWrapperArtifactsInText(
  text: string,
  wrapperPaths: string[],
  bundleDirs: string[],
  configFile: string,
) {
  const resolvedConfigFile = path.resolve(configFile)
  const wrapperNames = new Set(wrapperPaths.map(wrapperPath => path.basename(wrapperPath)))
  const bundlePatterns = new Set<string>()
  for (const bundleDir of bundleDirs) {
    for (const candidate of collectBundleDirCandidates(bundleDir)) {
      for (const wrapperName of wrapperNames) {
        // 不用 path.join 拼接，避免 pathe 把已选定的反斜杠候选再次规范化。
        bundlePatterns.add(`${escapeRegExp(candidate)}[\\\\/]${escapeRegExp(wrapperName)}\\.timestamp-[\\w-]+\\.mjs`)
      }
    }
  }
  let rewritten = text
  for (const pattern of bundlePatterns) {
    rewritten = rewritten.replace(new RegExp(pattern, 'g'), () => resolvedConfigFile)
  }
  rewritten = rewriteWrapperPathInText(rewritten, wrapperPaths, configFile)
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

function rewriteConfigWrapperError(
  error: unknown,
  wrapperPaths: string[],
  bundleDirs: string[],
  configFile: string,
) {
  if (!(error instanceof Error)) {
    return error
  }
  rewriteErrorText(error, 'message', rewriteWrapperArtifactsInText(error.message, wrapperPaths, bundleDirs, configFile))
  if (error.stack) {
    rewriteErrorText(error, 'stack', rewriteWrapperArtifactsInText(error.stack, wrapperPaths, bundleDirs, configFile))
  }
  return error
}

/**
 * Vite 在 reject 前会先用自己的 logger 输出临时入口路径，复用同一 logger 并改写诊断信息。
 */
function createWrapperAwareLogger(
  logLevel: LogLevel | undefined,
  wrapperPaths: string[],
  bundleDirs: string[],
  configFile: string,
): Logger {
  const logger = createLogger(logLevel)
  const rewrite = (message: string) => rewriteWrapperArtifactsInText(message, wrapperPaths, bundleDirs, configFile)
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

/** 仅在自动 ESM 重试前拒绝配置入口的隐式 CommonJS 全局；显式绑定的 createRequire 仍可使用。 */
async function assertEsmRetryConfig(configFile: string) {
  const ts = await import('typescript')
  const filename = path.resolve(configFile)
  const source = ts.createSourceFile(filename, await fs.readFile(filename, 'utf8'), ts.ScriptTarget.Latest, true)
  const host = ts.createCompilerHost({ noLib: true, noResolve: true })
  host.getSourceFile = file => isSamePath(file, filename) ? source : undefined
  const program = ts.createProgram([filename], { noLib: true, noResolve: true, allowJs: true }, host)
  const checker = program.getTypeChecker()
  let unsupported = false
  function isRuntimeDeclaration(declaration: import('typescript').Declaration) {
    for (let current: import('typescript').Node | undefined = declaration; current && current !== source; current = current.parent) {
      if ((ts.isTypeNode(current) && !ts.isExpressionWithTypeArguments(current))
        || ts.isInterfaceDeclaration(current)
        || (ts.isImportSpecifier(current) && current.isTypeOnly)
        || (ts.isImportClause(current) && current.isTypeOnly)
        || (ts.isImportEqualsDeclaration(current) && current.isTypeOnly)
        || (ts.canHaveModifiers(current) && ts.getModifiers(current)?.some(modifier => modifier.kind === ts.SyntaxKind.DeclareKeyword))) {
        return false
      }
    }
    return true
  }
  function visit(node: import('typescript').Node) {
    // class extends 的 ExpressionWithTypeArguments 含运行时基类；implements 只声明类型。
    if (ts.isExpressionWithTypeArguments(node)) {
      if (ts.isHeritageClause(node.parent) && node.parent.token === ts.SyntaxKind.ExtendsKeyword) {
        visit(node.expression)
      }
      return
    }
    // 类型、ambient 声明和 type-only 导入在产物中被擦除，不检查其中的标识符。
    if (ts.isTypeNode(node)
      || ts.isInterfaceDeclaration(node)
      || (ts.isExportDeclaration(node) && (node.isTypeOnly || node.moduleSpecifier !== undefined))
      || (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly)
      || (ts.isImportSpecifier(node) && node.isTypeOnly)
      || (ts.isImportEqualsDeclaration(node) && node.isTypeOnly)
      || (ts.canHaveModifiers(node) && ts.getModifiers(node)?.some(modifier => modifier.kind === ts.SyntaxKind.DeclareKeyword))) {
      return
    }
    if (ts.isIdentifier(node) && ['require', 'module', 'exports'].includes(node.text)) {
      const parent = node.parent
      // 属性名和对象键不是全局变量引用，例如 config.require 或 { require: value }。
      const propertyName = (ts.isPropertyAccessExpression(parent) && parent.name === node)
        || (ts.isPropertyAssignment(parent) && parent.name === node)
        || (ts.isImportSpecifier(parent) && parent.propertyName === node)
        || (ts.isBindingElement(parent) && parent.propertyName === node && !ts.isComputedPropertyName(parent.propertyName))
      const label = (ts.isLabeledStatement(parent) && parent.label === node)
        || ((ts.isBreakStatement(parent) || ts.isContinueStatement(parent)) && parent.label === node)
      const binding = ts.isShorthandPropertyAssignment(parent)
        ? checker.getShorthandAssignmentValueSymbol(parent)
        : checker.getSymbolAtLocation(node)
      if (!propertyName && !label && !binding?.declarations?.some(isRuntimeDeclaration)) {
        unsupported = true
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  if (unsupported) {
    throw new Error(`[weapp-vite] ${filename}: 自动 ESM 配置重试只支持 ESM 配置，不支持隐式 require、require.resolve、module.exports 或 exports。请使用 import/export default；需要路径解析时使用 import { createRequire } from 'node:module' 并显式绑定 const require = createRequire(import.meta.url)。`)
  }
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
  const wrapperPath = path.join(wrapperDir, `${WRAPPER_DIR_PREFIX}${process.pid}-${randomUUID()}.mts`)
  const specifier = pathToFileURL(path.resolve(configFile)).href
  // 动态读取默认导出：配置缺少默认导出时仍交给 Vite 报出与原生 ESM 相同的错误，
  // 同时避免 Rolldown 输出带临时入口路径的静态分析警告（该警告不经过 Vite logger）。
  await fs.writeFile(wrapperPath, `import * as mod from ${JSON.stringify(specifier)}\nexport default Reflect.get(mod, 'default')\n`)
  return wrapperPath
}

/**
 * 加载期间进程被强杀会残留 `.weapp-vite-config-<pid>-<uuid>` 目录在项目根；
 * 新建隔离目录前清扫同一配置目录下 pid 已终止的残留，运行中的其他实例不动。
 * 只处理名称完整匹配、是普通目录且带本加载器归属标记的条目，避免误删用户同前缀内容。
 */
function isProcessAlive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  }
  catch (error) {
    // EPERM 表示进程存在但不可发信号，保守视为存活。
    return (error as NodeJS.ErrnoException | undefined)?.code !== 'ESRCH'
  }
}

const WRAPPER_OWNER_FILE = '.weapp-vite-owner'
const WRAPPER_DIR_NAME_RE = new RegExp(
  `^${escapeRegExp(WRAPPER_DIR_PREFIX)}(\\d+)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`,
  'i',
)

async function removeStaleWrapperDirs(configDir: string) {
  let entries: string[]
  try {
    entries = await fs.readdir(configDir)
  }
  catch {
    return
  }
  for (const name of entries) {
    const matched = WRAPPER_DIR_NAME_RE.exec(name)
    if (!matched) {
      continue
    }
    const pid = Number.parseInt(matched[1], 10)
    if (!Number.isInteger(pid) || pid === process.pid || isProcessAlive(pid)) {
      continue
    }
    const target = path.join(configDir, name)
    // 符号链接与同名文件一律保留，只清理加载器自己创建的普通目录。
    const stats = await fs.lstat(target).catch(() => undefined)
    if (!stats?.isDirectory()) {
      continue
    }
    const owner = await fs.readFile(path.join(target, WRAPPER_OWNER_FILE), 'utf8').catch(() => undefined)
    if (owner?.trim() !== matched[1]) {
      continue
    }
    await fs.rm(target, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * 项目依赖目录不可写时，在配置目录内建一个自带空 `node_modules` 的入口目录：
 * Vite 会把最终 bundle 写进这个可写目录的 `.vite-temp`，而运行时 `import()`
 * 仍会继续向上解析到项目自己的依赖。
 */
async function writeIsolatedEsmConfigWrapper(configDir: string, configFile: string) {
  const wrapperDir = path.join(configDir, `${WRAPPER_DIR_PREFIX}${process.pid}-${randomUUID()}`)
  await fs.mkdir(path.join(wrapperDir, 'node_modules'), { recursive: true })
  try {
    // 归属标记使残留清扫可以确认目录由本加载器创建，内容与目录名中的 pid 一致。
    await fs.writeFile(path.join(wrapperDir, WRAPPER_OWNER_FILE), String(process.pid))
    const wrapperPath = await writeEsmConfigWrapper(wrapperDir, configFile)
    return { wrapperDir, wrapperPath }
  }
  catch (error) {
    await fs.rm(wrapperDir, { recursive: true, force: true }).catch(() => {})
    throw error
  }
}

/**
 * 以 ESM 临时入口加载无 `type` 的配置，避免 CJS 配置包把 ESM 外部依赖改成 require。
 */
async function withEsmConfigWrapper<T>(
  configFile: string,
  load: (wrapperPath: string, wrapperRealPath: string) => Promise<T>,
) {
  const configDir = path.dirname(configFile)
  let wrapperDir: string | undefined
  let wrapperPath: string | undefined
  await removeStaleWrapperDirs(configDir)
  try {
    const isolated = await writeIsolatedEsmConfigWrapper(configDir, configFile)
    wrapperDir = isolated.wrapperDir
    wrapperPath = isolated.wrapperPath
  }
  catch (error) {
    // 配置目录不可写时才回退到依赖目录，Vite 本来也会把 bundle 写进它的 .vite-temp。
    const nodeModulesDir = await findNearestDirectory(configDir, 'node_modules')
    if (!nodeModulesDir) {
      throw error
    }
    wrapperPath = await writeEsmConfigWrapper(path.join(nodeModulesDir, '.vite-temp'), configFile)
  }
  const wrapperRealPath = await fs.realpath(wrapperPath).catch(() => wrapperPath)
  try {
    return await load(wrapperPath, wrapperRealPath)
  }
  finally {
    if (wrapperDir) {
      await fs.rm(wrapperDir, { recursive: true, force: true }).catch(() => {})
    }
    else {
      await fs.rm(wrapperPath, { force: true }).catch(() => {})
    }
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
      && (configFile === undefined || await pathExists(resolvedConfigFile))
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
        await assertEsmRetryConfig(resolvedConfigFile)
        return withEsmConfigWrapper(resolvedConfigFile, async (wrapperPath, wrapperRealPath) => {
          const wrapperPaths = wrapperPath === wrapperRealPath ? [wrapperPath] : [wrapperPath, wrapperRealPath]
          // Vite 优先写进入口目录 node_modules 的 .vite-temp，找不到依赖目录时写在入口旁。
          // 配置目录经链接访问时 Node 按真实路径报告 bundle，两种目录都要覆盖。
          const wrapperDirs = [...new Set([path.dirname(wrapperPath), path.dirname(wrapperRealPath)])]
          const bundleDirs = [
            ...new Set(wrapperDirs.flatMap(wrapperDir => [
              path.join(wrapperDir, 'node_modules', '.vite-temp'),
              wrapperDir,
            ])),
          ]
          try {
            const loaded = await loadConfigFromFile(
              configEnv,
              wrapperPath,
              configRoot,
              logLevel,
              createWrapperAwareLogger(logLevel, wrapperPaths, bundleDirs, resolvedConfigFile),
              resolvedConfigLoader,
            )
            return loaded && {
              ...loaded,
              path: resolvedConfigFile,
              dependencies: loaded.dependencies?.filter(dependency => !wrapperPaths.some(wrapper => isSamePath(dependency, wrapper))),
            }
          }
          catch (error) {
            throw rewriteConfigWrapperError(error, wrapperPaths, bundleDirs, resolvedConfigFile)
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
