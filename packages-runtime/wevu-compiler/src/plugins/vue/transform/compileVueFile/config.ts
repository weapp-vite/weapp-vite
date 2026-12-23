import type { SFCDescriptor } from 'vue/compiler-sfc'
import type { JsonMergeContext } from '../../../../types/json'
import type { AutoImportTagsOptions, AutoUsingComponentsOptions, CompileVueFileOptions, VueTransformResult } from './types'
import { collectVueTemplateTags, isAutoImportCandidateTag } from '../../../../utils/vueTemplateTags'
import { resolveWarnHandler } from '../../../../utils/warn'
import { getMiniProgramTemplatePlatform, wechatPlatform } from '../../compiler/template'
import { normalizeTemplateTagName } from '../../compiler/template/htmlTagMapping'
import { compileConfigBlocks } from '../config'
import { remapTemplateDiagnostics } from './template'

type JsonMerger = (
  target: Record<string, any>,
  source: Record<string, any>,
  stage: JsonMergeContext['stage'],
) => Record<string, any>

function collectTemplateAutoImportTags(template: string, filename: string, warn?: (message: string) => void) {
  const warnHandler = resolveWarnHandler(warn)
  return collectVueTemplateTags(template, {
    filename,
    warnLabel: '自动导入标签',
    warn: (message: string) => warnHandler(message),
    shouldCollect: isAutoImportCandidateTag,
  })
}

function normalizeUsingComponents(config: Record<string, any>) {
  const raw = config.usingComponents
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return
  }
  const usingComponents: Record<string, any> = {}
  for (const [name, from] of Object.entries(raw)) {
    usingComponents[normalizeTemplateTagName(name)] = from
  }
  config.usingComponents = usingComponents
}

/**
 * 将 Vue SFC 配置中的 `componentPlaceholder` 键名及已声明自定义占位组件名对齐为 kebab-case。
 */
function normalizeComponentPlaceholder(config: Record<string, any>) {
  const raw = config.componentPlaceholder
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return
  }
  const usingComponents = (
    config.usingComponents
    && typeof config.usingComponents === 'object'
    && !Array.isArray(config.usingComponents)
  )
    ? config.usingComponents as Record<string, unknown>
    : undefined
  const componentPlaceholder: Record<string, any> = {}
  for (const [name, placeholder] of Object.entries(raw)) {
    const normalizedKey = normalizeTemplateTagName(name)
    let normalizedValue = placeholder
    if (typeof placeholder === 'string' && usingComponents) {
      const candidate = normalizeTemplateTagName(placeholder)
      if (Reflect.has(usingComponents, candidate)) {
        normalizedValue = candidate
      }
    }
    componentPlaceholder[normalizedKey] = normalizedValue
  }
  config.componentPlaceholder = componentPlaceholder
}

export async function compileConfigPhase(params: {
  pageContext?: { options: CompileVueFileOptions | undefined, source: string }
  descriptor: Pick<SFCDescriptor, 'template' | 'customBlocks'>
  filename: string
  autoUsingComponentsMap: Record<string, string>
  autoImportTagsMap?: Record<string, string>
  autoUsingComponents: AutoUsingComponentsOptions | undefined
  autoImportTags: AutoImportTagsOptions | undefined
  jsonDefaults: Record<string, any> | undefined
  mergeJson: JsonMerger
  scriptSetupMacroConfig: Record<string, any> | undefined
  result: VueTransformResult
  warn?: (message: string) => void
}) {
  const {
    descriptor,
    filename,
    autoUsingComponentsMap,
    autoImportTagsMap: precomputedAutoImportTagsMap,
    autoUsingComponents,
    autoImportTags,
    jsonDefaults,
    mergeJson,
    scriptSetupMacroConfig,
    result,
    warn,
  } = params

  let configObj: Record<string, any> | undefined
  if (descriptor.customBlocks.some(b => b.type === 'json')) {
    const configResult = await compileConfigBlocks(descriptor.customBlocks, filename, {
      merge: (target, source) => mergeJson(target, source, 'json-block'),
    })
    if (configResult) {
      try {
        configObj = JSON.parse(configResult)
      }
      catch {
        configObj = {}
      }
    }
  }

  const explicitRenderer = scriptSetupMacroConfig && Object.hasOwn(scriptSetupMacroConfig, 'renderer')
    ? scriptSetupMacroConfig.renderer
    : configObj?.renderer
  const autoImportTagsMap: Record<string, string> = precomputedAutoImportTagsMap
    ? { ...precomputedAutoImportTagsMap }
    : {}
  if (!precomputedAutoImportTagsMap && autoImportTags && descriptor.template) {
    const tags = collectTemplateAutoImportTags(descriptor.template.content, filename, autoImportTags.warn ?? warn)
    for (const tag of tags) {
      let resolved: { name: string, from: string } | undefined
      try {
        resolved = await autoImportTags.resolveUsingComponent!(tag, filename)
      }
      catch {
        resolved = undefined
      }

      if (!resolved?.from) {
        continue
      }

      autoImportTagsMap[resolved.name || tag] = resolved.from
    }
  }

  const shouldMergeUsingComponents = Object.keys(autoUsingComponentsMap).length > 0 || Object.keys(autoImportTagsMap).length > 0

  if (shouldMergeUsingComponents) {
    const existingRaw = configObj?.usingComponents
    const usingComponents: Record<string, string> = {}
    if (existingRaw && typeof existingRaw === 'object' && !Array.isArray(existingRaw)) {
      for (const [name, from] of Object.entries(existingRaw)) {
        usingComponents[normalizeTemplateTagName(name)] = from as string
      }
    }

    for (const [name, from] of Object.entries(autoImportTagsMap)) {
      const normalizedName = normalizeTemplateTagName(name)
      if (Reflect.has(usingComponents, normalizedName) && usingComponents[normalizedName] !== from) {
        autoImportTags?.warn?.(
          `[Vue 编译] usingComponents 冲突：${filename} 中 <json>.usingComponents['${normalizedName}']='${usingComponents[normalizedName]}' 将被模板标签自动引入覆盖为 '${from}'`,
        )
      }
      usingComponents[normalizedName] = from
    }

    for (const [name, from] of Object.entries(autoUsingComponentsMap)) {
      const normalizedName = normalizeTemplateTagName(name)
      if (Reflect.has(usingComponents, normalizedName) && usingComponents[normalizedName] !== from) {
        autoUsingComponents?.warn?.(
          `[Vue 编译] usingComponents 冲突：${filename} 中 <json>.usingComponents['${normalizedName}']='${usingComponents[normalizedName]}' 将被 <script setup> 导入覆盖为 '${from}'`,
        )
      }
      usingComponents[normalizedName] = from
    }

    configObj = mergeJson(configObj ?? {}, { usingComponents }, 'auto-using-components')
  }

  if (result.componentGenerics && Object.keys(result.componentGenerics).length > 0) {
    const existing = configObj?.componentGenerics
    const componentGenerics: Record<string, any> = (existing && typeof existing === 'object' && !Array.isArray(existing))
      ? existing
      : {}
    for (const [key, value] of Object.entries(result.componentGenerics)) {
      componentGenerics[key] = value
    }
    configObj = mergeJson(configObj ?? {}, { componentGenerics }, 'component-generics')
  }

  if (jsonDefaults && Object.keys(jsonDefaults).length > 0) {
    configObj = mergeJson(configObj ?? {}, jsonDefaults, 'defaults')
  }

  if (scriptSetupMacroConfig && Object.keys(scriptSetupMacroConfig).length > 0) {
    configObj = mergeJson(configObj ?? {}, scriptSetupMacroConfig, 'macro')
  }

  if (configObj) {
    normalizeUsingComponents(configObj)
    normalizeComponentPlaceholder(configObj)
  }

  if (configObj && Object.keys(configObj).length > 0) {
    result.config = JSON.stringify(configObj, null, 2)
  }

  const options = params.pageContext?.options
  if (explicitRenderer !== 'skyline' || configObj?.renderer !== 'skyline'
    || !options?.isPage || options.isApp || !descriptor.template
    || (options.template?.platform ?? getMiniProgramTemplatePlatform()) !== wechatPlatform
    || configObj.usingComponents?.navigator) {
    return
  }

  const targets = []
  for (const entry of result.meta?.templateTags ?? []) {
    if (!entry.navigatorChildLoc || !entry.loc || configObj.usingComponents?.[entry.tag]) {
      continue
    }
    targets.push({ tag: entry.tag, filename: entry.filename, loc: descriptor.template.src ? entry.loc : entry.navigatorChildLoc })
  }
  if (targets.length && !descriptor.template.src && params.pageContext) {
    remapTemplateDiagnostics(targets, descriptor.template.loc.start, params.pageContext.source)
  }
  for (const { tag, filename, loc } of targets) {
    const { line, column } = loc.start
    const message = `[WV1012] ${filename}:${line}:${column} 微信 Skyline 下 <navigator> 是文本节点，不能直接包含 <${tag}>。请改用 <text>，或将 <${tag}> 移到 <navigator> 外。`
    result.diagnostics ??= []
    result.diagnostics.push({ filename, loc, code: 'WV1012', severity: 'warning', source: 'template', message })
    warn?.(message)
  }
}
