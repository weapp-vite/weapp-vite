import type { ImportMetaDefineRegistry } from '../../../../utils/importMeta'
import MagicString from 'magic-string'
import { parseSync } from 'oxc-parser'
import { walk } from 'oxc-walker'
import { parse as parseSfc } from 'vue/compiler-sfc'
import { parseJsLike, traverse } from '../../../../utils/babel'
import { createCachedImportMetaEnvExpression, createStaticImportMetaValues, getImportMetaEnvMemberDefine, hasImportMetaEnvMemberDefines, parseImportMetaDefineValue, resolveImportMetaEnvExpression } from '../../../../utils/importMeta'

// 只有本插件会改写的形态才触发 AST：裸 import.meta、按路径取值、以及原生 define 无法覆盖的计算属性。
const IMPORT_META_TRIVIA = String.raw`(?:\s|/\*[\s\S]*?\*/|//[^\r\n]*(?:\r?\n|\r))*`
const BARE_IMPORT_META_RE = new RegExp(String.raw`\bimport\.meta\b(?!${IMPORT_META_TRIVIA}(?:\?\.|\.|\[))`)
const PATH_MEMBER_RE = new RegExp(String.raw`\bimport\.meta${IMPORT_META_TRIVIA}(?:\?\.|\.)${IMPORT_META_TRIVIA}(?:url|filename|dirname)\b`)
const COMPUTED_LITERAL_PREFIX = String.raw`${IMPORT_META_TRIVIA}(?:\?\.${IMPORT_META_TRIVIA})?\[${IMPORT_META_TRIVIA}(?:\(${IMPORT_META_TRIVIA})*['"\x60]`
const COMPUTED_MEMBER_RE = new RegExp(String.raw`\bimport\.meta${COMPUTED_LITERAL_PREFIX}(?:env|url|filename|dirname)['"\x60]`)
const ENV_COMPUTED_LITERAL_RE = new RegExp(String.raw`\bimport\.meta${IMPORT_META_TRIVIA}(?:\?\.|\.)${IMPORT_META_TRIVIA}env${COMPUTED_LITERAL_PREFIX}`)

function needsCompatibilityTransform(code: string, options: { importMetaDefineRegistry?: ImportMetaDefineRegistry, nativeEnv?: boolean }) {
  if (!options.nativeEnv) {
    return true
  }
  if (BARE_IMPORT_META_RE.test(code) || PATH_MEMBER_RE.test(code) || COMPUTED_MEMBER_RE.test(code)) {
    return true
  }
  return hasImportMetaEnvMemberDefines(options.importMetaDefineRegistry?.explicitDefineEntries)
    && ENV_COMPUTED_LITERAL_RE.test(code)
}

function hasOwn(source: object, key: PropertyKey) {
  return Object.prototype.hasOwnProperty.call(source, key)
}

function isImportMetaNode(node: any) {
  return node?.type === 'MetaProperty'
    && node.meta?.type === 'Identifier'
    && node.meta.name === 'import'
    && node.property?.type === 'Identifier'
    && node.property.name === 'meta'
}

function getStaticPropertyName(property: any) {
  let node = property
  while (node?.type === 'ParenthesizedExpression') {
    node = node.expression
  }
  if (!node) {
    return undefined
  }
  if (node.type === 'StringLiteral') {
    return node.value
  }
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value
  }
  if (node.type === 'TemplateLiteral' && node.expressions?.length === 0) {
    return node.quasis?.[0]?.value?.cooked
  }
  return undefined
}

function isImportMetaMemberAccess(node: any, propertyName: string) {
  if (!node || (node.type !== 'MemberExpression' && node.type !== 'OptionalMemberExpression')) {
    return false
  }

  if (!isImportMetaNode(node.object)) {
    return false
  }

  if (!node.computed) {
    return node.property?.type === 'Identifier' && node.property.name === propertyName
  }

  return getStaticPropertyName(node.property) === propertyName
}

function getImportMetaEnvPropertyName(node: any) {
  if (!node || (node.type !== 'MemberExpression' && node.type !== 'OptionalMemberExpression')) {
    return undefined
  }
  if (!isImportMetaMemberAccess(node.object, 'env')) {
    return undefined
  }

  if (!node.computed && node.property?.type === 'Identifier') {
    return node.property.name
  }
  return getStaticPropertyName(node.property)
}

function usesNativeEnvDefine(node: any) {
  const env = isImportMetaMemberAccess(node, 'env') ? node : node.object
  return env?.computed === false && node.computed === false
}

function wrapInlineExpression(expression: string) {
  const trimmed = expression.trim()
  return trimmed.startsWith('{') ? `(${trimmed})` : trimmed
}

function toInlineLiteral(value: any) {
  if (value === undefined) {
    return 'undefined'
  }
  if (
    value === null
    || typeof value === 'string'
    || typeof value === 'number'
    || typeof value === 'boolean'
    || Array.isArray(value)
    || typeof value === 'object'
  ) {
    return JSON.stringify(value)
  }

  return 'undefined'
}

function toDefineExpression(value: any) {
  if (typeof value !== 'string') {
    return toInlineLiteral(value)
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return 'undefined'
  }
  // 与原生 define 一致：JSON 字面量按值内联，其余字符串按原样表达式注入并加括号保持优先级。
  const parsed = parseImportMetaDefineValue(trimmed)
  return parsed === trimmed ? `(${trimmed})` : toInlineLiteral(parsed)
}

function resolveEnvMemberValue(envPropertyName: string, options: {
  importMetaDefineRegistry?: ImportMetaDefineRegistry
  nativeEnv?: boolean
}, values: ReturnType<typeof createStaticImportMetaValues>) {
  if (options.nativeEnv) {
    const defineEntry = getImportMetaEnvMemberDefine(options.importMetaDefineRegistry?.explicitDefineEntries, envPropertyName)
    if (defineEntry.defined) {
      return toDefineExpression(defineEntry.value)
    }
  }
  return toInlineLiteral(hasOwn(values.envAccess, envPropertyName) ? values.envAccess[envPropertyName] : undefined)
}

function createImportMetaObjectExpression(values: ReturnType<typeof createStaticImportMetaValues>, envExpression: string) {
  return `({"filename":${JSON.stringify(values.filename)},"url":${JSON.stringify(values.url)},"dirname":${JSON.stringify(values.dirname)},"env":${wrapInlineExpression(envExpression)}})`
}

function resolveNodeRange(node: any) {
  return typeof node?.start === 'number' && typeof node?.end === 'number'
    ? { start: node.start, end: node.end }
    : undefined
}

function intersectsReplacement(
  replacements: Array<{ start: number, end: number, value: string }>,
  start: number,
  end: number,
) {
  return replacements.some(replacement => !(end <= replacement.start || start >= replacement.end))
}

export function replaceImportMetaAccess(code: string, options: {
  importMetaDefineRegistry?: ImportMetaDefineRegistry
  nativeEnv?: boolean
  extension: string
  relativePath: string
}) {
  if (!code.includes('import.meta')) {
    return code
  }
  if (!needsCompatibilityTransform(code, options)) {
    return code
  }

  const values = createStaticImportMetaValues(options)
  // 裸 env 表达式可能来自用户运行时对象；缓存时保留原表达式，JSON 对象形态才合并序列化。
  const envExpression = createCachedImportMetaEnvExpression(
    resolveImportMetaEnvExpression(options.importMetaDefineRegistry?.defineEntries, values.env),
    values.env,
  )
  const importMetaObjectExpression = createImportMetaObjectExpression(values, envExpression)
  const replacements: Array<{ start: number, end: number, value: string }> = []

  function addReplacement(node: any, value: string) {
    const range = resolveNodeRange(node)
    if (!range || intersectsReplacement(replacements, range.start, range.end)) {
      return
    }
    replacements.push({
      start: range.start,
      end: range.end,
      value,
    })
  }

  function handleMemberNode(node: any) {
    const envPropertyName = getImportMetaEnvPropertyName(node)
    if (options.nativeEnv && usesNativeEnvDefine(node) && (envPropertyName !== undefined || isImportMetaMemberAccess(node, 'env'))) {
      return
    }
    if (envPropertyName) {
      addReplacement(node, resolveEnvMemberValue(envPropertyName, options, values))
      return
    }
    if (isImportMetaMemberAccess(node, 'env')) {
      addReplacement(node, wrapInlineExpression(envExpression))
      return
    }
    if (isImportMetaMemberAccess(node, 'url')) {
      addReplacement(node, JSON.stringify(values.url))
      return
    }
    if (isImportMetaMemberAccess(node, 'filename')) {
      addReplacement(node, JSON.stringify(values.filename))
      return
    }
    if (isImportMetaMemberAccess(node, 'dirname')) {
      addReplacement(node, JSON.stringify(values.dirname))
    }
  }

  function handleMetaPropertyNode(node: any, parent: any) {
    if (
      (parent?.type === 'MemberExpression' || parent?.type === 'OptionalMemberExpression')
      && parent.object === node
    ) {
      return
    }
    if (!isImportMetaNode(node)) {
      return
    }
    addReplacement(node, importMetaObjectExpression)
  }

  let parsedWithOxc = false
  try {
    const ext = options.extension.replace(/^\./, '').toLowerCase()
    const oxcFilename = ext === 'tsx' || ext === 'jsx' ? `inline.${ext}` : 'inline.ts'
    const parsed = parseSync(oxcFilename, code, { preserveParens: false })
    if (parsed.errors.length === 0) {
      walk(parsed.program as any, {
        enter(node, parent) {
          if (node.type === 'MemberExpression') {
            handleMemberNode(node)
            return
          }
          if (node.type === 'MetaProperty') {
            handleMetaPropertyNode(node, parent)
          }
        },
      })
      parsedWithOxc = true
    }
  }
  catch {
    // Oxc 解析异常时清空半成品并回退 Babel，保证兼容性不变。
    replacements.length = 0
  }

  if (!parsedWithOxc) {
    const ast = parseJsLike(code)
    traverse(ast as any, {
      MemberExpression(path: any) {
        handleMemberNode(path.node)
      },
      OptionalMemberExpression(path: any) {
        handleMemberNode(path.node)
      },
      MetaProperty(path: any) {
        handleMetaPropertyNode(path.node, path.parent)
      },
    })
  }

  if (replacements.length === 0) {
    return code
  }

  const ms = new MagicString(code)
  for (const replacement of replacements.sort((left, right) => left.start - right.start)) {
    ms.update(replacement.start, replacement.end, replacement.value)
  }

  return ms.toString()
}

export function replaceImportMetaAccessInSfc(source: string, options: {
  importMetaDefineRegistry?: ImportMetaDefineRegistry
  nativeEnv?: boolean
  extension: string
  relativePath: string
}) {
  if (!source.includes('import.meta')) {
    return source
  }
  if (!needsCompatibilityTransform(source, options)) {
    return source
  }

  const { descriptor, errors } = parseSfc(source, {
    filename: 'import-meta.vue',
    ignoreEmpty: false,
  })

  if (errors.length > 0) {
    return source
  }

  const blocks = [descriptor.script, descriptor.scriptSetup].filter((block): block is NonNullable<typeof descriptor.script> => {
    return Boolean(block && !block.src)
  })
  if (blocks.length === 0) {
    return source
  }

  const ms = new MagicString(source)
  let mutated = false
  for (const block of blocks) {
    const nextContent = replaceImportMetaAccess(block.content, options)
    if (nextContent === block.content) {
      continue
    }
    ms.update(block.loc.start.offset, block.loc.end.offset, nextContent)
    mutated = true
  }

  return mutated ? ms.toString() : source
}
