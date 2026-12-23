import type { OutputAsset, OutputBundle } from 'rolldown'
import { Buffer } from 'node:buffer'
import { posix as path } from 'pathe'
import { isBuiltinComponent } from '../../auto-import-components/builtin'

/**
 * `componentPlaceholder` 静态校验诊断类型。
 */
export type ComponentPlaceholderDiagnosticKind
  = | 'missing-placeholder'
    | 'orphan-placeholder'
    | 'invalid-placeholder-value'
    | 'unavailable-placeholder'

/**
 * `componentPlaceholder` 静态校验诊断项。
 */
export interface ComponentPlaceholderDiagnostic {
  kind: ComponentPlaceholderDiagnosticKind
  file: string
  componentName: string
  placeholder?: string
  ownerPackage?: string
  targetPackage?: string
  message: string
}

/**
 * 分包元信息（用于判定主包、普通分包与独立分包边界）。
 */
export interface ComponentPlaceholderSubPackageInfo {
  root: string
  independent?: boolean
}

/**
 * 校验产物中 `componentPlaceholder` 配置的选项。
 */
export interface ValidateComponentPlaceholdersOptions {
  platform: string
  subPackages?: ComponentPlaceholderSubPackageInfo[]
}

/**
 * 评估单个配置对象中有效占位键集合的选项。
 */
export interface CollectValidComponentPlaceholderNamesOptions {
  owner: string
  config: unknown
  subPackages: ComponentPlaceholderSubPackageInfo[]
  globalUsingComponents?: ReadonlyMap<string, string>
  knownConfigRoutes?: ReadonlySet<string>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeRoute(value: string) {
  return path.normalize(value.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.json$/, ''))
}

function normalizeSubPackageRoot(root: string) {
  return root.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
}

function resolvePackageId(route: string, sortedSubPackageRoots: string[]) {
  const matched = sortedSubPackageRoots.find(root => route === root || route.startsWith(`${root}/`))
  return matched ?? '__main__'
}

function readUsingComponentsMap(config: unknown) {
  const map = new Map<string, string>()
  if (!isRecord(config) || !isRecord(config.usingComponents)) {
    return map
  }

  for (const [name, request] of Object.entries(config.usingComponents)) {
    if (typeof request === 'string' && request.trim() !== '') {
      map.set(name, request.trim())
    }
  }
  return map
}

function resolveComponentTargetRoute(
  ownerRoute: string,
  request: string,
  knownConfigRoutes?: ReadonlySet<string>,
) {
  const normalizedRequest = request.replace(/\\/g, '/').trim()
  if (!normalizedRequest || normalizedRequest.includes('://')) {
    return undefined
  }

  if (normalizedRequest.startsWith('.')) {
    return normalizeRoute(path.join(path.dirname(ownerRoute), normalizedRequest))
  }

  if (normalizedRequest.startsWith('/')) {
    return normalizeRoute(normalizedRequest)
  }

  // 裸模块路径（如 npm 组件包名）默认按当前包/主包 miniprogram_npm 解析；
  // 仅当显式匹配到已知产物配置路由时才归属到对应包，避免误报。
  const normalizedBare = normalizeRoute(normalizedRequest)
  if (knownConfigRoutes?.has(normalizedBare)) {
    return normalizedBare
  }
  return undefined
}

function requiresCrossPackageAsync(options: {
  ownerPackage: string
  ownerIndependent: boolean
  targetPackage: string
}) {
  const { ownerPackage, ownerIndependent, targetPackage } = options
  if (targetPackage === ownerPackage) {
    return false
  }
  if (ownerIndependent) {
    return true
  }
  if (ownerPackage === '__main__') {
    return targetPackage !== '__main__'
  }
  // 普通分包可同步使用主包组件，但不可同步使用其他分包组件。
  return targetPackage !== '__main__'
}

function buildSubPackageIndex(subPackages: ComponentPlaceholderSubPackageInfo[]) {
  const independentRoots = new Set<string>()
  const rootSet = new Set<string>()
  for (const item of subPackages) {
    const root = normalizeSubPackageRoot(item.root)
    if (!root) {
      continue
    }
    rootSet.add(root)
    if (item.independent) {
      independentRoots.add(root)
    }
  }
  const sortedRoots = [...rootSet].sort((left, right) => right.length - left.length)
  return { sortedRoots, independentRoots }
}

function inspectPlaceholderEntry(params: {
  file: string
  ownerRoute: string
  ownerPackage: string
  ownerIndependent: boolean
  componentName: string
  placeholderValue: unknown
  rawPlaceholder: Record<string, unknown>
  usingComponents: ReadonlyMap<string, string>
  globalUsingComponents: ReadonlyMap<string, string>
  sortedRoots: string[]
  knownConfigRoutes?: ReadonlySet<string>
}): { valid: boolean, diagnostic?: ComponentPlaceholderDiagnostic } {
  const {
    file,
    ownerRoute,
    ownerPackage,
    ownerIndependent,
    componentName,
    placeholderValue,
    rawPlaceholder,
    usingComponents,
    globalUsingComponents,
    sortedRoots,
    knownConfigRoutes,
  } = params

  const declaredInOwner = usingComponents.has(componentName)
  const declaredInGlobal = !ownerIndependent && globalUsingComponents.has(componentName)
  if (!declaredInOwner && !declaredInGlobal) {
    return {
      valid: false,
      diagnostic: {
        kind: 'orphan-placeholder',
        file,
        componentName,
        ownerPackage,
        message: `[componentPlaceholder] ${file} 中的占位键 "${componentName}" 未在 usingComponents 中声明，微信运行时不会生效。`,
      },
    }
  }

  if (typeof placeholderValue !== 'string' || placeholderValue.trim() === '') {
    return {
      valid: false,
      diagnostic: {
        kind: 'invalid-placeholder-value',
        file,
        componentName,
        ownerPackage,
        message: `[componentPlaceholder] ${file} 中 "${componentName}" 的占位组件配置无效，必须为非空内置组件名或当前已声明自定义组件名。`,
      },
    }
  }

  const placeholderName = placeholderValue.trim()
  if (isBuiltinComponent(placeholderName)) {
    return { valid: true }
  }

  const localPlaceholderRequest = usingComponents.get(placeholderName)
  const globalPlaceholderRequest = !ownerIndependent ? globalUsingComponents.get(placeholderName) : undefined
  if (!localPlaceholderRequest && !globalPlaceholderRequest) {
    return {
      valid: false,
      diagnostic: {
        kind: 'invalid-placeholder-value',
        file,
        componentName,
        placeholder: placeholderName,
        ownerPackage,
        message: `[componentPlaceholder] ${file} 中 "${componentName}" 指定的占位组件 "${placeholderName}" 既不是内置组件，也未在当前 usingComponents 中声明。`,
      },
    }
  }

  if (placeholderName === componentName || Reflect.has(rawPlaceholder, placeholderName)) {
    return {
      valid: false,
      diagnostic: {
        kind: 'unavailable-placeholder',
        file,
        componentName,
        placeholder: placeholderName,
        ownerPackage,
        message: `[componentPlaceholder] ${file} 中 "${componentName}" 的占位组件 "${placeholderName}" 自身也配置了 componentPlaceholder，违反微信「占位组件必须可立即使用」约束。`,
      },
    }
  }

  const placeholderTargetRoute = localPlaceholderRequest
    ? resolveComponentTargetRoute(ownerRoute, localPlaceholderRequest, knownConfigRoutes)
    : globalPlaceholderRequest
      ? resolveComponentTargetRoute('app', globalPlaceholderRequest, knownConfigRoutes)
      : undefined
  if (placeholderTargetRoute) {
    const placeholderTargetPackage = resolvePackageId(placeholderTargetRoute, sortedRoots)
    if (requiresCrossPackageAsync({
      ownerPackage,
      ownerIndependent,
      targetPackage: placeholderTargetPackage,
    })) {
      return {
        valid: false,
        diagnostic: {
          kind: 'unavailable-placeholder',
          file,
          componentName,
          placeholder: placeholderName,
          ownerPackage,
          targetPackage: placeholderTargetPackage,
          message: `[componentPlaceholder] ${file} 中 "${componentName}" 的占位组件 "${placeholderName}" 位于其他分包（${placeholderTargetPackage}），无法立即使用。`,
        },
      }
    }
  }

  return { valid: true }
}

/**
 * 收集配置对象中经过基础有效性校验的 `componentPlaceholder` 键集合，
 * 供包体组件分析判断是否真正被可用占位组件覆盖。
 */
export function collectValidComponentPlaceholderNames(
  options: CollectValidComponentPlaceholderNamesOptions,
): Set<string> {
  const { owner, config, subPackages, globalUsingComponents = new Map(), knownConfigRoutes } = options
  if (!isRecord(config) || !isRecord(config.componentPlaceholder)) {
    return new Set<string>()
  }

  const ownerRoute = normalizeRoute(owner)
  const { sortedRoots, independentRoots } = buildSubPackageIndex(subPackages)
  const ownerPackage = resolvePackageId(ownerRoute, sortedRoots)
  const ownerIndependent = independentRoots.has(ownerPackage)
  const usingComponents = readUsingComponentsMap(config)
  const rawPlaceholder = config.componentPlaceholder
  const validNames = new Set<string>()

  for (const [componentName, placeholderValue] of Object.entries(rawPlaceholder)) {
    const inspection = inspectPlaceholderEntry({
      file: `${ownerRoute}.json`,
      ownerRoute,
      ownerPackage,
      ownerIndependent,
      componentName,
      placeholderValue,
      rawPlaceholder,
      usingComponents,
      globalUsingComponents,
      sortedRoots,
      knownConfigRoutes,
    })
    if (inspection.valid) {
      validNames.add(componentName)
    }
  }

  return validNames
}

function collectSubPackagesFromAppJson(appConfig: unknown): ComponentPlaceholderSubPackageInfo[] {
  if (!isRecord(appConfig)) {
    return []
  }

  const list = Array.isArray(appConfig.subPackages)
    ? appConfig.subPackages
    : Array.isArray(appConfig.subpackages)
      ? appConfig.subpackages
      : []

  const results: ComponentPlaceholderSubPackageInfo[] = []
  for (const item of list) {
    if (!isRecord(item) || typeof item.root !== 'string') {
      continue
    }
    const root = normalizeSubPackageRoot(item.root)
    if (!root) {
      continue
    }
    results.push({
      root,
      independent: Boolean(item.independent),
    })
  }
  return results
}

function decodeAssetSource(asset: OutputAsset) {
  if (typeof asset.source === 'string') {
    return asset.source
  }
  return Buffer.from(asset.source).toString('utf8')
}

/**
 * 在微信小程序最终产物阶段对页面/组件 JSON 的 `componentPlaceholder` 执行最小非阻断校验：
 * 1) 跨分包（或独立分包跨包）引用自定义组件时缺少 `componentPlaceholder`；
 * 2) `componentPlaceholder` 中存在未在 `usingComponents` 声明的孤立键；
 * 3) 占位值无效（空串/未声明非内置组件）或不可立即使用（链式占位/位于其他分包）。
 */
export function validateBundleComponentPlaceholders(
  bundle: OutputBundle,
  options: ValidateComponentPlaceholdersOptions,
): ComponentPlaceholderDiagnostic[] {
  if (options.platform !== 'weapp') {
    return []
  }

  const jsonEntries = new Map<string, { file: string, config: unknown }>()
  for (const output of Object.values(bundle)) {
    if (output?.type !== 'asset' || !output.fileName.endsWith('.json')) {
      continue
    }
    try {
      const parsed = JSON.parse(decodeAssetSource(output as OutputAsset)) as unknown
      const route = normalizeRoute(output.fileName)
      jsonEntries.set(route, {
        file: output.fileName.replace(/\\/g, '/'),
        config: parsed,
      })
    }
    catch {
      // 跳过非合法 JSON 资产，不影响现有构建流程。
    }
  }

  const appEntry = jsonEntries.get('app')
  const mergedSubPackages = new Map<string, boolean>()
  for (const item of collectSubPackagesFromAppJson(appEntry?.config)) {
    mergedSubPackages.set(item.root, Boolean(item.independent))
  }
  for (const item of options.subPackages ?? []) {
    const root = normalizeSubPackageRoot(item.root)
    if (root) {
      mergedSubPackages.set(root, Boolean(item.independent) || Boolean(mergedSubPackages.get(root)))
    }
  }

  const subPackages: ComponentPlaceholderSubPackageInfo[] = Array.from(
    mergedSubPackages.entries(),
    ([root, independent]) => ({ root, independent }),
  )
  const { sortedRoots, independentRoots } = buildSubPackageIndex(subPackages)
  const globalUsingComponents = readUsingComponentsMap(appEntry?.config)
  const knownConfigRoutes = new Set(jsonEntries.keys())
  const diagnostics: ComponentPlaceholderDiagnostic[] = []

  for (const [ownerRoute, { file, config }] of jsonEntries) {
    if (ownerRoute === 'app' || !isRecord(config)) {
      continue
    }

    const ownerPackage = resolvePackageId(ownerRoute, sortedRoots)
    const ownerIndependent = independentRoots.has(ownerPackage)
    const usingComponents = readUsingComponentsMap(config)
    const rawPlaceholder = isRecord(config.componentPlaceholder) ? config.componentPlaceholder : {}

    for (const [componentName, placeholderValue] of Object.entries(rawPlaceholder)) {
      const inspection = inspectPlaceholderEntry({
        file,
        ownerRoute,
        ownerPackage,
        ownerIndependent,
        componentName,
        placeholderValue,
        rawPlaceholder,
        usingComponents,
        globalUsingComponents,
        sortedRoots,
        knownConfigRoutes,
      })
      if (inspection.diagnostic) {
        diagnostics.push(inspection.diagnostic)
      }
    }

    for (const [componentName, request] of usingComponents) {
      const targetRoute = resolveComponentTargetRoute(ownerRoute, request, knownConfigRoutes)
      if (!targetRoute) {
        continue
      }
      const targetPackage = resolvePackageId(targetRoute, sortedRoots)
      if (!requiresCrossPackageAsync({
        ownerPackage,
        ownerIndependent,
        targetPackage,
      })) {
        continue
      }
      if (!Reflect.has(rawPlaceholder, componentName)) {
        diagnostics.push({
          kind: 'missing-placeholder',
          file,
          componentName,
          ownerPackage,
          targetPackage,
          message: `[componentPlaceholder] ${file} 跨分包引用了 ${targetPackage} 中的组件 "${componentName}"（${request}），但未配置 componentPlaceholder，微信运行时在目标分包未下载时会渲染报错。`,
        })
      }
    }
  }

  return diagnostics
}
