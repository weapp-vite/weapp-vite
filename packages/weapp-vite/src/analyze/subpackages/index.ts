import type { RolldownOutput } from 'rolldown'
import type { CompilerContext } from '../../context'
import type { AnalyzeComponentJsonConfig } from '../components'
import type { AnalyzeSubpackagesResult, ModuleAccumulator, PackageAccumulator, PackageClassifierContext } from './types'
import { createHash } from 'node:crypto'
import { build } from 'vite'
import { createSharedBuildConfig } from '../../runtime/sharedBuildConfig'
import { analyzeComponentUsage, collectAnalyzeComponentJsonConfigs } from '../components'
import { createGlassEaselAnalyzeResult } from '../glassEasel'
import { createArtifactAnalysis } from './artifacts'
import { createAnalyzeBudgetCheck } from './budget'
import { createAnalyzeMetadata } from './metadata'
import { processOutput } from './output'
import { expandVirtualModulePlacements, summarizeModules, summarizePackages, summarizeSubPackages } from './summary'

export type {
  AnalyzeComponentJsonConfig,
  AnalyzeComponentPageUsage,
  AnalyzeComponentSuggestion,
  AnalyzeComponentSuggestionKind,
  AnalyzeComponentUsage,
} from '../components'
export type {
  AnalyzeBudgetConfig,
  AnalyzeHistoryMetadata,
  AnalyzeSubpackagesMetadata,
  AnalyzeSubpackagesResult,
  ModuleInFile,
  ModuleUsage,
  PackageFileEntry,
  PackageReport,
  SubPackageDescriptor,
} from './types'

/** 分包分析的可选产物消费配置。 */
export interface AnalyzeSubpackagesOptions {
  /** 在报告登记每个最终产物后同步接收其内容；省略时分析不会额外保留产物字节。 */
  onArtifact?: (fileName: string, content: string | Uint8Array) => void
}

async function analyzeBuild(ctx: CompilerContext, options?: AnalyzeSubpackagesOptions): Promise<AnalyzeSubpackagesResult> {
  const { configService, scanService, buildService } = ctx

  if (!configService || !scanService || !buildService) {
    throw new Error('analyzeSubpackages 需要先初始化 configService、scanService 和 buildService。')
  }

  await scanService.loadAppEntry()
  const subPackageMetas = scanService.loadSubPackages()

  const subPackageRoots = new Set<string>()
  const independentRoots = new Set<string>()

  for (const meta of subPackageMetas) {
    const root = meta.subPackage.root
    if (root) {
      subPackageRoots.add(root)
      if (meta.subPackage.independent) {
        independentRoots.add(root)
      }
    }
  }

  const classifierContext: PackageClassifierContext = {
    subPackageRoots,
    independentRoots,
  }

  const analysisConfig = configService.merge(
    undefined,
    createSharedBuildConfig(configService, scanService),
    {
      build: {
        write: false,
        watch: null,
      },
    },
  )

  const mainResult = await build(analysisConfig)
  const mainOutputs = Array.isArray(mainResult) ? mainResult : [mainResult]

  const packages = new Map<string, PackageAccumulator>()
  const modules = new Map<string, ModuleAccumulator>()
  const componentJsonConfigs: AnalyzeComponentJsonConfig[] = []

  for (const output of mainOutputs) {
    processOutput(
      output as RolldownOutput,
      'main',
      ctx,
      classifierContext,
      packages,
      modules,
      options?.onArtifact,
    )
    componentJsonConfigs.push(...collectAnalyzeComponentJsonConfigs(output as RolldownOutput))
  }

  for (const root of independentRoots) {
    const output = buildService.getIndependentOutput(root)
    processOutput(
      output,
      'independent',
      ctx,
      classifierContext,
      packages,
      modules,
      options?.onArtifact,
    )
    componentJsonConfigs.push(...collectAnalyzeComponentJsonConfigs(output))
  }

  expandVirtualModulePlacements(modules, packages, classifierContext)
  const subPackages = summarizeSubPackages(subPackageMetas)

  const packageReports = summarizePackages(packages)
  const artifacts = createArtifactAnalysis(packageReports)
  const result: AnalyzeSubpackagesResult = {
    schemaVersion: 2,
    build: {
      id: createHash('sha256').update(JSON.stringify([configService.platform, configService.mode, artifacts.files.map(file => [file.file, file.sha256])])).digest('hex'),
      platform: configService.platform,
      mode: configService.mode,
    },
    artifacts,
    metadata: createAnalyzeMetadata(ctx.configService),
    packages: packageReports,
    modules: summarizeModules(modules),
    subPackages,
    components: analyzeComponentUsage({
      jsonConfigs: componentJsonConfigs,
      subPackages,
    }),
    glassEasel: createGlassEaselAnalyzeResult(ctx),
  }
  result.budgetChecks = createAnalyzeBudgetCheck(result)
  return result
}

export async function analyzeSubpackages(
  ctx: CompilerContext,
  options?: AnalyzeSubpackagesOptions,
): Promise<AnalyzeSubpackagesResult> {
  const output = ctx.runtimeState.build.output
  const { analysisChunks, analysisNativeImports } = output
  output.analysisChunks = new Map()
  output.analysisNativeImports = new Map()
  try {
    const result = await analyzeBuild(ctx, options)
    if (output.analysisNativeImports.size) {
      for (const pkg of result.packages) {
        for (const file of pkg.files) {
          const targets = output.analysisNativeImports.get(file.file)
          if (targets) {
            file.nativeAsyncImports = targets
          }
        }
      }
    }
    return result
  }
  finally {
    output.analysisChunks = analysisChunks
    output.analysisNativeImports = analysisNativeImports
  }
}
