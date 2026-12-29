import * as t from '@weapp-vite/ast/babelTypes'

/** Vue 数字范围的项从 1 开始，下标从 0 开始。原生循环保留宿主的下标语义。 */
export function normalizeNumericForSource(expression: t.Expression, { native, rangeOnly }: { native?: boolean, rangeOnly?: boolean } = {}) {
  const source = t.identifier('__wv_source')
  const index = t.identifier('__wv_index')
  const valid = t.logicalExpression(
    '&&',
    t.binaryExpression('>', source, t.numericLiteral(0)),
    t.callExpression(t.memberExpression(t.identifier('Number'), t.identifier(native ? 'isFinite' : 'isInteger')), [source]),
  )
  const length = native
    ? t.callExpression(t.memberExpression(t.identifier('Math'), t.identifier('ceil')), [source])
    : source
  const range = t.callExpression(t.memberExpression(t.identifier('Array'), t.identifier('from')), [
    t.objectExpression([t.objectProperty(t.identifier('length'), length)]),
    t.arrowFunctionExpression([t.identifier('_'), index], native ? index : t.binaryExpression('+', index, t.numericLiteral(1))),
  ])
  return t.callExpression(t.arrowFunctionExpression([source], t.conditionalExpression(
    t.binaryExpression('===', t.unaryExpression('typeof', source), t.stringLiteral('number')),
    t.conditionalExpression(valid, range, t.arrayExpression([])),
    rangeOnly ? t.nullLiteral() : source,
  )), [expression])
}
