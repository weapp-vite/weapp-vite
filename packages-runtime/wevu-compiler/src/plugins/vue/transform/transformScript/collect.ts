import type { NodePath } from '@weapp-vite/ast/babelTraverse'
import type { TransformState } from './utils'
import * as t from '@weapp-vite/ast/babelTypes'
import { isWevuRuntimeModuleId, WE_VU_RUNTIME_APIS } from '../../../../constants'
import { unwrapDefineComponent, unwrapTypeLikeExpression } from '../scriptComponent'

/** 同文件的其它 setup 组件保留为可渲染选项；不能触发第二次原生注册。 */
function setupOptions(call: t.CallExpression, path: NodePath<t.VariableDeclarator>) {
  const [first, extra] = call.arguments
  if (!t.isExpression(first) || (extra && !t.isExpression(extra))) {
    return
  }
  const setup = unwrapTypeLikeExpression(first)
  const binding = t.isIdentifier(setup) ? path.scope.getBinding(setup.name)?.path.node : setup
  const fn = t.isVariableDeclarator(binding) && binding.init ? unwrapTypeLikeExpression(binding.init) : binding
  if (!t.isFunctionDeclaration(fn) && !t.isArrowFunctionExpression(fn) && !t.isFunctionExpression(fn)) {
    return
  }
  const options = extra && unwrapTypeLikeExpression(extra)
  const properties = t.isObjectExpression(options) ? options.properties : options ? [t.spreadElement(options)] : []
  return t.objectExpression([...properties, t.objectProperty(t.identifier('setup'), setup)])
}

export function createCollectVisitors(state: TransformState) {
  const factories = new Map<string, 'named' | 'namespace'>()
  return {
    Program(path: NodePath<t.Program>) {
      // 未导入的全局宏仍可识别；显式绑定则必须来自 Vue 或 Wevu，且与导入次序无关。
      for (const alias of state.defineComponentAliases) {
        if (path.scope.hasOwnBinding(alias)) {
          state.defineComponentAliases.delete(alias)
        }
      }
      for (const node of path.node.body) {
        if (!t.isImportDeclaration(node) || node.importKind === 'type' || (node.source.value !== 'vue' && !isWevuRuntimeModuleId(node.source.value))) {
          continue
        }
        for (const specifier of node.specifiers) {
          if (t.isImportNamespaceSpecifier(specifier)) {
            factories.set(specifier.local.name, 'namespace')
          }
          if (!t.isImportSpecifier(specifier) || specifier.importKind === 'type') {
            continue
          }
          const name = t.isIdentifier(specifier.imported) ? specifier.imported.name : specifier.imported.value
          if (name === WE_VU_RUNTIME_APIS.defineComponent) {
            state.defineComponentAliases.add(specifier.local.name)
            factories.set(specifier.local.name, 'named')
          }
          else if (name === 'useSlots') {
            state.useSlotsAliases.add(specifier.local.name)
          }
        }
      }
    },
    VariableDeclarator(path: NodePath<t.VariableDeclarator>) {
      const { id, init } = path.node
      if (!t.isIdentifier(id) || !init) {
        return
      }
      const moduleScope = path.scope.path.isProgram()
      const expression = unwrapTypeLikeExpression(init)
      if (!moduleScope && t.isCallExpression(expression) && t.isIdentifier(expression.callee) && state.defineComponentAliases.has(expression.callee.name)) {
        const binding = path.scope.getBinding(expression.callee.name)
        if (binding && !binding.scope.path.isProgram()) {
          return
        }
      }
      let unwrapped = unwrapDefineComponent(expression, state.defineComponentAliases)
      if (!unwrapped && t.isCallExpression(expression)) {
        const callee = expression.callee
        const factory = t.isIdentifier(callee) && factories.get(callee.name) === 'named'
          ? callee
          : t.isMemberExpression(callee) && !callee.computed && t.isIdentifier(callee.object) && factories.get(callee.object.name) === 'namespace'
            && t.isIdentifier(callee.property, { name: 'defineComponent' })
            ? callee.object
            : undefined
        // import 可能已在前面的访问器中移除；只拒绝仍由内层作用域遮蔽的同名工厂。
        if (factory && path.scope.getBinding(factory.name)?.scope.path.isProgram() !== false) {
          unwrapped = setupOptions(expression, path) ?? null
        }
      }
      if (unwrapped) {
        path.node.init = unwrapped
        state.transformed = true
      }
      // 只允许模块级选项参与默认导出解析，避免 setup/辅助函数中的同名对象串入。
      if (moduleScope && t.isObjectExpression(path.node.init)) {
        state.defineComponentDecls.set(id.name, path.node.init)
      }
    },

    ExportDefaultDeclaration(path: NodePath<t.ExportDefaultDeclaration>) {
      state.defaultExportPath = path
    },
  }
}
