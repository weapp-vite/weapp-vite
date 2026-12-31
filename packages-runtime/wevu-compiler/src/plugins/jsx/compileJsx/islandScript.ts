import type { ObjectExpression } from '@weapp-vite/ast/babelTypes'
import type { JsxIslandPlan } from './types'
import { WEVU_JSX_ISLAND_DATA_KEY } from '@weapp-core/constants'
import * as t from '@weapp-vite/ast/babelTypes'
import { ensureRuntimeImport } from '../../vue/transform/scriptRuntimeImport'
import { toStaticObjectKey } from './ast'

export function injectIslandComputed(program: t.Program, optionsObject: ObjectExpression, islands: JsxIslandPlan[], setupResult?: ObjectExpression) {
  const entries = islands.map(({ script, metadata: island }) => {
    // 只有岛持有该副本。去掉原始偏移，避免宏剥离或跨文件展开污染脚本映射。
    const expression = t.removePropertiesDeep(script)
    const normalized = t.callExpression(
      t.memberExpression(t.identifier('__wevuNormalizeJsxIsland'), t.identifier('call')),
      [
        t.thisExpression(),
        expression,
        t.stringLiteral(island.id),
        t.objectExpression([
          t.objectProperty(t.identifier('normalizeClass'), t.identifier('__wevuNormalizeClass')),
          t.objectProperty(t.identifier('normalizeStyle'), t.identifier('__wevuNormalizeStyle')),
          t.objectProperty(t.identifier('maxDepth'), t.numericLiteral(island.maxDepth ?? 16)),
        ]),
      ],
    )
    return t.objectProperty(t.stringLiteral(island.id), normalized)
  })

  let getterBody = t.blockStatement([t.returnStatement(t.objectExpression(entries))])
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
  ensureRuntimeImport(program, 'normalizeJsxIsland', '__wevuNormalizeJsxIsland')
  ensureRuntimeImport(program, 'normalizeClass', '__wevuNormalizeClass')
  ensureRuntimeImport(program, 'normalizeStyle', '__wevuNormalizeStyle')
  return true
}
