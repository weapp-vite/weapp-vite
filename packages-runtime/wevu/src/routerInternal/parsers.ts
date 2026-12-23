import type { LocationQuery, RouteLocationNormalizedLoaded, RouteLocationRaw, RouterNavigation, UseRouterOptions } from '../router/types'
import type { NamedRouteLookup } from './types'
import { resolveMatchedRouteRecord } from './matching'
import { resolvePath } from './path'

const wireLocationQueries = new WeakMap<RouteLocationNormalizedLoaded, LocationQuery>()

/** 读取路由位置对应的原始编码 query（已解码的 routeParsers 路由返回解码前的 wire query）。 */
export function getWireLocationQuery(route: RouteLocationNormalizedLoaded): LocationQuery {
  return wireLocationQueries.get(route) ?? route.query
}

/** 快照路由位置时沿用其原始编码 query 引用。 */
export function copyWireLocationQuery(
  target: RouteLocationNormalizedLoaded,
  source: RouteLocationNormalizedLoaded,
): void {
  const wireQuery = wireLocationQueries.get(source)
  if (wireQuery) {
    wireLocationQueries.set(target, wireQuery)
  }
}

/** get 读取解码后的字段，set 写入尚未转义的字段。数组模式一次转换整组值。 */
export type RouteFieldParser<Raw, Value, Format extends 'value' | 'array' = 'value'> = {
  format?: Format
  get: (input: Format extends 'array' ? (string | null)[] : string | null) => Value
  set: (value: Raw) => Format extends 'array' ? (string | null)[] : string | null
} & ({ required: true, default?: never } | { required?: false, default?: NonNullable<Value> | (() => NonNullable<Value>) })

type Field = RouteFieldParser<never, unknown> | (RouteFieldParser<never, unknown, 'array'> & { format: 'array' })
type Fields = Readonly<Record<string, Field>>
export interface RouteParsers {
  params?: Fields
  query?: Fields
}

type RequiredKeys<F extends Fields> = { [K in keyof F]: F[K] extends { required: true } ? K : never }[keyof F]
export type RouteFieldsRaw<F extends Fields> = {
  [K in RequiredKeys<F>]: NonNullable<Parameters<F[K]['set']>[0]>
} & {
  [K in Exclude<keyof F, RequiredKeys<F>>]?: Parameters<F[K]['set']>[0] | null
}
export type RouteFieldsNormalized<F extends Fields> = {
  [K in keyof F]: F[K] extends { required: true } | { default: unknown }
    ? NonNullable<ReturnType<F[K]['get']>> | (F[K] extends { default: infer D } ? D extends () => infer V ? V : D : never)
    : F[K] extends { format: 'array' } ? ReturnType<F[K]['get']> : ReturnType<F[K]['get']> | undefined
}

type Wire = string | null | (string | null)[]
type RawGroup<P, K extends 'params' | 'query'> = P extends Record<K, infer F extends Fields>
  ? RequiredKeys<F> extends never ? { [G in K]?: RouteFieldsRaw<F> } : { [G in K]: RouteFieldsRaw<F> }
  : Pick<Target, K>

type ParsedTarget<P> = {
  [N in keyof P]: { name: N, hash?: string } & RawGroup<P[N], 'params'> & RawGroup<P[N], 'query'>
}[keyof P]

type ParsedLocation<P> = Omit<RouteLocationNormalizedLoaded, 'params' | 'query'> & {
  [K in 'params' | 'query']: P extends Record<K, infer F extends Fields>
    ? RouteFieldsNormalized<F> : RouteLocationNormalizedLoaded[K]
}

type UnparsedTarget = string | (Target & { name?: never })
type ParsedRouter<P> = Omit<RouterNavigation, 'resolve' | 'push' | 'replace'> & {
  resolve: {
    <N extends keyof P>(to: ParsedTarget<P> & { name: N }): ParsedLocation<P[N]>
    (to: UnparsedTarget): RouteLocationNormalizedLoaded
  }
  push: (to: ParsedTarget<P> | UnparsedTarget) => ReturnType<RouterNavigation['push']>
  replace: (to: ParsedTarget<P> | UnparsedTarget) => ReturnType<RouterNavigation['replace']>
}

export type ParsedRouterFactory = <const P extends Record<string, RouteParsers>, const R extends NonNullable<UseRouterOptions['routes']>>(
  options: UseRouterOptions & { routeParsers: P, routes: R },
) => ParsedRouter<P & Record<Exclude<Extract<R[number]['name'], string>, keyof P>, object>>

function readField(field: Field, input: Wire | undefined, label: string) {
  const missing = input === undefined
  if (!missing || (!field.required && field.format === 'array' && field.default === undefined)) {
    let value: unknown
    try {
      if (field.format === 'array') {
        value = field.get(missing ? [] : Array.isArray(input) ? input : [input])
      }
      else {
        value = field.get(Array.isArray(input) ? input[input.length - 1] : input!)
      }
    }
    catch (error) {
      if (field.required || missing) {
        throw error
      }
      if (field.format === 'array' && field.default === undefined) {
        return field.get([])
      }
    }
    if (value != null || (!field.required && field.default === undefined)) {
      return value
    }
  }
  if (field.required) {
    throw new Error(`Missing required field "${label}"`)
  }
  return typeof field.default === 'function' ? field.default() : field.default
}

interface CompiledField {
  key: string
  field: Field
  label: string
}

function compile(fields: Fields, prefix: string): CompiledField[] {
  return Object.entries(fields).map(([key, field]) => {
    const label = `${prefix}.${key}`
    if (typeof field?.get !== 'function' || typeof field.set !== 'function') {
      throw new TypeError(`Missing parser get/set for "${label}"`)
    }
    if (field.required && field.default !== undefined) {
      throw new TypeError(`Cannot combine required and default for "${label}"`)
    }
    return { key, field, label }
  })
}

type Target = Exclude<RouteLocationRaw, string>

export function createRouteParsers(config: Readonly<Record<string, RouteParsers>>, lookup: NamedRouteLookup) {
  const routes = new Map<string, { kind: 'params' | 'query', entries: CompiledField[] }[]>()
  for (const [name, route] of Object.entries(config)) {
    if (!route || typeof route !== 'object') {
      throw new TypeError(`Invalid routeParsers entry for "${name}"`)
    }
    const groups = []
    for (const kind of ['params', 'query'] as const) {
      if (route[kind]) {
        groups.push({ kind, entries: compile(route[kind], `${name}.${kind}`) })
      }
    }
    routes.set(name, groups)
  }
  // 状态同步会再次补全已解析的位置，不能再将业务值传给 get。
  const decoded = new WeakSet<RouteLocationNormalizedLoaded>()
  return {
    encode(to: Target, currentPath: string): Target {
      if (!to.params && !to.query) {
        return to
      }
      const name = to.name ?? resolveMatchedRouteRecord({
        path: resolvePath(to.path ?? to.fullPath?.split(/[?#]/, 1)[0] ?? currentPath, currentPath),
        fullPath: '',
        hash: '',
        params: {},
        query: {},
      }, lookup)?.record.name
      const groups = name && routes.get(name)
      if (!groups) {
        return to
      }
      const result = { ...to }
      for (const { kind, entries } of groups) {
        const source = to[kind]
        if (!source) {
          continue
        }
        const output = Object.assign(Object.create(null), source)
        for (const { key, field } of entries) {
          const value = output[key]
          if (value != null) {
            // 配置表擦除了各字段的输入类型；公开具名目标由 set 的参数约束。
            const set: (raw: unknown) => Wire = field.set as (raw: unknown) => Wire
            output[key] = set(value)
          }
        }
        result[kind] = output
      }
      return result
    },
    decode(route: RouteLocationNormalizedLoaded, source: RouteLocationNormalizedLoaded): RouteLocationNormalizedLoaded {
      const groups = route.name && routes.get(route.name)
      if (groups && !decoded.has(source)) {
        const wireQuery = source.query
        for (const { kind, entries } of groups) {
          const input = route[kind]
          const output = Object.assign(Object.create(null), input)
          for (const { key, field, label } of entries) {
            output[key] = readField(field, Object.prototype.hasOwnProperty.call(input, key) ? input[key] : undefined, label)
          }
          route[kind] = output
        }
        wireLocationQueries.set(route, wireQuery)
      }
      else if (groups) {
        copyWireLocationQuery(route, source)
      }
      if (groups) {
        decoded.add(route)
      }
      return route
    },
  }
}
