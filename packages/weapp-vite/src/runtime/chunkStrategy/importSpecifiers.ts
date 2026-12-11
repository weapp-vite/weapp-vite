import { getDynamicImportLiteralToken, getRequireAsyncLiteralToken, getStaticRequireLiteralValue } from '@weapp-vite/ast'
import MagicString from 'magic-string'
import { posix as path } from 'pathe'
import { parse, traverse } from '../../utils/babel'
import { toPosixPath } from '../../utils/path'

const MODULE_SYNTAX_RE = /\b(?:import|export|require)\b/

interface ImportSpecifierRange {
  start: number
  end: number
  value: string
  dynamic: boolean
  loweredDynamic?: boolean
}

export function resolveRelativeChunkSpecifier(fileName: string, specifier: string, hasFile?: (fileName: string) => boolean) {
  const normalized = toPosixPath(specifier)
  if (normalized.startsWith('./') || normalized.startsWith('../')) {
    const base = path.join(path.dirname(fileName), normalized)
    return hasFile
      ? [base, `${base}.js`, `${base}.json`, path.join(base, 'index.js')].find(hasFile) ?? base
      : base
  }
}

export function collectChunkImportSpecifiers(code: string): ImportSpecifierRange[] {
  const specifiers: ImportSpecifierRange[] = []
  if (!MODULE_SYNTAX_RE.test(code)) {
    return specifiers
  }

  const add = (node: { start?: number | null, end?: number | null } | null | undefined, loweredDynamic = false) => {
    const value = getStaticRequireLiteralValue(node)
    if (value !== null && node?.start != null && node.end != null) {
      specifiers.push({ start: node.start, end: node.end, value, dynamic: false, loweredDynamic })
    }
  }

  traverse(parse(code, { sourceType: 'unambiguous', createImportExpressions: true, allowReturnOutsideFunction: true }), {
    ImportDeclaration: path => add(path.node.source),
    ExportNamedDeclaration: path => add(path.node.source),
    ExportAllDeclaration: path => add(path.node.source),
    ImportExpression(path) {
      const token = getDynamicImportLiteralToken(path.node)
      if (token) {
        specifiers.push({ ...token, dynamic: true })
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
          specifiers.push({ ...asyncToken, dynamic: true })
        }
        else {
          const callback = path.findParent(parent => parent.isFunction())
          const thenCall = callback?.parentPath
          const then = thenCall?.isCallExpression() ? thenCall.node.callee : undefined
          const resolve = then?.type === 'MemberExpression' && then.object.type === 'CallExpression'
            ? then.object.callee
            : undefined
          const loweredDynamic = then?.type === 'MemberExpression' && !then.computed
            && then.property.type === 'Identifier' && then.property.name === 'then'
            && resolve?.type === 'MemberExpression' && !resolve.computed
            && resolve.object.type === 'Identifier' && resolve.object.name === 'Promise'
            && resolve.property.type === 'Identifier' && resolve.property.name === 'resolve'
          add(path.node.arguments[0], loweredDynamic)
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
  specifiers?: ImportSpecifierRange[],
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

  let rewrite: MagicString | undefined
  for (const { start, end, value } of specifiers ?? collectChunkImportSpecifiers(code)) {
    const replacement = replacements.get(value)
    if (replacement !== undefined) {
      rewrite ??= new MagicString(code)
      rewrite.overwrite(start, end, quoteSpecifier(replacement, code[start]!))
    }
  }
  return rewrite
}
