import type { NodePath } from '@weapp-vite/ast/babelTraverse'
import type { File, FunctionDeclaration, ReturnStatement } from '@weapp-vite/ast/babelTypes'
import type { StaticTemplateCompileResult, StaticTemplateRoot } from './types'
import { BABEL_TS_MODULE_PARSER_OPTIONS, generate, parse, traverse } from '@weapp-vite/ast'
import * as t from '@weapp-vite/ast/babelTypes'
import { renderStaticTemplate } from './render'
import { ReactStaticTemplateUnsupportedError } from './types'

const REACT_RUNTIME_MODULE_ID = '@weapp-vite/react'
const HOST_COMPONENT_TAGS = {
  Button: 'button',
  Input: 'input',
  Text: 'text',
  View: 'view',
}

export class ReactNativeBridgeStaticError extends Error {
  constructor(filename: string, cause: unknown) {
    const message = cause instanceof Error ? cause.message : String(cause)
    super(`[react] ${filename} 使用了原生组件 bridge，组件结构必须可静态分析：${message}`, { cause })
    this.name = 'ReactNativeBridgeStaticError'
  }
}

function collectRuntimeImportNames(ast: File, importedName: string) {
  const names = new Set<string>()
  for (const statement of ast.program.body) {
    if (!t.isImportDeclaration(statement) || statement.importKind === 'type' || statement.source.value !== REACT_RUNTIME_MODULE_ID) {
      continue
    }
    for (const specifier of statement.specifiers) {
      if (t.isImportSpecifier(specifier) && specifier.importKind !== 'type' && t.isIdentifier(specifier.imported, { name: importedName })) {
        names.add(specifier.local.name)
      }
    }
  }
  return names
}

/** 宿主组件由导入来源决定；同名的第三方或本地组件不是宿主元素。 */
function collectHostComponentTags(ast: File) {
  const tags = new Map<string, string>()
  for (const [importedName, tag] of Object.entries(HOST_COMPONENT_TAGS)) {
    for (const localName of collectRuntimeImportNames(ast, importedName)) {
      tags.set(localName, tag)
    }
  }
  return tags
}

function collectNativeComponentTags(ast: File, factoryNames: Set<string>) {
  const tags = new Map<string, string>()
  for (const statement of ast.program.body) {
    const declaration = t.isVariableDeclaration(statement)
      ? statement
      : t.isExportNamedDeclaration(statement) && t.isVariableDeclaration(statement.declaration)
        ? statement.declaration
        : undefined
    if (!declaration) {
      continue
    }
    for (const item of declaration.declarations) {
      if (
        !t.isIdentifier(item.id)
        || !t.isCallExpression(item.init)
        || !t.isIdentifier(item.init.callee)
        || !factoryNames.has(item.init.callee.name)
      ) {
        continue
      }
      const [tagArgument] = item.init.arguments
      if (!t.isStringLiteral(tagArgument) || !tagArgument.value) {
        throw new Error('createNativeComponent 的 tagName 必须是非空字符串字面量')
      }
      tags.set(item.id.name, tagArgument.value)
    }
  }
  return tags
}

function collectNativeBridgeContext(ast: File) {
  const factoryNames = collectRuntimeImportNames(ast, 'createNativeComponent')
  return {
    nativeComponentTags: collectNativeComponentTags(ast, factoryNames),
    slotComponentNames: collectRuntimeImportNames(ast, 'Slot'),
  }
}

export function hasNativeComponentBridge(source: string) {
  const ast = parse(source, BABEL_TS_MODULE_PARSER_OPTIONS) as File
  return collectNativeBridgeContext(ast).nativeComponentTags.size > 0
}

function resolveViewComponent(ast: File, filename: string, componentName?: string) {
  const unsupported = () => new ReactStaticTemplateUnsupportedError(`[react] ${filename} 无法确定静态模板根组件；视图模块的值导出必须指向同一个本地函数声明`)
  const defaultOnly = componentName === 'default'
  let component: FunctionDeclaration | undefined
  let view: NodePath<FunctionDeclaration> | undefined
  traverse(ast, {
    Program(path) {
      function select(node: t.Node) {
        const id = t.isFunctionDeclaration(node) ? node.id : node
        if (t.isIdentifier(id)) {
          const binding = path.scope.getBinding(id.name)
          if (!binding?.constant) {
            throw unsupported()
          }
          node = binding.path.node
        }
        if (!t.isFunctionDeclaration(node) || (component && component !== node)) {
          throw unsupported()
        }
        component = node
      }

      if (componentName !== undefined && !defaultOnly) {
        const binding = path.scope.getOwnBinding(componentName)
        if (!binding?.constant || !t.isFunctionDeclaration(binding.path.node)) {
          throw unsupported()
        }
        component = binding.path.node
        return
      }
      // 原生入口从视图模块导入组件；多个别名可以指向同一函数，但不能猜入口导入了哪一个值。
      for (const statement of path.node.body) {
        if (t.isExportDefaultDeclaration(statement) && !t.isTSInterfaceDeclaration(statement.declaration) && !t.isTSDeclareFunction(statement.declaration)) {
          select(statement.declaration)
        }
        else if (t.isExportNamedDeclaration(statement) && statement.exportKind !== 'type') {
          if (!defaultOnly && statement.declaration && !t.isTSDeclareFunction(statement.declaration)) {
            select(statement.declaration)
          }
          for (const specifier of statement.specifiers) {
            if (t.isExportSpecifier(specifier) && specifier.exportKind === 'type') {
              continue
            }
            if (defaultOnly && !(t.isExportSpecifier(specifier) && t.isIdentifier(specifier.exported, { name: 'default' }))) {
              continue
            }
            if (statement.source || !t.isExportSpecifier(specifier)) {
              throw unsupported()
            }
            select(specifier.local)
          }
        }
        else if (!defaultOnly && ((t.isExportAllDeclaration(statement) && statement.exportKind !== 'type') || t.isTSExportAssignment(statement))) {
          throw unsupported()
        }
      }
    },
    FunctionDeclaration(path) {
      if (path.node !== component) {
        path.skip()
        return
      }
      view = path
      path.stop()
    },
  })
  if (!view) {
    throw unsupported()
  }
  return view
}

/** 其他返回路径可能渲染不同的结构，只有唯一且位于函数体顶层的 `return` 才能生成固定模板。 */
function findReturnedTemplate(component: NodePath<FunctionDeclaration>): StaticTemplateRoot | undefined {
  const returns: ReturnStatement[] = []
  component.traverse({
    Function(path) {
      path.skip()
    },
    ReturnStatement(path) {
      returns.push(path.node)
    },
  })
  const [statement] = returns
  if (returns.length !== 1 || !component.node.body.body.includes(statement!)) {
    return undefined
  }
  const root = statement!.argument
  return t.isJSXElement(root) || t.isJSXFragment(root) ? root : undefined
}

/** `componentName` 指定模块内的组件；`default` 只看默认导出，不受其他值导出影响。 */
export function compileStaticReactPage(
  source: string,
  filename: string,
  componentName?: string,
): StaticTemplateCompileResult {
  const ast = parse(source, BABEL_TS_MODULE_PARSER_OPTIONS) as File
  const bridgeContext = collectNativeBridgeContext(ast)
  try {
    const component = resolveViewComponent(ast, filename, componentName)
    const root = findReturnedTemplate(component)
    if (!root) {
      throw new ReactStaticTemplateUnsupportedError(`static template 组件 ${component.node.id?.name ?? 'default'} 只能有一个 return，并且必须在函数体顶层直接返回 JSX`)
    }

    const context = {
      ...bridgeContext,
      hostComponentTags: collectHostComponentTags(ast),
      // 模板只接受函数体直接返回的 JSX，参数和局部声明会遮蔽模块级绑定。
      isModuleBinding: (name: string) => component.scope.getBinding(name)?.scope.path.isProgram() === true,
      slots: [],
      slotSeed: 0,
      usedNativeComponents: new Set<string>(),
    }
    const template = renderStaticTemplate(root, context)
    const generated = generate(ast, {
      sourceFileName: filename,
      sourceMaps: true,
    }, source)

    return {
      code: generated.code,
      nativeComponents: [...context.usedNativeComponents].sort(),
      slots: context.slots,
      template,
    }
  }
  catch (error) {
    if (bridgeContext.nativeComponentTags.size > 0 && !(error instanceof ReactNativeBridgeStaticError)) {
      throw new ReactNativeBridgeStaticError(filename, error)
    }
    throw error
  }
}

export type { StaticTemplateCompileResult, StaticTemplateSlot } from './types'
