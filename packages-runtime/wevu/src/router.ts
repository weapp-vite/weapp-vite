import type { StaticPageDeclaration } from '@wevu/compiler/page-route'

import type { ParsedRouterFactory } from './routerInternal/parsers'
import { createRouter as createRouterBase } from './router/createRouter'
import { parseQuery, stringifyQuery } from './routerInternal/shared'

/**
 * 由 weapp-vite 生成的项目级命名路由声明会扩展此接口。
 */
export interface WevuNamedRouteMap {}

/**
 * definePage 声明页面命名路由（仅编译期宏，无运行时实现）。
 *
 * `name` 必须是应用内唯一的非空静态字符串，`meta` 仅支持有限 JSON 对象。
 * 参数只接受 `name` 与 `meta`；页面布局继续使用 `definePageMeta`，页面路径由构建工具推导。
 */
export declare function definePage(route: StaticPageDeclaration): void

export {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
} from './router/componentGuards'
export const createRouter = createRouterBase as ParsedRouterFactory & typeof createRouterBase
export type {
  RouterHistory,
  RouterHistoryAdapter,
  RouterHistoryCheck,
  RouterHistoryCheckResult,
  RouterHistoryContext,
  RouterHistoryContextBase,
  RouterHistoryEntryKeyReader,
  RouterHistoryHooks,
  RouterHistoryPage,
  RouterHistoryTraversal,
} from './router/history'
export { parseQuery, stringifyQuery }
export { createMiniProgramHistory } from './router/historyDriver'
export type { MiniProgramHistory } from './router/historyDriver'
export {
  createNavigationFailure,
  isNavigationFailure,
} from './router/navigationCore'
export { resolveRouteLocation } from './router/resolve'
export { usePageScrollRestoration, useScrollViewRestoration } from './router/scrollRestoration/adapters'
export { createScrollRestoration, useScrollRestoration } from './router/scrollRestoration/index'
export type {
  ScrollRestorationContext,
  ScrollRestorationController,
  ScrollRestorationHandle,
  ScrollRestorationKeyContext,
  ScrollRestorationNavigationType,
  ScrollRestorationOptions,
  ScrollRestorationRegistrationOptions,
  ScrollViewRestorationHandle,
  UseScrollRestorationOptions,
} from './router/scrollRestoration/types'
export { NavigationFailureType } from './router/types'
export type {
  AddRoute,
  InitialNavigationMode,
  LocationQuery,
  LocationQueryRaw,
  LocationQueryValue,
  LocationQueryValueRaw,
  NamedRouteRecord,
  NamedRoutes,
  NavigationAfterEach,
  NavigationAfterEachContext,
  NavigationErrorContext,
  NavigationErrorHandler,
  NavigationFailure,
  NavigationFailureTypeValue,
  NavigationGuard,
  NavigationGuardContext,
  NavigationGuardResult,
  NavigationMode,
  NavigationRedirect,
  RouteLeaveGuard,
  RouteLocationNamedRaw,
  RouteLocationNormalizedByName,
  RouteLocationNormalizedLoaded,
  RouteLocationRaw,
  RouteLocationRedirectedFrom,
  RouteMeta,
  RouteParams,
  RouteParamsMode,
  RouteParamsRaw,
  RouteParamValue,
  RouteParamValueRaw,
  RouteQueryParser,
  RouteQueryStringifier,
  RouteRecordInput,
  RouteRecordMatched,
  RouteRecordRaw,
  RouteRecordRedirect,
  RouterNavigation,
  RouterResolve,
  RouteUpdateGuard,
  UseRouterOptions,
  WevuAutoRoute,
  WevuBroadRouteMap,
  WevuNamedRouteDefinition,
  WevuNamedRouteMeta,
  WevuNamedRoutePath,
  WevuRouteName,
} from './router/types'
export type {
  UseRouteOptions,
} from './router/types'
export {
  useNativePageRouter,
  useNativeRouter,
  useRoute,
} from './router/useRoute'

export { useRouter } from './router/useRouter'
export type { RouteFieldParser, RouteFieldsNormalized, RouteFieldsRaw, RouteParsers } from './routerInternal/parsers'
export type {
  RouterNavigateToOption,
  RouterRedirectToOption,
  RouterReLaunchOption,
  RouterSwitchTabOption,
  SetupContextRouter,
  TypedRouterTabBarUrl,
  TypedRouterUrl,
  WevuTypedRouterRouteMap,
} from './runtime/types/props'

export type {
  StaticPageDeclaration,
  StaticRouteValue,
} from '@wevu/compiler/page-route'
