import type { ObjectExpression } from '@weapp-vite/ast/babelTypes'
import type { JsxIslandPlan } from './types'
import { WEVU_JSX_ISLAND_DATA_KEY } from '@weapp-core/constants'
import * as t from '@weapp-vite/ast/babelTypes'
import { ensureRuntimeImport } from '../../vue/transform/scriptRuntimeImport'
import { toStaticObjectKey } from './ast'

export function injectIslandComputed(program: t.Program, optionsObject: ObjectExpression, islands: JsxIslandPlan[], setupResult?: ObjectExpression) {
  const multiple = islands.length > 1
  const helper = multiple ? 'renderJsxIslands' : 'normalizeJsxIsland'
  const local = multiple ? '__wevuProjectJsxIslands' : '__wevuNormalizeJsxIsland'
  // 同一入口共用一套宿主模板和深度上限。各表达式在相应响应式作用域内惰性求值。
  const adapters = t.objectExpression([
    t.objectProperty(t.identifier('normalizeClass'), t.identifier('__wevuNormalizeClass')),
    t.objectProperty(t.identifier('normalizeStyle'), t.identifier('__wevuNormalizeStyle')),
    t.objectProperty(t.identifier('maxDepth'), t.numericLiteral(islands[0]!.metadata.maxDepth ?? 16)),
  ])
  const call = (...args: t.Expression[]) => t.callExpression(
    t.memberExpression(t.identifier(local), t.identifier('call')),
    [t.thisExpression(), ...args, adapters],
  )
  const entries = islands.map(({ script, metadata }) => {
    const expression = t.removePropertiesDeep(script)
    return t.objectProperty(t.stringLiteral(metadata.id), multiple
      ? t.arrowFunctionExpression([], expression)
      : call(expression, t.stringLiteral(metadata.id)))
  })
  const projected = t.objectExpression(entries)
  let getterBody = t.blockStatement([t.returnStatement(multiple ? call(projected) : projected)])
  if (setupResult) {
    // 让 ref、事件和 model 写回都处于本实例的 setup 词法作用域。
    // 运行时将返回的方法绑定到实例代理，normalizeJsxIsland 也以该代理登记事件。
    const method = t.identifier('__wevuRenderJsxIslands')
    setupResult.properties.push(t.objectMethod('method', method, [], getterBody))
    getterBody = t.blockStatement([
      t.returnStatement(t.callExpression(t.memberExpression(t.thisExpression(), t.cloneNode(method)), [])),
    ])
  }
  const islandGetter = t.objectMethod('method', t.identifier(WEVU_JSX_ISLAND_DATA_KEY), [], getterBody)
  const computed = optionsObject.properties.find(property => (
    (t.isObjectProperty(property) || t.isObjectMethod(property))
    && toStaticObjectKey(property.key) === 'computed'
  ))
  if (t.isObjectProperty(computed) && t.isExpression(computed.value)) {
    if (!t.isObjectExpression(computed.value)) {
      computed.value = t.objectExpression([t.spreadElement(computed.value)])
    }
    computed.value.properties.push(islandGetter)
  }
  else {
    optionsObject.properties.push(
      t.objectProperty(t.identifier('computed'), t.objectExpression([islandGetter])),
    )
  }
  ensureRuntimeImport(program, helper, local)
  ensureRuntimeImport(program, 'normalizeClass', '__wevuNormalizeClass')
  ensureRuntimeImport(program, 'normalizeStyle', '__wevuNormalizeStyle')
  return true
}
