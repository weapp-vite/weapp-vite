import type { Expression, ObjectExpression } from '@babel/types'
import type * as t from '@babel/types'
import type {
  JsxAutoComponentAnalysisOptions,
  JsxAutoComponentContext,
  JsxBabelModuleAnalysisOptions,
} from './types'
import * as babelTypes from '@babel/types'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse as babelParse } from '../../babel'
import { getObjectPropertyByKey, resolveRenderableExpression } from '../../babelNodes'
import {
  createJsxImportedComponent,
  defaultIsDefineComponentSource,
  getJsxImportLocalName,
  isJsxDefineComponentImportSpecifier,
} from './shared'

export function defaultResolveBabelComponentExpression(
  declaration: t.Declaration | t.Expression | null,
  defineComponentDecls: Map<string, ObjectExpression>,
  defineComponentAliases: Set<string>,
): Expression | null {
  if (!declaration) {
    return null
  }
  if (babelTypes.isObjectExpression(declaration)) {
    return declaration
  }
  if (
    babelTypes.isCallExpression(declaration)
    && babelTypes.isIdentifier(declaration.callee)
    && defineComponentAliases.has(declaration.callee.name)
  ) {
    const arg = declaration.arguments[0]
    if (babelTypes.isObjectExpression(arg)) {
      return arg
    }
    if (babelTypes.isIdentifier(arg)) {
      return defineComponentDecls.get(arg.name) ?? null
    }
  }
  if (babelTypes.isIdentifier(declaration)) {
    return defineComponentDecls.get(declaration.name) ?? null
  }
  return null
}

export function defaultResolveBabelRenderExpression(componentExpr: Expression) {
  if (!babelTypes.isObjectExpression(componentExpr)) {
    return null
  }

  const renderNode = getObjectPropertyByKey(componentExpr, 'render')
  if (!renderNode) {
    return null
  }

  if (!babelTypes.isObjectMethod(renderNode) && !babelTypes.isObjectProperty(renderNode)) {
    return null
  }

  return resolveRenderableExpression(renderNode)
}

export function collectJsxImportedComponentsAndDefaultExportFromBabelAst(
  ast: t.File,
  options: JsxBabelModuleAnalysisOptions = {},
) {
  const resolvedOptions = {
    isDefineComponentSource: options.isDefineComponentSource ?? defaultIsDefineComponentSource,
    resolveBabelComponentExpression: options.resolveBabelComponentExpression ?? defaultResolveBabelComponentExpression,
  }
  const defineComponentAliases = new Set<string>(['defineComponent', '_defineComponent'])
  const defineComponentDecls = new Map<string, ObjectExpression>()
  const imports = new Map<string, ReturnType<typeof createJsxImportedComponent>>()
  let declaration: t.ExportDefaultDeclaration['declaration'] | undefined

  // 只收集模块作用域，不能让 setup 局部的同名变量替换默认组件。
  for (const node of ast.program.body) {
    if (babelTypes.isImportDeclaration(node)) {
      const source = node.source.value

      if (node.importKind === 'type') {
        continue
      }
      const vue = resolvedOptions.isDefineComponentSource(source)
      for (const specifier of node.specifiers) {
        if ('importKind' in specifier && specifier.importKind === 'type') {
          continue
        }
        const localName = getJsxImportLocalName(specifier)
        if (!localName) {
          continue
        }
        if (vue && isJsxDefineComponentImportSpecifier(specifier)) {
          defineComponentAliases.add(localName)
        }
        else {
          defineComponentAliases.delete(localName)
        }
        if (babelTypes.isImportDefaultSpecifier(specifier)) {
          imports.set(localName, createJsxImportedComponent(localName, source, 'default'))
          continue
        }
        if (!babelTypes.isImportSpecifier(specifier)) {
          continue
        }
        imports.set(localName, createJsxImportedComponent(localName, source, 'named', specifier.imported))
      }
    }
    else if (babelTypes.isExportDefaultDeclaration(node) && !babelTypes.isDeclaration(node.declaration)) {
      declaration = node.declaration
    }
    else {
      const variable = babelTypes.isExportNamedDeclaration(node) ? node.declaration : node
      if ((babelTypes.isFunctionDeclaration(variable) || babelTypes.isClassDeclaration(variable)) && variable.id) {
        defineComponentAliases.delete(variable.id.name)
      }
      if (!babelTypes.isVariableDeclaration(variable)) {
        continue
      }
      for (const item of variable.declarations) {
        if (!babelTypes.isIdentifier(item.id)) {
          continue
        }
        defineComponentAliases.delete(item.id.name)
        const init = item.init
        const value = babelTypes.isCallExpression(init) && babelTypes.isIdentifier(init.callee) && defineComponentAliases.has(init.callee.name)
          ? init.arguments[0]
          : init
        if (babelTypes.isObjectExpression(value)) {
          defineComponentDecls.set(item.id.name, value)
        }
      }
    }
  }

  return {
    importedComponents: [...imports.values()],
    exportDefaultExpression: declaration
      ? resolvedOptions.resolveBabelComponentExpression(declaration, defineComponentDecls, defineComponentAliases)
      : null,
  }
}

export function collectJsxTemplateTagsFromBabelExpression(
  renderExpression: Expression,
  isCollectableTag: (tag: string) => boolean,
) {
  const tags = new Set<string>()

  // 与 Oxc 一致遍历完整表达式，包含属性中的具名插槽和回调中的条件返回。
  babelTypes.traverseFast(renderExpression, (node) => {
    if (!babelTypes.isJSXOpeningElement(node)) {
      return
    }
    const { name } = node
    if (babelTypes.isJSXMemberExpression(name)) {
      return
    }
    const tag = babelTypes.isJSXIdentifier(name) ? name.name : `${name.namespace.name}:${name.name.name}`
    if (isCollectableTag(tag)) {
      tags.add(tag)
    }
  })
  return tags
}

export function collectJsxAutoComponentsWithBabel(source: string, options: Required<JsxAutoComponentAnalysisOptions>): JsxAutoComponentContext {
  const ast = babelParse(source, BABEL_TS_MODULE_PARSER_OPTIONS) as t.File
  const { importedComponents, exportDefaultExpression } = collectJsxImportedComponentsAndDefaultExportFromBabelAst(ast, options)
  if (!exportDefaultExpression) {
    return {
      templateTags: new Set<string>(),
      importedComponents,
    }
  }

  const renderExpression = options.resolveBabelRenderExpression(exportDefaultExpression)
  if (!renderExpression) {
    return {
      templateTags: new Set<string>(),
      importedComponents,
    }
  }

  return {
    templateTags: collectJsxTemplateTagsFromBabelExpression(renderExpression, options.isCollectableTag),
    importedComponents,
  }
}
