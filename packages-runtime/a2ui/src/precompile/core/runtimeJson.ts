/* eslint-disable style/max-statements-per-line -- JSON 深拷贝分支保持无运行时依赖的紧凑实现。 */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }

export function deepCopyJson<T>(value: T): T {
  if (value === undefined) { return value }
  return JSON.parse(JSON.stringify(value)) as T
}

export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value as Record<string, unknown>)) { deepFreeze(child) }
  }
  return value
}

export function frozenJson<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) { return value }
  return deepFreeze(deepCopyJson(value))
}
