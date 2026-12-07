import { getDynamicImportLiteralToken, getRequireAsyncLiteralToken, getStaticRequireLiteralValue } from '@weapp-vite/ast'
import MagicString from 'magic-string'
import { parse, traverse } from '../../utils/babel'

const MODULE_SYNTAX_RE = /\b(?:import|export|require)\b/

interface ImportSpecifierRange {
  start: number
  end: number
  value: string
}

export function collectChunkImportSpecifiers(code: string): ImportSpecifierRange[] {
  const specifiers: ImportSpecifierRange[] = []
  if (!MODULE_SYNTAX_RE.test(code)) {
    return specifiers
  }

  const add = (node: { start?: number | null, end?: number | null } | null | undefined) => {
    const value = getStaticRequireLiteralValue(node)
    if (value !== null && node?.start != null && node.end != null) {
      specifiers.push({ start: node.start, end: node.end, value })
    }
  }

  traverse(parse(code, { sourceType: 'unambiguous', createImportExpressions: true }), {
    ImportDeclaration: path => add(path.node.source),
    ExportNamedDeclaration: path => add(path.node.source),
    ExportAllDeclaration: path => add(path.node.source),
    ImportExpression(path) {
      const token = getDynamicImportLiteralToken(path.node)
      if (token) {
        specifiers.push(token)
      }
    },
    CallExpression(path) {
      const { callee } = path.node
      const isRequire = callee.type === 'Identifier' && callee.name === 'require'
      // require[async] 不是 require.async；只识别未被本地绑定的加载器。
      const asyncToken = callee.type === 'MemberExpression' && !callee.computed
        ? getRequireAsyncLiteralToken(path.node)
        : null
      if ((isRequire || asyncToken) && !path.scope.getBinding('require')) {
        if (asyncToken) {
          specifiers.push(asyncToken)
        }
        else {
          add(path.node.arguments[0])
        }
      }
    },
  })
  return specifiers
}

function quoteSpecifier(value: string, quote: string) {
  const json = JSON.stringify(value)
  if (quote === '"') {
    return json
  }
  const body = json.slice(1, -1)
  return quote === '`'
    ? `\`${body.replaceAll('`', '\\`').replaceAll('${', '\\${')}\``
    : `'${body.replaceAll('\'', '\\\'')}'`
}

export function rewriteChunkImportRanges(
  code: string,
  replacements: ReadonlyMap<string, string>,
) {
  if (!replacements.size) {
    return undefined
  }
  // 原路径可能被转义，不能仅依赖原始文本命中。
  if (!code.includes('\\')) {
    let hasCandidate = false
    for (const oldPath of replacements.keys()) {
      if (code.includes(oldPath)) {
        hasCandidate = true
        break
      }
    }
    if (!hasCandidate) {
      return undefined
    }
  }

  const specifiers = collectChunkImportSpecifiers(code)
  let rewrite: MagicString | undefined
  for (const { start, end, value } of specifiers) {
    const replacement = replacements.get(value)
    if (replacement !== undefined) {
      rewrite ??= new MagicString(code)
      rewrite.overwrite(start, end, quoteSpecifier(replacement, code[start]!))
    }
  }
  return rewrite
}
