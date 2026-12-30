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

export function injectIslandComputed(program: t.Program, optionsObject: ObjectExpression, islands: JsxDynamicIslandMetadata[]) {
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
        ]),
      ],
    )
    return [t.objectProperty(t.stringLiteral(island.id), normalized)]
  })
  if (!entries.length) {
    return false
  }

  const islandGetter = t.objectMethod(
    'method',
    t.identifier(WEVU_JSX_ISLAND_DATA_KEY),
    [],
    t.blockStatement([t.returnStatement(t.objectExpression(entries))]),
  )
  const computed = optionsObject.properties.find(property => (
    (t.isObjectProperty(property) || t.isObjectMethod(property))
    && toStaticObjectKey(property.key) === 'computed'
  ))
  if (computed && t.isObjectProperty(computed) && t.isObjectExpression(computed.value)) {
    computed.value.properties.push(islandGetter)
  }
  else {
    optionsObject.properties.unshift(
      t.objectProperty(t.identifier('computed'), t.objectExpression([islandGetter])),
    )
  }
  ensureRuntimeImport(program, 'normalizeJsxIsland', '__wevuNormalizeJsxIsland')
  ensureRuntimeImport(program, 'normalizeClass', '__wevuNormalizeClass')
  ensureRuntimeImport(program, 'normalizeStyle', '__wevuNormalizeStyle')
  return true
}
