import * as t from '@weapp-vite/ast/babelTypes'
import { resolveStaticLiteralValue } from '../jsonMacros/static'

export function resolveStaticDefineOptionsValues(args: t.Node[]) {
  const values: unknown[] = []
  for (const arg of args) {
    if (!arg || !t.isExpression(arg)) {
      return undefined
    }
    let value: unknown
    try {
      value = resolveStaticLiteralValue(arg)
    }
    catch {
      return undefined
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return undefined
    }
    values.push(value)
  }
  return values
}
