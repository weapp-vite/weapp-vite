import type { File, ObjectExpression } from '@weapp-vite/ast/babelTypes'
import type { EncodedSourceMapLike } from '../../../utils/sourcemap'
import type { JsxDynamicIslandMetadata } from './types'
import * as t from '@weapp-vite/ast/babelTypes'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse as babelParse, generate, traverse } from '../../../utils/babel'
import { JSON_MACROS } from '../../vue/transform/jsonMacros/parse'
import { toStaticObjectKey } from './ast'
import { injectIslandComputed } from './islandScript'
import { resolveSetupFunction } from './setupBindings'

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

function resolveReturnedJsxClosureExpression(expression: t.Expression) {
  if (!t.isArrowFunctionExpression(expression) && !t.isFunctionExpression(expression)) {
    return undefined
  }
  if (t.isJSXElement(expression.body) || t.isJSXFragment(expression.body)) {
    return expression.body
  }
  if (!t.isBlockStatement(expression.body)) {
    return undefined
  }
  const returned = expression.body.body.find(statement => t.isReturnStatement(statement) && statement.argument)
  if (!returned || !t.isReturnStatement(returned)) {
    return undefined
  }
  return returned.argument && (t.isJSXElement(returned.argument) || t.isJSXFragment(returned.argument))
    ? returned.argument
    : undefined
}

function rewriteSetupRenderClosure(node: ObjectExpression) {
  const setup = resolveSetupFunction(node)
  if (!setup || !t.isBlockStatement(setup.body)) {
    return false
  }

  const localNames = new Set<string>()
  for (const param of setup.params) {
    Object.keys(t.getBindingIdentifiers(param)).forEach(name => localNames.add(name))
  }
  for (const statement of setup.body.body) {
    if (t.isVariableDeclaration(statement)) {
      for (const declaration of statement.declarations) {
        Object.keys(t.getBindingIdentifiers(declaration.id)).forEach(name => localNames.add(name))
      }
    }
    else if (t.isFunctionDeclaration(statement) && statement.id) {
      localNames.add(statement.id.name)
    }
  }

  for (const statement of setup.body.body) {
    if (!t.isReturnStatement(statement) || !statement.argument || !t.isExpression(statement.argument)) {
      continue
    }
    const jsx = resolveReturnedJsxClosureExpression(statement.argument)
    if (!jsx) {
      continue
    }

    const captures = new Set<string>()
    const file = t.file(t.program([t.expressionStatement(t.cloneNode(jsx, true) as t.Expression)]))
    traverse(file, {
      ReferencedIdentifier(path) {
        if (localNames.has(path.node.name)) {
          captures.add(path.node.name)
        }
      },
    })
    statement.argument = t.objectExpression([...captures].map(name => (
      t.objectProperty(t.identifier(name), t.identifier(name), false, true)
    )))
    return true
  }
  return false
}

/** 模板剥离与动态岛注入共用同一棵树，保留剩余脚本在输入中的位置。 */
export function prepareJsxScript(
  source: string,
  filename: string,
  islands: JsxDynamicIslandMetadata[] | undefined,
  sourceMaps: boolean,
  templateAst: File | undefined,
  warnings?: string[],
): { code: string, map: EncodedSourceMapLike | null } {
  // 模板分析结束后才修改这棵树；剥离 JSON 宏改变源码时不能沿用旧偏移。
  const ast = templateAst ?? babelParse(source, BABEL_TS_MODULE_PARSER_OPTIONS) as File

  const defineComponentAliases = new Set<string>(['defineComponent', '_defineComponent'])
  const defineComponentDecls = new Map<string, ObjectExpression>()
  let hasDefaultExport = false
  let component: ObjectExpression | undefined
  let removedJsonMacroImport = false

  traverse(ast, {
    noScope: true,
    ImportDeclaration(path) {
      const importSource = path.node.source.value

      if (importSource === 'wevu' || importSource === 'vue') {
        for (const specifier of path.node.specifiers) {
          if (!t.isImportSpecifier(specifier)) {
            continue
          }
          if (!t.isIdentifier(specifier.imported, { name: 'defineComponent' })) {
            continue
          }
          defineComponentAliases.add(specifier.local.name)
        }
      }

      if (importSource !== 'weapp-vite') {
        return
      }

      const retained = path.node.specifiers.filter((specifier) => {
        if (!t.isImportSpecifier(specifier)) {
          return true
        }
        const importedName = t.isIdentifier(specifier.imported)
          ? specifier.imported.name
          : t.isStringLiteral(specifier.imported)
            ? specifier.imported.value
            : ''
        return !JSON_MACROS.has(importedName)
      })

      if (retained.length === path.node.specifiers.length) {
        return
      }

      removedJsonMacroImport = true
      if (retained.length === 0) {
        path.remove()
      }
      else {
        path.node.specifiers = retained
      }
    },
    VariableDeclarator(path) {
      if (!t.isIdentifier(path.node.id) || !path.node.init) {
        return
      }
      if (t.isObjectExpression(path.node.init)) {
        defineComponentDecls.set(path.node.id.name, path.node.init)
        return
      }
      if (!t.isCallExpression(path.node.init)) {
        return
      }
      const callee = path.node.init.callee
      if (!t.isIdentifier(callee) || !defineComponentAliases.has(callee.name)) {
        return
      }
      const first = path.node.init.arguments[0]
      if (t.isObjectExpression(first)) {
        defineComponentDecls.set(path.node.id.name, first)
      }
    },
    ExportDefaultDeclaration(path) {
      hasDefaultExport = true
      const declaration = path.node.declaration
      if (t.isDeclaration(declaration)) {
        return
      }

      if (t.isObjectExpression(declaration)) {
        component = declaration
      }
      else if (t.isCallExpression(declaration) && t.isIdentifier(declaration.callee) && defineComponentAliases.has(declaration.callee.name)) {
        const first = declaration.arguments[0]
        if (t.isObjectExpression(first)) {
          component = first
        }
      }
      else if (t.isIdentifier(declaration)) {
        component = defineComponentDecls.get(declaration.name)
      }
    },
  })

  const removedRender = component && (removeRenderOptionFromObjectExpression(component) || rewriteSetupRenderClosure(component))
  const injected = component && islands?.length && injectIslandComputed(ast.program, component, islands)
  if (hasDefaultExport && !removedRender) {
    warnings?.push(`[JSX 编译] 未在 ${filename} 中移除 render 选项，输出脚本可能包含 JSX。`)
  }

  if (!removedRender && !removedJsonMacroImport && !injected) {
    return { code: source, map: null }
  }

  const { code, map } = generate(ast, { sourceMaps, sourceFileName: filename }, source)
  return { code, map: map as EncodedSourceMapLike | null }
}
