import type { WevuNamedRouteMap } from '../router'
import type { RouteParsers } from '../routerInternal/parsers'
import type {
  SetupContextRouter,
  TypedRouterTabBarUrl,
} from '../runtime/types/props'
import type { RouterHistory } from './history'

export type LocationQueryValue = string | null
export type LocationQueryValueRaw = LocationQueryValue | number | boolean | undefined
export type LocationQuery = Record<string, LocationQueryValue | LocationQueryValue[]>
export type LocationQueryRaw = Record<string, LocationQueryValueRaw | LocationQueryValueRaw[]>
export type RouteParamValue = string
export type RouteParamValueRaw = RouteParamValue | number | boolean | null | undefined
export type RouteParams = Record<string, RouteParamValue | RouteParamValue[]>
export type RouteParamsRaw = Record<string, RouteParamValueRaw | RouteParamValueRaw[]>
export type RouteParamsMode = 'loose' | 'strict'
export type RouteQueryParser = (search: string) => LocationQueryRaw | LocationQuery
export type RouteQueryStringifier = (query: LocationQueryRaw | LocationQuery) => string
export type RouteMeta = Record<string, unknown>

export interface WevuNamedRouteDefinition {
  readonly path: string
  readonly meta: RouteMeta
}

/**
 * 显式选择不收窄名称和元信息的兼容路由模式。
 */
export type WevuBroadRouteMap = Record<string, WevuNamedRouteDefinition>

type DeclaredRouteName<TRouteMap extends object> = Extract<keyof TRouteMap, string>
type IsBroadRouteMap<TRouteMap extends object> = [DeclaredRouteName<TRouteMap>] extends [never]
  ? true
  : string extends DeclaredRouteName<TRouteMap>
    ? true
    : false

export type WevuRouteName<TRouteMap extends object = WevuNamedRouteMap>
  = IsBroadRouteMap<TRouteMap> extends true
    ? string
    : DeclaredRouteName<TRouteMap>

export type WevuNamedRoutePath<
  TRouteMap extends object,
  TName extends WevuRouteName<TRouteMap>,
> = IsBroadRouteMap<TRouteMap> extends true
  ? string
  : TName extends keyof TRouteMap
    ? TRouteMap[TName] extends { readonly path: infer TPath extends string }
      ? TPath
      : never
    : never

export type WevuNamedRouteMeta<
  TRouteMap extends object,
  TName extends WevuRouteName<TRouteMap>,
> = IsBroadRouteMap<TRouteMap> extends true
  ? RouteMeta
  : TName extends keyof TRouteMap
    ? TRouteMap[TName] extends { readonly meta: infer TMeta extends RouteMeta }
      ? TMeta
      : never
    : never

type StrictRouteRecordMeta<
  TRouteMap extends object,
  TName extends WevuRouteName<TRouteMap>,
> = keyof WevuNamedRouteMeta<TRouteMap, TName> extends never
  ? Record<string, never>
  : WevuNamedRouteMeta<TRouteMap, TName>

interface RouteLocationRawCommon {
  query?: LocationQueryRaw
  hash?: string
  params?: RouteParamsRaw
}

export type RouteLocationNamedRaw<
  TRouteMap extends object = WevuNamedRouteMap,
  TName extends WevuRouteName<TRouteMap> = WevuRouteName<TRouteMap>,
> = RouteLocationRawCommon & {
  name: TName
  path?: never
  fullPath?: never
}

type RouteLocationPathRaw = RouteLocationRawCommon & {
  name?: never
  path?: string
  fullPath?: string
}

type BroadRouteLocationRaw = string | RouteLocationRawCommon & {
  path?: string
  fullPath?: string
  name?: string
}

export type RouteLocationRaw<TRouteMap extends object = WevuNamedRouteMap>
  = IsBroadRouteMap<TRouteMap> extends true
    ? BroadRouteLocationRaw
    : string | RouteLocationPathRaw | {
      [TName in WevuRouteName<TRouteMap>]: RouteLocationNamedRaw<TRouteMap, TName>
    }[WevuRouteName<TRouteMap>]

interface RouteLocationNormalizedBase<TRouteMap extends object> {
  path: string
  fullPath: string
  query: LocationQuery
  hash: string
  href?: string
  matched?: readonly RouteRecordMatched<TRouteMap>[]
  redirectedFrom?: RouteLocationRedirectedFrom<TRouteMap>
  params: RouteParams
}

type RouteLocationNormalizedUnnamed<TRouteMap extends object>
  = RouteLocationNormalizedBase<TRouteMap> & {
    name?: undefined
    meta?: RouteMeta
  }

type BroadRouteLocationNormalizedLoaded<TRouteMap extends object>
  = RouteLocationNormalizedBase<TRouteMap> & {
    name?: string
    meta?: RouteMeta
  }

export type RouteLocationNormalizedByName<
  TRouteMap extends object,
  TName extends WevuRouteName<TRouteMap>,
> = TName extends WevuRouteName<TRouteMap>
  ? IsBroadRouteMap<TRouteMap> extends true
    ? (RouteLocationNormalizedBase<TRouteMap> & {
        name: TName
        meta?: RouteMeta
      })
    : (RouteLocationNormalizedBase<TRouteMap> & {
        name: TName
        meta: WevuNamedRouteMeta<TRouteMap, TName>
      })
  : never

export type RouteLocationNormalizedLoaded<TRouteMap extends object = WevuNamedRouteMap>
  = IsBroadRouteMap<TRouteMap> extends true
    ? BroadRouteLocationNormalizedLoaded<WevuBroadRouteMap>
    : RouteLocationNormalizedUnnamed<TRouteMap> | {
      [TName in WevuRouteName<TRouteMap>]: RouteLocationNormalizedByName<TRouteMap, TName>
    }[WevuRouteName<TRouteMap>]

interface RouteLocationRedirectedFromBase<TRouteMap extends object> {
  path: string
  fullPath: string
  query: LocationQuery
  hash: string
  href?: string
  matched?: readonly RouteRecordMatched<TRouteMap>[]
  params: RouteParams
}

type RouteLocationRedirectedFromByName<
  TRouteMap extends object,
  TName extends WevuRouteName<TRouteMap>,
> = IsBroadRouteMap<TRouteMap> extends true
  ? (RouteLocationRedirectedFromBase<TRouteMap> & {
      name: TName
      meta?: RouteMeta
    })
  : (RouteLocationRedirectedFromBase<TRouteMap> & {
      name: TName
      meta: WevuNamedRouteMeta<TRouteMap, TName>
    })

export type RouteLocationRedirectedFrom<TRouteMap extends object = WevuNamedRouteMap>
  = IsBroadRouteMap<TRouteMap> extends true
    ? (RouteLocationRedirectedFromBase<WevuBroadRouteMap> & {
        name?: string
        meta?: RouteMeta
      })
    : (RouteLocationRedirectedFromBase<TRouteMap> & {
        name?: undefined
        meta?: RouteMeta
      } | {
        [TName in WevuRouteName<TRouteMap>]: RouteLocationRedirectedFromByName<TRouteMap, TName>
      }[WevuRouteName<TRouteMap>])

export const NavigationFailureType = {
  unknown: 1,
  aborted: 4,
  cancelled: 8,
  duplicated: 16,
} as const

export type NavigationFailureTypeValue = (typeof NavigationFailureType)[keyof typeof NavigationFailureType]

export interface NavigationFailure<TRouteMap extends object = WevuNamedRouteMap> extends Error {
  readonly __wevuNavigationFailure: true
  readonly type: NavigationFailureTypeValue
  readonly to?: RouteLocationNormalizedLoaded<TRouteMap>
  readonly from?: RouteLocationNormalizedLoaded<TRouteMap>
  readonly cause?: unknown
}

export type NavigationMode = 'push' | 'replace' | 'back'
export type InitialNavigationMode = 'eager' | 'blocking'

export interface NavigationRedirect<TRouteMap extends object = WevuNamedRouteMap> {
  to: RouteLocationRaw<TRouteMap>
  replace?: boolean
}

export type RouteRecordRedirect<TRouteMap extends object = WevuNamedRouteMap>
  = | RouteLocationRaw<TRouteMap>
    | NavigationRedirect<TRouteMap>
    | ((
      to: RouteLocationNormalizedLoaded<TRouteMap>,
      from: RouteLocationNormalizedLoaded<TRouteMap>,
    ) => RouteLocationRaw<TRouteMap> | NavigationRedirect<TRouteMap> | Promise<RouteLocationRaw<TRouteMap> | NavigationRedirect<TRouteMap>>)

interface RouteRecordCommon<TRouteMap extends object> {
  alias?: string | readonly string[]
  beforeEnter?: NavigationGuard<TRouteMap> | readonly NavigationGuard<TRouteMap>[]
  redirect?: RouteRecordRedirect<TRouteMap>
}

type BroadRouteRecordInput<TRouteMap extends object> = RouteRecordCommon<TRouteMap> & {
  name?: string
  path: string
  meta?: RouteMeta
  children?: readonly RouteRecordInput<TRouteMap>[]
}

type StrictRouteRecordInputByName<
  TRouteMap extends object,
  TName extends WevuRouteName<TRouteMap>,
> = RouteRecordCommon<TRouteMap> & {
  name: TName
  path: WevuNamedRoutePath<TRouteMap, TName>
  meta: StrictRouteRecordMeta<TRouteMap, TName>
  children?: readonly RouteRecordInput<TRouteMap>[]
}

export type RouteRecordInput<TRouteMap extends object = WevuNamedRouteMap>
  = IsBroadRouteMap<TRouteMap> extends true
    ? BroadRouteRecordInput<TRouteMap>
    : {
        [TName in WevuRouteName<TRouteMap>]: StrictRouteRecordInputByName<TRouteMap, TName>
      }[WevuRouteName<TRouteMap>]

type BroadRouteRecordRaw<TRouteMap extends object> = RouteRecordCommon<TRouteMap> & {
  name: string
  path: string
  meta?: RouteMeta
  children?: readonly RouteRecordRaw<TRouteMap>[]
}

type StrictRouteRecordRawByName<
  TRouteMap extends object,
  TName extends WevuRouteName<TRouteMap>,
> = RouteRecordCommon<TRouteMap> & {
  name: TName
  path: WevuNamedRoutePath<TRouteMap, TName>
  meta: StrictRouteRecordMeta<TRouteMap, TName>
  children?: readonly RouteRecordRaw<TRouteMap>[]
}

export type RouteRecordRaw<TRouteMap extends object = WevuNamedRouteMap>
  = IsBroadRouteMap<TRouteMap> extends true
    ? BroadRouteRecordRaw<TRouteMap>
    : {
        [TName in WevuRouteName<TRouteMap>]: StrictRouteRecordRawByName<TRouteMap, TName>
      }[WevuRouteName<TRouteMap>]

export type NamedRouteRecord<TRouteMap extends object = WevuNamedRouteMap>
  = RouteRecordRaw<TRouteMap> extends infer TRoute
    ? TRoute extends { name: string, path: string }
      ? Pick<TRoute, 'name' | 'path'>
      : never
    : never

export type NamedRoutes<TRouteMap extends object = WevuNamedRouteMap>
  = IsBroadRouteMap<TRouteMap> extends true
    ? Readonly<Record<string, string>> | readonly RouteRecordRaw<TRouteMap>[]
    : readonly RouteRecordRaw<TRouteMap>[]

export type RouteRecordMatched<TRouteMap extends object = WevuNamedRouteMap>
  = IsBroadRouteMap<TRouteMap> extends true
    ? {
        name: string
        path: string
        aliasPath?: string
        meta?: RouteMeta
      }
    : {
        [TName in WevuRouteName<TRouteMap>]: {
          name: TName
          path: string
          aliasPath?: string
          meta: WevuNamedRouteMeta<TRouteMap, TName>
        }
      }[WevuRouteName<TRouteMap>]

/**
 * 守卫 / 驱动校验的返回值。
 *
 * - `void` / `true`：放行；
 * - `false`：中止，产出 aborted 失败；
 * - `Error`：以该错误中止（对齐 Vue Router；`message` 保留在失败原因里）；
 * - `NavigationFailure`：以携带 type 的失败中止（原样透传）；
 * - 原始位置：改道，交框架解析；
 * - `NavigationRedirect`：改道并显式声明 replace。
 */
export type NavigationGuardResult<TRouteMap extends object = WevuNamedRouteMap>
  = | void
    | boolean
    | Error
    | NavigationFailure<TRouteMap>
    | RouteLocationRaw<TRouteMap>
    | NavigationRedirect<TRouteMap>

export type NavigationGuard<TRouteMap extends object = WevuNamedRouteMap> = (
  to: RouteLocationNormalizedLoaded<TRouteMap> | undefined,
  from: RouteLocationNormalizedLoaded<TRouteMap>,
  context?: NavigationGuardContext<TRouteMap>,
) => NavigationGuardResult<TRouteMap> | Promise<NavigationGuardResult<TRouteMap>>

/**
 * 页面/组件离开守卫（`onBeforeRouteLeave`）。
 *
 * 严格采用返回值式守卫协议（不支持已弃用的 `next()` 回调）：
 * - `void` / `true`：放行；
 * - `false` / `Error` / `NavigationFailure`：中止导航；
 * - 原始位置或 `NavigationRedirect`：重定向（仅程序化前向导航支持重定向，返回导航中重定向会中止）。
 *
 * 仅对程序化导航（`router.push` / `router.replace` / `router.back` / `router.go`）生效；
 * 微信小程序原生导航栏返回按钮或系统手势返回在宿主已发生后无法事后取消。
 */
export type RouteLeaveGuard<TRouteMap extends object = WevuNamedRouteMap> = NavigationGuard<TRouteMap>

/**
 * 页面/组件路由更新守卫（`onBeforeRouteUpdate`）。
 *
 * 当程序化导航复用当前页面（目标与来源属于同路径/同路由记录，仅 params / query / hash 变化）时触发；
 * 严格采用返回值式守卫协议（不支持已弃用的 `next()` 回调）。
 */
export type RouteUpdateGuard<TRouteMap extends object = WevuNamedRouteMap> = (
  to: RouteLocationNormalizedLoaded<TRouteMap>,
  from: RouteLocationNormalizedLoaded<TRouteMap>,
  context?: NavigationGuardContext<TRouteMap>,
) => NavigationGuardResult<TRouteMap> | Promise<NavigationGuardResult<TRouteMap>>

export type NavigationAfterEach<TRouteMap extends object = WevuNamedRouteMap> = (
  to: RouteLocationNormalizedLoaded<TRouteMap> | undefined,
  from: RouteLocationNormalizedLoaded<TRouteMap>,
  failure?: NavigationFailure<TRouteMap>,
  context?: NavigationAfterEachContext<TRouteMap>,
) => void | Promise<void>

export interface NavigationGuardContext<TRouteMap extends object = WevuNamedRouteMap> {
  readonly mode: NavigationMode
  readonly to?: RouteLocationNormalizedLoaded<TRouteMap>
  readonly from: RouteLocationNormalizedLoaded<TRouteMap>
  readonly nativeRouter: SetupContextRouter
}

export interface NavigationAfterEachContext<TRouteMap extends object = WevuNamedRouteMap> {
  readonly mode: NavigationMode
  readonly to?: RouteLocationNormalizedLoaded<TRouteMap>
  readonly from: RouteLocationNormalizedLoaded<TRouteMap>
  readonly nativeRouter: SetupContextRouter
  readonly failure?: NavigationFailure<TRouteMap>
}

export interface NavigationErrorContext<TRouteMap extends object = WevuNamedRouteMap> {
  readonly mode: NavigationMode
  readonly to?: RouteLocationNormalizedLoaded<TRouteMap>
  readonly from: RouteLocationNormalizedLoaded<TRouteMap>
  readonly nativeRouter: SetupContextRouter
  readonly failure: NavigationFailure<TRouteMap>
}

export type NavigationErrorHandler<TRouteMap extends object = WevuNamedRouteMap> = (
  error: unknown,
  context: NavigationErrorContext<TRouteMap>,
) => void | Promise<void>

export interface UseRouteOptions<TRouteMap extends object = WevuNamedRouteMap> {
  /**
   * 解析路由快照：在框架解析结果之上做一次收窄或补充。
   */
  resolveRoute?: (
    route: RouteLocationNormalizedLoaded<TRouteMap>,
  ) => RouteLocationNormalizedLoaded<TRouteMap>
}

export interface UseRouterOptions<TRouteMap extends object = WevuNamedRouteMap> {
  /** 历史模式；默认使用小程序原生页面栈。 */
  history?: RouterHistory
  tabBarEntries?: readonly (TypedRouterTabBarUrl | string)[]
  /**
   * Vue Router 对齐入口：推荐使用 `routes`
   */
  routes?: readonly RouteRecordInput<TRouteMap>[]
  /**
   * 兼容入口：支持对象 map 或路由记录数组
   */
  namedRoutes?: NamedRoutes<TRouteMap>
  paramsMode?: RouteParamsMode
  /** 按路由名配置字段转换；未声明的字段沿用全局编解码器。 */
  routeParsers?: Readonly<Record<string, RouteParsers>>
  maxRedirects?: number
  /**
   * 首屏导航守卫模式。默认立即挂载页面，只有明确配置 `blocking` 时才等待守卫完成。
   */
  initialNavigationMode?: InitialNavigationMode
  /**
   * blocking 首屏导航守卫的最大等待时间（毫秒），超时后放行页面挂载。
   */
  initialNavigationTimeout?: number
  parseQuery?: RouteQueryParser
  stringifyQuery?: RouteQueryStringifier
  /**
   * 异常型导航失败时是否以 Promise reject 抛出失败对象。
   *
   * - `true`：更贴近 Vue Router 心智（默认）
   * - `false`：始终以返回值形式携带失败对象
   */
  rejectOnError?: boolean
  /**
   * 路由路径匹配是否区分大小写。
   *
   * 微信小程序 `app.json` 页面路径默认区分大小写，因此默认保持 `true`；
   * 设为 `false` 时，静态路径、别名与动态路由静态段均按大小写不敏感匹配，
   * 并在命中后回写规范路径以保持原生页面跳转拼写一致。
   *
   * @default true
   */
  caseSensitive?: boolean
  /**
   * 开发态导航到未匹配任何路由记录的位置时是否输出告警。
   *
   * - 未显式指定时：路由表已注册至少一条路由记录才输出告警，空路由表默认静默以兼容存量原生路径跳转；
   * - `true`：开发态下无论路由表是否为空，未匹配导航均输出告警；
   * - `false`：始终关闭未匹配导航告警。
   */
  warnUnmatched?: boolean
}

export type RouterResolve<TRouteMap extends object = WevuNamedRouteMap>
  = IsBroadRouteMap<TRouteMap> extends true
    ? (to: RouteLocationRaw<TRouteMap>) => RouteLocationNormalizedLoaded<TRouteMap>
    : {
        <TName extends WevuRouteName<TRouteMap>>(
          to: RouteLocationNamedRaw<TRouteMap, TName>,
        ): RouteLocationNormalizedByName<TRouteMap, TName>
        (to: RouteLocationRaw<TRouteMap>): RouteLocationNormalizedLoaded<TRouteMap>
      }

export interface AddRoute<TRouteMap extends object = WevuNamedRouteMap> {
  (route: RouteRecordRaw<TRouteMap>): () => void
  (parentName: WevuRouteName<TRouteMap>, route: RouteRecordRaw<TRouteMap>): () => void
}

export interface RouterNavigation<TRouteMap extends object = WevuNamedRouteMap> {
  readonly nativeRouter: SetupContextRouter
  readonly options: Readonly<UseRouterOptions<TRouteMap>>
  readonly currentRoute: Readonly<RouteLocationNormalizedLoaded<TRouteMap>>
  install: (app?: unknown) => void
  resolve: RouterResolve<TRouteMap>
  isReady: () => Promise<void>
  push: (to: RouteLocationRaw<TRouteMap>) => Promise<void | NavigationFailure<TRouteMap>>
  replace: (to: RouteLocationRaw<TRouteMap>) => Promise<void | NavigationFailure<TRouteMap>>
  back: (delta?: number) => Promise<void | NavigationFailure<TRouteMap>>
  go: (delta: number) => Promise<void | NavigationFailure<TRouteMap>>
  forward: () => Promise<void | NavigationFailure<TRouteMap>>
  hasRoute: (name: WevuRouteName<TRouteMap>) => boolean
  getRoutes: () => readonly RouteRecordRaw<TRouteMap>[]
  addRoute: AddRoute<TRouteMap>
  removeRoute: (name: WevuRouteName<TRouteMap>) => void
  clearRoutes: () => void
  beforeEach: (guard: NavigationGuard<TRouteMap>) => () => void
  beforeResolve: (guard: NavigationGuard<TRouteMap>) => () => void
  afterEach: (hook: NavigationAfterEach<TRouteMap>) => () => void
  onError: (handler: NavigationErrorHandler<TRouteMap>) => () => void
}

export type WevuAutoRoute<TRouteMap extends object = WevuNamedRouteMap>
  = IsBroadRouteMap<TRouteMap> extends true
    ? {
        readonly name: string
        readonly path: string
        readonly meta: RouteMeta
      }
    : {
        [TName in WevuRouteName<TRouteMap>]: {
          readonly name: TName
          readonly path: WevuNamedRoutePath<TRouteMap, TName>
          readonly meta: StrictRouteRecordMeta<TRouteMap, TName>
        }
      }[WevuRouteName<TRouteMap>]
