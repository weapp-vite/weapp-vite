import type { TagToken } from '@weapp-vite/wxml/core'
import type { ComponentsMap, MpPlatform, WxmlDep } from '../../types'
import type { WxmlToken } from './types'
import { getSupportedMiniProgramDirectivePrefixes } from '@weapp-core/shared'
import { getWxmlPlatformTransformOptions } from '../../platform'
import { getNativeScriptModuleByTag, getScriptModuleImportAttrs, getScriptModuleTagNames, isScriptModuleImportAttr } from '../../utils/wxmlScriptModule'
import { getTemplateImportAttrs, isTemplateImportAttr, shouldNormalizeTemplateImportSource } from '../shared'
import { platformTemplateParser } from '../template/parser'
import { resolveEventDirectiveName } from './events'
import { appendTextTokens, decodeBuildAttribute } from './tokenViews'

const supportedPrefixes = new Set(getSupportedMiniProgramDirectivePrefixes())
const scriptLanguages = new Set(['js', 'ts'])
const scriptExtension = /\.(?:wxs|sjs)(?:\.[jt]s)?$|\.filter\.[jt]s$/i
const directiveName = /^([a-z]+):(if|elif|else|for|for-item|for-index|key)$/
const legacyDirective = /^wx-(if|for)$/
const scriptTagsCache = new Map<MpPlatform, Set<string>>()

function getCachedScriptTags(platform: MpPlatform) {
  let cached = scriptTagsCache.get(platform)
  if (!cached) {
    cached = new Set(getScriptModuleTagNames(platform))
    scriptTagsCache.set(platform, cached)
  }
  return cached
}

function hasBackslashEscapedQuote(source: string, start: number, end: number) {
  let idx = source.indexOf('\\', start)
  while (idx >= 0 && idx + 1 < end) {
    const next = source.charCodeAt(idx + 1)
    if (next === 34 || next === 39) {
      return true
    }
    idx = source.indexOf('\\', idx + 1)
  }
  return false
}

function mayBeEventAttr(attrName: string, isAlipayEventStyle: boolean) {
  const first = attrName.charCodeAt(0)
  if (first === 64) {
    return true
  }
  if (!isAlipayEventStyle) {
    return false
  }
  // alipay 原生事件仅以 bind / catch / capture- / mut-bind: 开头
  return first === 98 || first === 99 || first === 109
}

function kebabCase(name: string) {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2').toLowerCase()
}

interface ScanOptions {
  source: string
  platform: MpPlatform
  excludeComponent: (name: string) => boolean
}

/** 基于共享词法结果分析构建语义，不重新解释模板结构或脚本正文。 */
export function parseWxmlTokens({ source, platform, excludeComponent }: ScanOptions): { token: WxmlToken } {
  const { directivePrefix, eventBindingStyle, normalizeComponentTagName } = getWxmlPlatformTransformOptions(platform)
  const isAlipayEventStyle = eventBindingStyle === 'alipay'
  const scriptTags = getCachedScriptTags(platform)
  const hasBackslash = source.includes('\\')
  const hasAmpersand = source.includes('&')
  const hasColon = source.includes(':')
  // 此消费入口也处理 SFC 生成的 XML，目标平台不决定源码转义层。
  let scanned = platformTemplateParser(platform, 'xml').scan(source)
  if (scanned.diagnostics.length > 0 && hasBackslash && scanned.diagnostics.some(item => item.severity === 'error') && hasBackslashEscapedQuote(source, 0, source.length)) {
    // 仅为旧转义输入保留 GE004 诊断；合法 XML 始终使用第一次扫描的范围。
    const legacy = platformTemplateParser(platform, 'legacy').scan(source)
    if (!legacy.diagnostics.some(item => item.severity === 'error')) {
      scanned = legacy
    }
  }
  if (scanned.diagnostics.length > 0) {
    const fatal = scanned.diagnostics.find(item => item.severity === 'error')
    if (fatal) {
      throw new Error(`[weapp.wxml] ${fatal.start}: ${fatal.message}`)
    }
  }
  const components: ComponentsMap = Object.create(null)
  const autoImportComponents: ComponentsMap = Object.create(null)
  const deps: WxmlDep[] = []
  const templateTokens: NonNullable<WxmlToken['templateTokens']> = []
  const token: WxmlToken = {
    components,
    autoImportComponents,
    deps,
    removalRanges: [],
    commentTokens: [],
    inlineWxsTokens: [],
    scriptModules: [],
    templateTokens,
    wxsImportNormalizeTokens: [],
    removeWxsLangAttrTokens: [],
    templateImportNormalizeTokens: [],
    scriptModuleTagTokens: [],
    eventTokens: [],
    directiveTokens: [],
    tagNameTokens: [],
    glassEaselFindings: [],
    code: source,
  }
  let attributes: Map<TagToken, Record<string, string>> | undefined
  const conditionalStack: number[] = []
  const loops = new Set<number>()
  let loopDepth = 0
  let scriptTag: TagToken | undefined
  let legacyRangeStart = 0

  // 兼容旧索引的关闭事件顺序及起点；基础 tokens 始终提供精确的配对范围。
  const registerComponent = (opening: TagToken, end: number) => {
    const componentName = normalizeComponentTagName ? kebabCase(opening.name) : opening.name
    const range = { start: legacyRangeStart, end }
    ;(autoImportComponents[componentName] ??= []).push(range)
    if (!excludeComponent(opening.name)) {
      ;(components[componentName] ??= []).push(range)
    }
    legacyRangeStart = 0
  }

  const scannedTokens = scanned.tokens
  for (let index = 0; index < scannedTokens.length; index++) {
    const item = scannedTokens[index]!
    if (item.kind === 'comment') {
      const data = source.slice(item.start + 4, item.end - 3)
      if (data.includes('#')) {
        const conditional = /#ifdef\s+(\w+)/.exec(data)
        if (conditional && conditional[1] !== platform) {
          conditionalStack.push(item.start)
        }
        if (/#endif/.test(data)) {
          const start = conditionalStack.pop()
          if (start !== undefined) {
            token.removalRanges.push({ start, end: item.end })
          }
        }
      }
      token.commentTokens.push({ start: item.start, end: item.end, value: '' })
      continue
    }
    if (item.kind === 'script') {
      if (item.end > item.start && scriptTag && scriptLanguages.has(attributes?.get(scriptTag)?.lang ?? '')) {
        token.inlineWxsTokens.push({ start: item.start, end: item.end, value: source.slice(item.start, item.end), ...(scriptTag.name === 'filter' ? { tagName: 'filter' } : {}) })
      }
      continue
    }
    if (item.kind === 'text') {
      const previous = index > 0 ? scannedTokens[index - 1] : undefined
      const start = previous?.kind === 'tag' && previous.closing ? Math.min(previous.end, previous.nameEnd + 1) : item.start
      if (!hasAmpersand) {
        if (item.start < item.end) {
          templateTokens.push({ start, end: item.end, value: source.slice(item.start, item.end) })
        }
      }
      else {
        appendTextTokens(templateTokens, source, start, item.start, item.end)
      }
      continue
    }
    if (item.kind === 'cdata') {
      templateTokens.push({ start: item.start, end: item.end, value: source.slice(item.start + 9, item.end - 3) })
      continue
    }
    if (item.kind !== 'tag') {
      continue
    }
    const name = item.name
    if (item.closing) {
      const opening = item.matching === undefined ? undefined : scannedTokens[item.matching]
      if (opening?.kind === 'tag') {
        registerComponent(opening, Math.min(item.end, item.nameEnd + 1))
      }
      if (item.matching !== undefined && loops.size > 0 && loops.delete(item.matching)) {
        loopDepth--
      }
      if (scriptTags.has(name)) {
        scriptTag = undefined
        if (name !== 'filter' && !getNativeScriptModuleByTag(name, platform)) {
          token.scriptModuleTagTokens.push({ start: item.nameStart, end: item.nameEnd, value: name })
        }
      }
      if (normalizeComponentTagName && /[A-Z]/.test(name)) {
        token.tagNameTokens!.push({ start: item.nameStart, end: item.nameEnd, value: kebabCase(name) })
      }
      continue
    }
    legacyRangeStart = item.start
    const componentName = normalizeComponentTagName ? kebabCase(name) : name
    if (item.selfClosing) {
      registerComponent(item, item.end)
    }
    if (normalizeComponentTagName && componentName !== name) {
      token.tagNameTokens!.push({ start: item.nameStart, end: item.nameEnd, value: componentName })
    }
    const script = scriptTags.has(name)
    const nativeScript = script ? getNativeScriptModuleByTag(name, platform) : undefined
    const importAttrs = script
      ? getScriptModuleImportAttrs(name, platform)
      : (name === 'import' || name === 'include')
          ? getTemplateImportAttrs(name)
          : undefined
    const tagAttrs = item.attributes
    const needAttrMaps = Boolean(script || nativeScript || importAttrs)

    let attrs: Record<string, string> | undefined
    let dependencyAttrs: Record<string, string> | undefined
    let decodedValues: string[] | undefined

    if (needAttrMaps) {
      attrs = Object.create(null) as Record<string, string>
      dependencyAttrs = Object.create(null) as Record<string, string>
      if (script) {
        ;(attributes ??= new Map()).set(item, dependencyAttrs)
      }
      if (tagAttrs.length > 0) {
        decodedValues = Array.from({ length: tagAttrs.length })
        for (let i = 0; i < tagAttrs.length; i++) {
          const attribute = tagAttrs[i]!
          const value = decodeBuildAttribute(attribute)
          decodedValues[i] = value
          if (!Object.hasOwn(attrs, attribute.name)) {
            attrs[attribute.name] = value
          }
          dependencyAttrs[attribute.name] = value
        }
      }
      const nativeSource = nativeScript ? dependencyAttrs[nativeScript.sourceAttribute]?.toLowerCase() ?? '' : ''
      if (nativeScript && (Object.hasOwn(dependencyAttrs, 'lang') || (nativeSource && !nativeSource.endsWith(`.${nativeScript.extension}`)))) {
        throw new Error(`[weapp.wxml] ${item.start}: <${name}> only supports native .${nativeScript.extension} scripts without lang; use the portable script module tag for compiled scripts.`)
      }
      if (script) {
        scriptTag = item.selfClosing ? undefined : item
        token.scriptModules!.push({ attrs, tagName: name })
        if (name !== 'filter' && !nativeScript) {
          token.scriptModuleTagTokens.push({ start: item.nameStart, end: item.nameEnd, value: name })
        }
      }
    }

    if (name === 'include' && loopDepth > 0) {
      token.glassEaselFindings!.push({ code: 'GE003', severity: 'error', message: 'wx:for 作用域内的 <include> 无法向 glass-easel 传递循环变量，请改用 <template>。', start: item.start })
    }

    let hasLoop = false
    for (let i = 0; i < tagAttrs.length; i++) {
      const attribute = tagAttrs[i]!
      const attrName = attribute.name
      if (!hasLoop && (attrName === 'wx:for' || attrName === 'wx-for' || attrName === 'let:for')) {
        hasLoop = true
      }
      const value = decodedValues
        ? decodedValues[i]!
        : hasAmpersand
          ? decodeBuildAttribute(attribute)
          : (attribute.value ?? '')
      const start = attribute.start
      const end = attribute.end
      if (attrName.charCodeAt(0) === 119 && attrName.charCodeAt(2) === 45) {
        const legacy = legacyDirective.exec(attrName)
        if (legacy) {
          token.directiveTokens!.push({ start, end: attribute.nameEnd, value: `${directivePrefix}:${legacy[1]}` })
          token.glassEaselFindings!.push({ code: 'GE002', severity: 'warning', message: `${attrName} 不受 glass-easel 支持，已安全归一化为 ${directivePrefix}:${legacy[1]}。`, start, normalized: true })
        }
      }
      if (hasBackslash && hasBackslashEscapedQuote(source, start, end)) {
        token.glassEaselFindings!.push({ code: 'GE004', severity: 'error', message: '属性仍使用反斜杠转义引号，请改用 &quot;、&apos; 或调整属性外层引号。', start })
      }
      if (!script) {
        templateTokens.push({ start, end: end + 1, value })
      }
      if (importAttrs?.includes(attrName)) {
        deps.push({ name: attrName, value, quote: attribute.quote ?? (attribute.value === undefined ? undefined : null), tagName: name, start, end, attrs: dependencyAttrs! })
        if (isTemplateImportAttr(name, attrName) && shouldNormalizeTemplateImportSource(value)) {
          token.templateImportNormalizeTokens.push({ start: attribute.valueStart!, end: attribute.valueEnd!, value })
        }
      }
      if (mayBeEventAttr(attrName, isAlipayEventStyle)) {
        const event = resolveEventDirectiveName(attrName, platform)
        if (event && event !== attrName) {
          token.eventTokens.push({ start, end: attribute.nameEnd, value: event })
        }
      }
      if (hasColon && attrName.includes(':')) {
        const directive = directiveName.exec(attrName)
        if (directive && directive[1] !== directivePrefix && supportedPrefixes.has(directive[1])) {
          token.directiveTokens!.push({ start, end: attribute.nameEnd, value: `${directivePrefix}:${directive[2]}` })
        }
      }
      if (script && !nativeScript) {
        if (attrName === 'lang' && scriptLanguages.has(value)) {
          token.removeWxsLangAttrTokens.push({ start, end, value })
        }
        const scriptSource = attrs![attrName]
        if (isScriptModuleImportAttr(name, attrName, platform) && scriptSource && (scriptExtension.test(scriptSource) || scriptLanguages.has(attrs!.lang))) {
          token.wxsImportNormalizeTokens.push({ start: attribute.valueStart!, end: attribute.valueEnd!, value: scriptSource, ...(name === 'filter' ? { tagName: 'filter' } : {}) })
        }
      }
    }
    if (hasLoop && !item.selfClosing) {
      loops.add(index)
      loopDepth++
    }
  }
  if (token.removalRanges.length > 1) {
    token.removalRanges.sort((left, right) => right.start - left.start)
  }
  return { token }
}
