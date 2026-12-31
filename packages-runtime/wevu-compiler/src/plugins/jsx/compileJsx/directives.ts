import type { Expression, JSXElement } from '@weapp-vite/ast/babelTypes'
import type { JsxCompileContext } from './types'
import * as t from '@weapp-vite/ast/babelTypes'
import { traverse } from '../../../utils/babel'
import { readJsxAttributeExpression } from './attributes'

const DYNAMIC_DIRECTIVES = ['v-for', 'v-slots', 'v-model']

/** capture 必须在宿主绑定时选择阶段，等事件进入 JS 回调后再处理已经太晚。 */
export function normalizeCaptureBindings(ast: t.File) {
  traverse(ast, {
    JSXAttribute(path) {
      const { name, value } = path.node
      if (!t.isJSXIdentifier(name) || !/^on[A-Z]/.test(name.name) || !t.isJSXExpressionContainer(value)) {
        return
      }
      const call = value.expression
      if (!t.isCallExpression(call) || call.arguments.length !== 2) {
        return
      }
      const callee = call.callee
      const namespace = t.isMemberExpression(callee) && !callee.computed && t.isIdentifier(callee.property, { name: 'withModifiers' })
      const local = namespace ? callee.object : callee
      const binding = t.isIdentifier(local) && path.scope.getBinding(local.name)?.path
      if (!binding || !binding.parentPath?.isImportDeclaration() || !['vue', 'wevu'].includes(binding.parentPath.node.source.value)) {
        return
      }
      if (namespace ? !binding.isImportNamespaceSpecifier() : !binding.isImportSpecifier() || !t.isIdentifier(binding.node.imported, { name: 'withModifiers' })) {
        return
      }
      const [handler, modifiers] = call.arguments
      if (!t.isExpression(handler) || !t.isArrayExpression(modifiers)) {
        return
      }
      const keys: string[] = []
      for (const item of modifiers.elements) {
        if (!t.isStringLiteral(item) || !/^(?:capture|stop|prevent|self|ctrl|shift|alt|meta|exact|left|middle|right)$/.test(item.value)) {
          return
        }
        keys.push(item.value)
      }
      if (keys.includes('capture') || keys.includes('stop')) {
        name.name += `_${keys.join('_')}`
        value.expression = handler
      }
    },
  })
}

/** 普通节点和 Teleport 共用同一套动态岛指令与诊断。 */
export function recordDynamicJsxDirective(directives: ReadonlyMap<string, Expression>, context: JsxCompileContext) {
  for (const name of DYNAMIC_DIRECTIVES) {
    if (!directives.has(name)) {
      continue
    }
    if (name === 'v-model') {
      context.bindingManifest.features.model = true
    }
    context.warnings.push(`JSX ${name} 无法直接映射当前静态 WXML，已生成 dynamic island。`)
    return true
  }
  return false
}

export function collectJsxDirectives(node: JSXElement): Map<string, Expression> {
  const directives = new Map<string, Expression>()
  for (const attribute of node.openingElement.attributes) {
    if (!t.isJSXAttribute(attribute)) {
      continue
    }
    const name = t.isJSXIdentifier(attribute.name)
      ? attribute.name.name
      : t.isJSXNamespacedName(attribute.name)
        ? attribute.name.namespace.name
        : undefined
    if (!name) {
      continue
    }
    // 下划线后是模型修饰符，不是另一个自定义指令。保留节点交给 vue-jsx 生成更新器。
    const directive = /^(?:v-model|vModel)(?:_|$)/.test(name) ? 'v-model' : name === 'vSlots' ? 'v-slots' : name
    if (!directive.startsWith('v-')) {
      continue
    }
    const expression = readJsxAttributeExpression(attribute.value)
    if (expression) {
      directives.set(directive, expression)
    }
  }
  return directives
}
