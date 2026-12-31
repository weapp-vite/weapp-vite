import type { ObjectExpression } from '@weapp-vite/ast/babelTypes'
import type { JsxDynamicIslandMetadata } from './types'
import { WEVU_JSX_ISLAND_DATA_KEY } from '@weapp-core/constants'
import * as t from '@weapp-vite/ast/babelTypes'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse as babelParse } from '../../../utils/babel'
import { ensureRuntimeImport } from '../../vue/transform/scriptRuntimeImport'
import { toStaticObjectKey } from './ast'

function parseIslandExpression(expression: string) {
  const parsed = babelParse(`const __wevuIsland = (${expression})`, BABEL_TS_MODULE_PARSER_OPTIONS) as t.File
  const statement = parsed.program.body[0]
  if (!t.isVariableDeclaration(statement)) {
    return undefined
  }
  const init = statement.declarations[0]?.init
  // 包装字符串中的偏移不属于原始脚本，不能让它们污染后续的源映射。
  return init && t.isExpression(init) ? t.removePropertiesDeep(init) : undefined
}

export function injectIslandComputed(program: t.Program, optionsObject: ObjectExpression, islands: JsxDynamicIslandMetadata[], setupResult?: ObjectExpression) {
  const entries = islands.flatMap((island) => {
    const expression = parseIslandExpression(island.expression)
    if (!expression) {
      return []
    }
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
    return [t.objectProperty(t.stringLiteral(island.id), normalized)]
  })
  if (!entries.length) {
    return false
  }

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
