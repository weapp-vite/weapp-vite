import type { PackageJson } from 'pkg-types'
import type { MutableCompilerContext } from '../../../context'
import type { ConfigService } from '../../config/types'
import { getPackageInfoSync } from 'local-pkg'
import { getPlatformNpmDistDirName, resolveMiniPlatformWithDefault } from '../../../platform'
import { packageSearchOptions } from '../packageResolution'

const DEFAULT_NPM_STRATEGY = 'explicit'

interface NpmDependencyContext {
  configService?: Partial<Pick<ConfigService, 'cwd' | 'weappViteConfig' | 'pluginOnly'>>
}

function dedupeDependencies(dependencies: string[]) {
  return [...new Set(dependencies)]
}

function matchDependencyName(patterns: (string | RegExp)[], dep: string) {
  return patterns.some((pattern) => {
    if (typeof pattern === 'string') {
      return pattern === dep
    }

    pattern.lastIndex = 0
    return pattern.test(dep)
  })
}

function createDependencyRecord(dependencies: string[]) {
  if (dependencies.length === 0) {
    return undefined
  }

  return Object.fromEntries(
    dependencies.map(dep => [dep, '*']),
  ) as Record<string, string>
}

function resolveNpmStrategy(ctx: NpmDependencyContext) {
  return ctx.configService?.weappViteConfig?.npm?.strategy ?? DEFAULT_NPM_STRATEGY
}

function resolveConfiguredDependencyPatterns(ctx: NpmDependencyContext) {
  const npmConfig = ctx.configService?.weappViteConfig?.npm
  const patterns: (string | RegExp)[] = [...npmConfig?.include ?? []]

  if (ctx.configService?.pluginOnly) {
    if (Array.isArray(npmConfig?.pluginPackage?.dependencies)) {
      patterns.push(...npmConfig.pluginPackage.dependencies)
    }
    return patterns
  }

  if (Array.isArray(npmConfig?.mainPackage?.dependencies)) {
    patterns.push(...npmConfig.mainPackage.dependencies)
  }

  for (const config of Object.values((npmConfig?.subPackages ?? {}) as Record<string, { dependencies?: (string | RegExp)[] } | undefined>)) {
    if (Array.isArray(config?.dependencies)) {
      patterns.push(...config.dependencies)
    }
  }

  return patterns
}

function resolveDeclaredDependencies(pkgJson: PackageJson) {
  return dedupeDependencies([
    ...Object.keys(pkgJson.dependencies ?? {}),
    ...Object.keys(pkgJson.devDependencies ?? {}),
  ])
}

function isMiniprogramPackage(pkg: PackageJson) {
  return Reflect.has(pkg, 'miniprogram') && typeof pkg.miniprogram === 'string'
}

let activePackageFacts: Map<string, boolean> | undefined

/** 只在一次同步配置合并中共享包类型；子工程、下次合并和异步构建各自重新查询。 */
export function withNpmPackageFacts<T>(merge: () => T): T {
  const previous = activePackageFacts
  activePackageFacts = new Map()
  try {
    return merge()
  }
  finally {
    activePackageFacts = previous
  }
}

function resolveMiniprogramCandidateDependenciesSync(
  allDependencies: string[],
  cwd?: string,
) {
  const search = packageSearchOptions(cwd)
  const facts = activePackageFacts
  return allDependencies.filter((dep) => {
    const key = facts && search ? JSON.stringify([search.paths[0], dep]) : undefined
    const known = key ? facts?.get(key) : undefined
    if (typeof known === 'boolean') {
      return known
    }
    try {
      const info = getPackageInfoSync(dep, search)
      if (!info) {
        return false
      }
      const value = isMiniprogramPackage(info.packageJson)
      if (key) {
        facts?.set(key, value)
      }
      return value
    }
    catch {
      return false
    }
  })
}

function resolveMainPackageDependencyPatterns(ctx: MutableCompilerContext) {
  return ctx.configService?.weappViteConfig?.npm?.mainPackage?.dependencies
}

function resolvePluginPackageDependencyPatterns(ctx: MutableCompilerContext) {
  return ctx.configService?.weappViteConfig?.npm?.pluginPackage?.dependencies
}

export function resolveTargetDependencies(
  allDependencies: string[],
  patterns?: false | (string | RegExp)[],
) {
  if (patterns === false) {
    return []
  }

  if (!Array.isArray(patterns)) {
    return allDependencies
  }

  const selected = new Set<string>()
  for (const dep of allDependencies) {
    if (matchDependencyName(patterns, dep)) {
      selected.add(dep)
    }
  }

  for (const pattern of patterns) {
    if (typeof pattern === 'string') {
      selected.add(pattern)
    }
  }

  return [...selected]
}

export function resolveNpmBuildCandidateDependenciesSync(
  ctx: NpmDependencyContext,
  pkgJson: PackageJson,
  resolveFrom = ctx.configService?.cwd,
) {
  if (resolveNpmStrategy(ctx) === 'legacy') {
    return Object.keys(pkgJson.dependencies ?? {})
  }

  const declaredDependencies = resolveDeclaredDependencies(pkgJson)
  const configuredPatterns = resolveConfiguredDependencyPatterns(ctx)
  const explicitlyIncludedDependencies = resolveTargetDependencies(declaredDependencies, configuredPatterns)
  const miniprogramDependencies = resolveMiniprogramCandidateDependenciesSync(
    declaredDependencies,
    resolveFrom,
  )

  return dedupeDependencies([
    ...miniprogramDependencies,
    ...explicitlyIncludedDependencies,
  ])
}

export function resolveNpmBuildCandidateDependencyRecordSync(
  ctx: NpmDependencyContext,
  pkgJson?: PackageJson,
) {
  if (!pkgJson) {
    return undefined
  }
  return createDependencyRecord(resolveNpmBuildCandidateDependenciesSync(ctx, pkgJson))
}

export function hasLocalSubPackageNpmConfig(ctx: MutableCompilerContext) {
  const npmSubPackages = ctx.configService?.weappViteConfig?.npm?.subPackages
  if (npmSubPackages && Object.values(npmSubPackages as Record<string, { dependencies?: (string | RegExp)[] } | undefined>).some(config => Array.isArray(config?.dependencies) && config.dependencies.length > 0)) {
    return true
  }
  return false
}

export function resolveNpmDistDirName(configService?: MutableCompilerContext['configService']) {
  return getPlatformNpmDistDirName(resolveMiniPlatformWithDefault(configService?.platform), {
    alipayNpmMode: configService?.weappViteConfig?.npm?.alipayNpmMode,
  })
}

export function resolveMainBuildDependencyPatterns(ctx: MutableCompilerContext) {
  return ctx.configService?.pluginOnly
    ? resolvePluginPackageDependencyPatterns(ctx)
    : resolveMainPackageDependencyPatterns(ctx)
}

export function dedupeNpmDependencies(dependencies: string[]) {
  return dedupeDependencies(dependencies)
}

export function resolveConfiguredNpmDependencyPatterns(ctx: MutableCompilerContext) {
  return resolveConfiguredDependencyPatterns(ctx)
}

export function resolveDeclaredNpmDependencies(pkgJson: PackageJson) {
  return resolveDeclaredDependencies(pkgJson)
}

export function resolveNpmStrategyMode(ctx: MutableCompilerContext) {
  return resolveNpmStrategy(ctx)
}
