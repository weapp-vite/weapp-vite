import type { PluginContext } from 'rolldown'
import type { AstEngineName } from '../../../../ast'
import type { CompilerContext } from '../../../../context'
import type { WxmlDep } from '../../../../types'
import type { ReExportResolutionCache } from '../../../../utils/reExport'
import type { ScriptSetupAnalyzer } from './scriptSetupAnalysis'
import { removeExtensionDeep } from '@weapp-core/shared'
import { fs } from '@weapp-core/shared/fs'
import { collectScriptSetupImportsFromCode, resolveSetupImportEngine } from '../../../../ast'
import logger from '../../../../logger'
import { collectVueTemplateTags, isAutoImportCandidateTag, VUE_COMPONENT_TAG_RE } from '../../../../utils/vueTemplateTags'
import { UniAppCompatibilityTransformError } from '../../../uniApp'
import { rebaseSfcTemplateDependency, resolveSfcBlockSource } from '../../../utils/sfcTemplateDependencies'
import { collectTemplateDependencySources } from '../../../utils/templateDependencies'
import { createReadAndParseSfcOptions, readAndParseSfc } from '../../../utils/vueSfc'
import { collectSfcTemplateDependencies } from '../../../utils/vueTemplateDependencies'
import { resolveUsingComponentReference } from '../../../vue/transform/usingComponentResolver'
import { createScriptSetupAnalyzer } from './scriptSetupAnalysis'
import { collectComponentTagInfo } from './scriptSetupAnalysis/componentTags'
import { ensureTemplateScanned } from './watch'

interface ResolvedScriptSetupUsingComponent {
  localName: string
  importSource: string
  resolvedId?: string
  from?: string
  templateTags: readonly string[]
}

const TEMPLATE_COMPONENT_TAG_HINT_RE = /<\s*(?:[A-Z_$]|[a-z][\w$]*-)/
const EXTERNAL_TEMPLATE_HINT_RE = /<template\b(?:[^>"']|"[^"]*"|'[^']*')+\bsrc\s*=/i
const NATIVE_TEMPLATE_DEPENDENCY_HINT_RE = /<\s*(?:import|include|wxs|sjs|qs|jds|filter)\b/i

function hasTemplateComponentTagHint(source: string) {
  return TEMPLATE_COMPONENT_TAG_HINT_RE.test(source)
    || EXTERNAL_TEMPLATE_HINT_RE.test(source)
    || NATIVE_TEMPLATE_DEPENDENCY_HINT_RE.test(source)
}

function collectVueTemplateComponentTagInfo(template: string, filename: string) {
  const templateTags = collectVueTemplateTags(template, {
    filename,
    warnLabel: '自动 usingComponents',
    shouldCollect: tag => VUE_COMPONENT_TAG_RE.test(tag) || isAutoImportCandidateTag(tag),
  })
  return collectComponentTagInfo(templateTags)
}

export function collectVueTemplateComponentNames(template: string, filename: string) {
  return collectVueTemplateComponentTagInfo(template, filename).componentNames
}

export function collectVueTemplateAutoImportTags(template: string, filename: string) {
  return collectVueTemplateTags(template, {
    filename,
    warnLabel: '自动导入标签',
    shouldCollect: isAutoImportCandidateTag,
  })
}

export function collectScriptSetupImports(
  scriptSetup: string,
  templateComponentNames: Set<string>,
  options?: {
    astEngine?: AstEngineName
  },
) {
  return collectScriptSetupImportsFromCode(scriptSetup, templateComponentNames, options)
}

export async function scanTemplateEntry(
  pluginCtx: PluginContext,
  id: string,
  scanTemplateEntryFn: (templateEntry: string) => Promise<void>,
  existsCache: Map<string, boolean>,
  ttlMs: number,
  platform?: CompilerContext['configService']['platform'],
) {
  return ensureTemplateScanned(pluginCtx, id, scanTemplateEntryFn, existsCache, ttlMs, platform)
}

export async function applyScriptSetupUsingComponents(options: {
  pluginCtx: PluginContext
  vueEntryPath: string
  source?: string
  templatePath: string
  json: any
  configService: CompilerContext['configService']
  wxmlService?: CompilerContext['wxmlService']
  moduleGraphService?: CompilerContext['moduleGraphService']
  ownerId?: string
  reExportResolutionCache: ReExportResolutionCache
  externalComponentEntryMap?: Map<string, string>
  scriptSetupAnalyzer?: ScriptSetupAnalyzer
}) {
  const {
    pluginCtx,
    vueEntryPath,
    source,
    templatePath,
    json,
    configService,
    wxmlService,
    moduleGraphService,
    ownerId = vueEntryPath,
    reExportResolutionCache,
    externalComponentEntryMap,
    scriptSetupAnalyzer = createScriptSetupAnalyzer(),
  } = options

  async function publishTemplateDependencies(deps: WxmlDep[], components: Record<string, { start: number, end: number }[]>) {
    if (templatePath || !wxmlService) {
      return
    }
    // XML token 只归编译后模板所有；原始 Vue 入口只发布依赖与组件事实。
    // 冷构建的自动组件合成必须等待 import/include 的递归扫描完成。
    await wxmlService.setTokenDeps?.(vueEntryPath, deps)
    wxmlService.setWxmlComponentsMap(vueEntryPath, components)
    const dependencies = collectTemplateDependencySources(wxmlService, vueEntryPath)
    moduleGraphService?.replaceEntryDependencies(ownerId, 'template', dependencies.template)
    moduleGraphService?.replaceEntryDependencies(ownerId, 'wxs', dependencies.wxs)
  }

  try {
    if (source !== undefined && !hasTemplateComponentTagHint(source)) {
      scriptSetupAnalyzer.discard(vueEntryPath)
      await publishTemplateDependencies([], {})
      return
    }

    const parseOptions = createReadAndParseSfcOptions(pluginCtx, configService, source === undefined ? undefined : { source })
    const { descriptor, errors } = await readAndParseSfc(vueEntryPath, parseOptions)
    if (errors?.length || !descriptor?.template) {
      scriptSetupAnalyzer.discard(vueEntryPath)
      await publishTemplateDependencies([], {})
      return
    }
    const scriptSource = resolveSfcBlockSource(parseOptions?.resolveSrc, descriptor.scriptSetup?.src, vueEntryPath) ?? vueEntryPath
    const template = descriptor.template.content
    const templateSource = resolveSfcBlockSource(parseOptions?.resolveSrc, descriptor.template.src ?? undefined, vueEntryPath)
    const deps = collectSfcTemplateDependencies(descriptor.template, configService.platform)
      .map(dep => rebaseSfcTemplateDependency(dep, templateSource, vueEntryPath))
    const analysis = scriptSetupAnalyzer.analyze({
      filename: vueEntryPath,
      template,
      scriptSetup: descriptor.scriptSetup?.content,
      astEngine: resolveSetupImportEngine(configService.weappViteConfig),
    })
    const components = Object.fromEntries(
      analysis.autoImportTags.map(tag => [tag, [{ start: 0, end: 0 }]]),
    )
    await publishTemplateDependencies(deps, components)

    const imports = analysis.imports
    if (imports.length) {
      const usingComponents: Record<string, string> = (
        json && typeof json.usingComponents === 'object' && json.usingComponents && !Array.isArray(json.usingComponents)
          ? json.usingComponents
          : {}
      )

      const resolvedImports = await Promise.all(imports.map(async ({ localName, importSource, importedName, kind, templateTags }) => {
        const { resolvedId, from: resolvedFrom } = await resolveUsingComponentReference(
          pluginCtx,
          configService,
          reExportResolutionCache,
          importSource,
          scriptSource,
          {
            localName,
            kind,
            importedName,
            fallbackRelativeImporterDir: true,
          },
        )
        return {
          localName,
          importSource,
          resolvedId,
          from: resolvedFrom,
          templateTags,
        } satisfies ResolvedScriptSetupUsingComponent
      }))

      for (const { importSource, resolvedId, from: resolvedFrom, templateTags } of resolvedImports) {
        let from = resolvedFrom

        if (!from && importSource.startsWith('/')) {
          from = removeExtensionDeep(importSource)
        }

        if (!from) {
          continue
        }

        for (const tag of templateTags) {
          if (Reflect.has(usingComponents, tag) && usingComponents[tag] !== from) {
            logger.warn(
              `[自动 usingComponents] 冲突：${vueEntryPath} 中 usingComponents['${tag}']='${usingComponents[tag]}' 将被 <script setup> 导入覆盖为 '${from}'`,
            )
          }
          usingComponents[tag] = from
        }

        if (resolvedId) {
          externalComponentEntryMap?.set(removeExtensionDeep(from).replace(/^\/+/, ''), resolvedId)
        }
      }

      json.usingComponents = usingComponents
    }
  }
  catch (error) {
    scriptSetupAnalyzer.discard(vueEntryPath)
    if (error instanceof UniAppCompatibilityTransformError) {
      throw error
    }
    const missingEntry = error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT'
    if (missingEntry && configService?.isDev && !await fs.pathExists(vueEntryPath)) {
      return
    }
    const message = error instanceof Error ? error.message : String(error)
    logger.warn(`[自动 usingComponents] 解析失败：${vueEntryPath}：${message}`)
  }
}
