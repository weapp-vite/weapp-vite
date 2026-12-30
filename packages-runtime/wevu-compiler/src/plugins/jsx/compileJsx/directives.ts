import type { Expression, JSXElement } from '@weapp-vite/ast/babelTypes'
import type { JsxCompileContext } from './types'
import * as t from '@weapp-vite/ast/babelTypes'
import { readJsxAttributeExpression } from './attributes'

const DYNAMIC_DIRECTIVES = ['v-for', 'v-slots', 'v-model']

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
    if (!name?.startsWith('v-')) {
      continue
    }
    const expression = readJsxAttributeExpression(attribute.value)
    if (expression) {
      directives.set(name, expression)
    }
  }
  return directives
}
