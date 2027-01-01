import type { File, ObjectExpression, Statement } from '@weapp-vite/ast/babelTypes'
import type { EncodedSourceMapLike } from '../../../utils/sourcemap'
import type { JsxIslandPlan } from './types'
import { collectJsxImportedComponentsAndDefaultExportFromBabelAst } from '@weapp-vite/ast'
import * as t from '@weapp-vite/ast/babelTypes'
import { isBuiltinComponent } from '../../../auto-import-components/builtin'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse as babelParse, generate, traverse } from '../../../utils/babel'
import { hyphenate } from '../../../utils/text'
import { JSON_MACROS } from '../../vue/transform/jsonMacros/parse'
import { toStaticObjectKey } from './ast'
import { normalizeCaptureBindings } from './directives'
import { normalizeJsxEntry } from './functionalEntry'
import { injectIslandComputed } from './islandScript'
import { collectSetupLocals, resolveSetupRender } from './setupBindings'

function removeRenderOptionFromObjectExpression(node: ObjectExpression) {
  const nextProps = node.properties.filter((prop) => {
    if (t.isObjectMethod(prop)) {
      return toStaticObjectKey(prop.key) !== 'render'
    }
    if (t.isObjectProperty(prop) && !prop.computed) {
      return toStaticObjectKey(prop.key) !== 'render'
    }
    return true
  })
  const removed = nextProps.length !== node.properties.length
  if (removed) {
    node.properties = nextProps
  }
  return removed
}

function rewriteSetupRenderClosure(node: ObjectExpression) {
  const render = resolveSetupRender(node)
  if (!render) {
    return
  }
  const { setup, expression, statement } = render
  const localNames = collectSetupLocals(setup)
  const captures = new Set<string>()
  if (localNames.size) {
    traverse(t.file(t.program([t.expressionStatement(expression)])), {
      ReferencedIdentifier(path) {
        const name = path.node.name
        if (localNames.has(name) && !path.scope.getBinding(name)) {
          captures.add(name)
        }
      },
    })
  }
  const result = t.objectExpression([...captures].map(name => (
    t.objectProperty(t.identifier(name), t.identifier(name), false, true)
  )))
  if (statement) {
    statement.argument = result
  }
  else {
    setup.body = t.blockStatement([t.returnStatement(result)])
  }
  return result
}

/** 保留在工具脚本中的 .vue 标签没有页面渲染入口；只替换仍指向默认导入的标签引用。 */
function lowerVueHosts(ast: File) {
  const hosts = new Map<string, t.Identifier>()
  traverse(ast, {
    JSXElement(path) {
      const { openingElement, closingElement } = path.node
      if (!t.isJSXIdentifier(openingElement.name) || isBuiltinComponent(openingElement.name.name)) {
        return
      }
      const name = openingElement.name.name
      const binding = path.scope.getBinding(name)?.path
      if (!binding || !binding.parentPath?.isImportDeclaration() || binding.parentPath.node.importKind === 'type'
        || !/\.vue(?:\?|$)/i.test(binding.parentPath.node.source.value)
        || (!binding.isImportDefaultSpecifier() && !(binding.isImportSpecifier() && binding.node.importKind !== 'type'
          && t.isIdentifier(binding.node.imported, { name: 'default' })))) {
        return
      }
      let local = hosts.get(name)
      if (!local) {
        local = path.scope.getProgramParent().generateUidIdentifier(`Host${name}`)
        hosts.set(name, local)
      }
      openingElement.name = t.jsxIdentifier(local.name)
      if (closingElement) {
        closingElement.name = t.jsxIdentifier(local.name)
      }
    },
  })
  if (!hosts.size) {
    return false
  }
  ast.program.body.unshift(t.variableDeclaration('const', Array.from(hosts, ([name, local]) => (
    t.variableDeclarator(local, t.stringLiteral(hyphenate(name)))
  ))))
  return true
}

/** 泛型等含 `<` 的脚本仍需由上游擦除类型。无 `<` 且已有原始映射时，不再生成恒等映射。 */
export function needsJsxTransform(code: string, sourceMaps: boolean, inputMap: EncodedSourceMapLike | null | undefined) {
  return code.includes('<') || (sourceMaps && !inputMap)
}

/** 模板剥离与动态岛注入共用同一棵树，保留剩余脚本在输入中的位置。 */
export function prepareJsxScript(
  source: string,
  filename: string,
  islands: JsxIslandPlan[] | undefined,
  sourceMaps: boolean,
  templateAst: File | undefined,
  warnings?: string[],
  componentEntry = true,
  macroStatements?: readonly Statement[],
): { code: string, map: EncodedSourceMapLike | null } {
  // 模板分析结束后才修改这棵树；剥离 JSON 宏改变源码时不能沿用旧偏移。
  const ast = templateAst ?? babelParse(source, BABEL_TS_MODULE_PARSER_OPTIONS) as File

  const hasModifiers = source.includes('withModifiers')
  if (!templateAst) {
    if (hasModifiers) {
      normalizeCaptureBindings(ast)
    }
    if (componentEntry) {
      normalizeJsxEntry(ast, source, filename)
    }
  }
  const { exportDefaultExpression } = collectJsxImportedComponentsAndDefaultExportFromBabelAst(ast, {
    isDefineComponentSource: source => source === 'wevu' || source === 'vue',
  })
  const component = t.isObjectExpression(exportDefaultExpression) ? exportDefaultExpression : undefined
  let removedJsonMacro = false
  const body = ast.program.body
  for (let i = body.length - 1; i >= 0; i--) {
    const statement = body[i]!
    if (macroStatements?.includes(statement)) {
      removedJsonMacro = true
      body.splice(i, 1)
      continue
    }
    if (!t.isImportDeclaration(statement) || statement.source.value !== 'weapp-vite') {
      continue
    }
    const retained = statement.specifiers.filter((specifier) => {
      if (!t.isImportSpecifier(specifier)) {
        return true
      }
      const imported = specifier.imported
      return !JSON_MACROS.has(t.isIdentifier(imported) ? imported.name : imported.value)
    })
    if (retained.length !== statement.specifiers.length) {
      removedJsonMacro = true
      if (retained.length) {
        statement.specifiers = retained
      }
      else {
        body.splice(i, 1)
      }
    }
  }

  const removedRender = component && removeRenderOptionFromObjectExpression(component)
  const setupResult = component && !removedRender ? rewriteSetupRenderClosure(component) : undefined
  const injected = component && islands?.length && injectIslandComputed(ast.program, component, islands, setupResult)
  if (componentEntry && !removedRender && !setupResult && body.some(statement => t.isExportDefaultDeclaration(statement))) {
    warnings?.push(`[JSX 编译] 未在 ${filename} 中移除 render 选项，输出脚本可能包含 JSX。`)
  }

  const loweredHosts = /\.vue[?'"]/i.test(source) && lowerVueHosts(ast)
  if (!removedRender && !setupResult && !removedJsonMacro && !injected && !hasModifiers && !loweredHosts) {
    return { code: source, map: null }
  }

  const { code, map } = generate(ast, { sourceMaps, sourceFileName: filename }, source)
  return { code, map: map as EncodedSourceMapLike | null }
}
