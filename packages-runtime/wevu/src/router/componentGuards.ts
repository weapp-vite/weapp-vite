import type { WevuNamedRouteMap } from '../router'
import type { MiniProgramPageLike } from '../routerInternal/types'
import type { InternalRuntimeState } from '../runtime/types'
import type {
  NavigationGuard,
  RouteLeaveGuard,
  RouteLocationNormalizedLoaded,
  RouterNavigation,
  RouteUpdateGuard,
} from './types'
import { WEVU_HOOKS_KEY, WEVU_NATIVE_INSTANCE_KEY } from '@weapp-core/constants'
import { getCurrentScope, onScopeDispose } from '../reactivity'
import { resolvePath } from '../routerInternal/path'
import { warnRouteConfig } from '../routerInternal/recordsWarnings'
import { getCurrentInstance, getCurrentSetupContext, pushHook } from '../runtime/hooks/base'
import { getCurrentMiniProgramPages } from '../runtime/platform'
import { getActiveRouter } from './instance'

type ComponentGuardKind = 'leave' | 'update'
type GuardHookHandler = (...args: any[]) => void

interface GuardHostPage extends MiniProgramPageLike {
  __wevu?: unknown
  __wxWebviewId__?: number | string
  [WEVU_NATIVE_INSTANCE_KEY]?: GuardHostPage
  [WEVU_HOOKS_KEY]?: Record<string, GuardHookHandler | GuardHookHandler[]>
  $?: GuardHostPage
  selectOwnerComponent?: () => GuardHostPage | null | undefined
}

interface OwnerPageResolution {
  page: GuardHostPage | undefined
  confirmed: boolean
  route: string | undefined
}

interface RegisteredComponentGuard {
  readonly kind: ComponentGuardKind
  readonly guard: NavigationGuard
  readonly runner: NavigationGuard
  readonly instance: GuardHostPage
  ownerPage: GuardHostPage | undefined
  ownerConfirmed: boolean
  ownerRoute: string | undefined
  visible: boolean
  disposed: boolean
  unregister: () => void
}

/**
 * 路由实例持有的页面/组件守卫注册表。
 */
export interface ComponentGuardRegistry {
  /** 注册一个离开或更新守卫，返回幂等注销函数。 */
  register: (kind: ComponentGuardKind, guard: NavigationGuard, instance: GuardHostPage) => () => void
  /** 读取当前栈顶活跃页面及其活跃子组件的 `onBeforeRouteLeave` 守卫快照。 */
  getLeaveGuards: () => ReadonlySet<NavigationGuard>
  /** 读取当前栈顶活跃页面及其活跃子组件的 `onBeforeRouteUpdate` 守卫快照。 */
  getUpdateGuards: () => ReadonlySet<NavigationGuard>
}

const routerComponentGuards = new WeakMap<RouterNavigation, ComponentGuardRegistry>()

/**
 * 判断当前是否处于开发态。
 *
 * 在 `tsdown` 发布构建中 `process.env.NODE_ENV` 会被静态替换为 `"production"` 或 `"development"`；
 * 若在未注入 `define` 的纯小程序宿主环境直接运行源码，捕获 `ReferenceError` 并按非开发态兜底。
 */
function isRouterDevEnvironment(): boolean {
  try {
    // eslint-disable-next-line mini-program/no-unsupported-runtime-api, node/prefer-global/process -- 构建期常量，两个发布入口分别替换为 production/development
    return process.env.NODE_ENV !== 'production'
  }
  catch {
    return false
  }
}

function warnComponentGuard(message: string): void {
  if (!isRouterDevEnvironment()) {
    return
  }
  warnRouteConfig(message)
}

function readPageRoute(page: MiniProgramPageLike | undefined): string | undefined {
  if (!page || typeof page !== 'object') {
    return undefined
  }
  const rawRoute = typeof page.route === 'string' && page.route
    ? page.route
    : typeof page.__route__ === 'string' && page.__route__
      ? page.__route__
      : undefined
  return rawRoute ? resolvePath(rawRoute, '') : undefined
}

function unwrapNativeInstance(instance: GuardHostPage): GuardHostPage {
  const native = instance[WEVU_NATIVE_INSTANCE_KEY]
  return native && typeof native === 'object' ? native : instance
}

function addInstanceHook(
  target: GuardHostPage,
  name: string,
  handler: GuardHookHandler,
): () => void {
  pushHook(target as InternalRuntimeState, name, handler)
  return () => {
    const bucket = target[WEVU_HOOKS_KEY]
    const hooks = bucket?.[name]
    if (bucket && Array.isArray(hooks)) {
      // 不原地修改正在被生命周期分发器遍历的数组，避免跳过后续用户 hook。
      bucket[name] = hooks.filter(hook => hook !== handler)
    }
  }
}

function canAttachWevuHooks(target: GuardHostPage): boolean {
  return target.__wevu !== undefined || target[WEVU_HOOKS_KEY] !== undefined
}

/**
 * 解析组件或页面实例对应的宿主页面归属。
 *
 * 优先按 `getCurrentPages()` 对象引用、`__wxWebviewId__` 与 `selectOwnerComponent()` 确定精确页面身份，
 * 避免同路由多实例压栈时按路径误判；在单测或无显式宿主引用场景回退到当前栈顶页面或实例自身路由。
 */
function resolveOwnerPage(instance: GuardHostPage): OwnerPageResolution {
  const pages = getCurrentMiniProgramPages() as GuardHostPage[]
  const visited = new Set<object>()
  let cursor: GuardHostPage | null | undefined = instance

  while (cursor && typeof cursor === 'object' && !visited.has(cursor)) {
    visited.add(cursor)
    if (pages.includes(cursor)) {
      return {
        page: cursor,
        confirmed: true,
        route: readPageRoute(cursor),
      }
    }
    const pageId = cursor.__wxWebviewId__
    if (pageId !== undefined) {
      const matched = pages.find(candidate => candidate.__wxWebviewId__ === pageId)
      if (matched) {
        return {
          page: matched,
          confirmed: true,
          route: readPageRoute(matched),
        }
      }
    }
    const nativeCandidate: GuardHostPage | undefined = cursor[WEVU_NATIVE_INSTANCE_KEY] ?? cursor.$
    if (nativeCandidate && typeof nativeCandidate === 'object' && !visited.has(nativeCandidate)) {
      cursor = nativeCandidate
      continue
    }
    const ownerComponent: GuardHostPage | null | undefined = typeof cursor.selectOwnerComponent === 'function'
      ? cursor.selectOwnerComponent()
      : undefined
    cursor = ownerComponent && typeof ownerComponent === 'object' ? ownerComponent : undefined
  }

  const nativeInstance = unwrapNativeInstance(instance)
  const selfRoute = readPageRoute(nativeInstance)
  if (selfRoute) {
    return {
      page: nativeInstance,
      confirmed: false,
      route: selfRoute,
    }
  }

  if (pages.length > 0) {
    const topPage = pages[pages.length - 1]
    return {
      page: topPage,
      confirmed: false,
      route: readPageRoute(topPage),
    }
  }

  return {
    page: undefined,
    confirmed: false,
    route: undefined,
  }
}

function isEntryActive(entry: RegisteredComponentGuard): boolean {
  if (entry.disposed || !entry.visible) {
    return false
  }
  const pages = getCurrentMiniProgramPages() as GuardHostPage[]
  if (pages.length === 0) {
    return true
  }
  const topPage = pages[pages.length - 1]
  const ownerPage = entry.ownerPage
  if (!ownerPage) {
    return true
  }
  if (pages.includes(ownerPage)) {
    return topPage === ownerPage
  }
  if (ownerPage.__wxWebviewId__ !== undefined && topPage?.__wxWebviewId__ !== undefined) {
    return ownerPage.__wxWebviewId__ === topPage.__wxWebviewId__
  }
  if (entry.ownerConfirmed) {
    return false
  }
  const topRoute = readPageRoute(topPage)
  if (entry.ownerRoute && topRoute && entry.ownerRoute !== topRoute) {
    return false
  }
  return true
}

function resolveLeafMatchedIdentity(route: RouteLocationNormalizedLoaded): string | undefined {
  const matched = route.matched
  if (matched && matched.length > 0) {
    const leaf = matched[matched.length - 1]
    if (leaf) {
      return `${leaf.name}::${leaf.path}`
    }
  }
  if (route.name !== undefined) {
    return `name::${route.name}`
  }
  return undefined
}

/**
 * 判断一次导航是否属于「同路径 / 同页面复用且仅参数、query 或 hash 变化」的路由更新。
 *
 * - 当来源或目标路径为空，或 `fullPath` 完全相同时返回 `false`；
 * - 当 `path` 相同且 `fullPath` 不同（query/hash 变化）时返回 `true`；
 * - 当动态路由参数变化且叶子匹配记录（或命名路由名）一致时返回 `true`。
 */
export function isSameRoutePageUpdate(
  to: RouteLocationNormalizedLoaded,
  from: RouteLocationNormalizedLoaded,
): boolean {
  if (!from.path || !to.path) {
    return false
  }
  if (to.fullPath === from.fullPath) {
    return false
  }
  if (to.path === from.path) {
    return true
  }
  const fromIdentity = resolveLeafMatchedIdentity(from)
  const toIdentity = resolveLeafMatchedIdentity(to)
  return Boolean(fromIdentity && toIdentity && fromIdentity === toIdentity)
}

/**
 * 创建路由器专属的页面/组件守卫注册表。
 */
export function createComponentGuardRegistry(): ComponentGuardRegistry {
  const leaveEntries = new Set<RegisteredComponentGuard>()
  const updateEntries = new Set<RegisteredComponentGuard>()

  function getBucket(kind: ComponentGuardKind): Set<RegisteredComponentGuard> {
    return kind === 'leave' ? leaveEntries : updateEntries
  }

  function register(
    kind: ComponentGuardKind,
    guard: NavigationGuard,
    instance: GuardHostPage,
  ): () => void {
    const bucket = getBucket(kind)
    const cleanups: Array<() => void> = []
    const ownerCleanups: Array<() => void> = []
    let boundOwnerHookTarget: GuardHostPage | undefined

    const entry: RegisteredComponentGuard = {
      kind,
      guard,
      runner: (to, from, context) => {
        if (entry.disposed) {
          return undefined
        }
        return guard(to, from, context)
      },
      instance,
      ownerPage: undefined,
      ownerConfirmed: false,
      ownerRoute: undefined,
      visible: true,
      disposed: false,
      unregister: () => {},
    }

    const clearOwnerCleanups = () => {
      for (const cleanup of ownerCleanups) {
        cleanup()
      }
      ownerCleanups.length = 0
      boundOwnerHookTarget = undefined
    }

    const unregister = () => {
      if (entry.disposed) {
        return
      }
      entry.disposed = true
      bucket.delete(entry)
      clearOwnerCleanups()
      for (const cleanup of cleanups) {
        cleanup()
      }
      cleanups.length = 0
    }
    entry.unregister = unregister

    const bindOwnerPage = () => {
      if (entry.disposed || entry.ownerConfirmed) {
        return
      }
      const resolved = resolveOwnerPage(instance)
      if (!resolved.page && !resolved.route) {
        return
      }
      entry.ownerPage = resolved.page
      entry.ownerConfirmed = resolved.confirmed
      entry.ownerRoute = resolved.route

      const nativeInstance = unwrapNativeInstance(instance)
      const ownerTarget = resolved.page
      if (
        ownerTarget
        && ownerTarget !== instance
        && ownerTarget !== nativeInstance
        && ownerTarget !== boundOwnerHookTarget
        && canAttachWevuHooks(ownerTarget)
      ) {
        clearOwnerCleanups()
        boundOwnerHookTarget = ownerTarget
        ownerCleanups.push(
          addInstanceHook(ownerTarget, 'onHide', () => {
            entry.visible = false
          }),
          addInstanceHook(ownerTarget, 'onShow', () => {
            entry.visible = true
          }),
          addInstanceHook(ownerTarget, 'onUnload', unregister),
        )
      }
    }

    bucket.add(entry)
    cleanups.push(
      addInstanceHook(instance, 'onAttached', bindOwnerPage),
      addInstanceHook(instance, 'onShow', () => {
        bindOwnerPage()
        entry.visible = true
      }),
      addInstanceHook(instance, 'onHide', () => {
        entry.visible = false
      }),
      addInstanceHook(instance, 'onUnload', unregister),
      addInstanceHook(instance, 'onDetached', unregister),
    )

    if (getCurrentScope()) {
      onScopeDispose(unregister)
    }

    bindOwnerPage()
    return unregister
  }

  function collectActiveGuards(kind: ComponentGuardKind): ReadonlySet<NavigationGuard> {
    const active = new Set<NavigationGuard>()
    for (const entry of getBucket(kind)) {
      if (isEntryActive(entry)) {
        active.add(entry.runner)
      }
    }
    return active
  }

  return {
    register,
    getLeaveGuards: () => collectActiveGuards('leave'),
    getUpdateGuards: () => collectActiveGuards('update'),
  }
}

/**
 * 关联路由器实例与其组件守卫注册表。
 */
export function registerRouterComponentGuards(
  router: RouterNavigation,
  registry: ComponentGuardRegistry,
): void {
  routerComponentGuards.set(router, registry)
}

function getRouterComponentGuards(router: RouterNavigation): ComponentGuardRegistry | undefined {
  return routerComponentGuards.get(router)
}

function resolveCurrentGuardInstance(): GuardHostPage | undefined {
  const current = getCurrentInstance()
  if (current && typeof current === 'object') {
    return current as GuardHostPage
  }
  const setupInstance = getCurrentSetupContext<{ instance?: unknown }>()?.instance
  if (setupInstance && typeof setupInstance === 'object') {
    return setupInstance as GuardHostPage
  }
  return undefined
}

function registerComponentGuard(
  kind: ComponentGuardKind,
  hookName: 'onBeforeRouteLeave' | 'onBeforeRouteUpdate',
  guard: NavigationGuard,
): () => void {
  if (typeof guard !== 'function') {
    warnComponentGuard(`${hookName}() 需要传入守卫函数，本次注册已忽略。`)
    return () => {}
  }

  const instance = resolveCurrentGuardInstance()
  if (!instance) {
    warnComponentGuard(`${hookName}() 必须在组件或页面的 setup() 同步阶段调用，当前未检测到活跃实例，本次注册已忽略。`)
    return () => {}
  }

  const router = getActiveRouter()
  const registry = router ? getRouterComponentGuards(router) : undefined
  if (!registry) {
    warnComponentGuard(`${hookName}() 未找到已创建的 router 实例，请先调用 createRouter()，本次注册已忽略。`)
    return () => {}
  }

  return registry.register(kind, guard, instance)
}

/**
 * 注册页面或组件级别的路由离开守卫（对齐 Vue Router `onBeforeRouteLeave`）。
 *
 * - 仅采用返回值式守卫协议（`false` / `Error` / `NavigationFailure` 中止，位置对象或字符串重定向，`void` / `true` 放行），不支持 `next()` 回调。
 * - 仅对程序化导航（`router.push` / `router.replace` / `router.back` / `router.go`）生效；用户触发的微信小程序原生导航栏返回或系统手势返回在宿主已发生后无法事后取消。
 * - 组件卸载（`onUnmounted` / `onUnload` / `onDetached`）或 `effectScope` 销毁时自动注销；页面被压栈隐藏（retained）期间处于失活状态，不会误拦栈顶页面导航，切回显示（`onShow`）后恢复生效。
 *
 * @returns 手动注销当前守卫的函数（幂等）。
 */
export function onBeforeRouteLeave<TRouteMap extends object = WevuNamedRouteMap>(
  leaveGuard: RouteLeaveGuard<NoInfer<TRouteMap>>,
): () => void {
  return registerComponentGuard(
    'leave',
    'onBeforeRouteLeave',
    leaveGuard as unknown as NavigationGuard,
  )
}

/**
 * 注册页面或组件级别的路由更新守卫（对齐 Vue Router `onBeforeRouteUpdate`）。
 *
 * - 在程序化导航复用当前页面（同路径或同路由记录，仅 params / query / hash 变化）时触发，位于 `beforeEach` 之后、`beforeEnter` / `beforeResolve` 之前。
 * - 仅采用返回值式守卫协议（不支持 `next()` 回调）。
 * - 组件卸载（`onUnmounted` / `onUnload` / `onDetached`）或 `effectScope` 销毁时自动注销；页面被压栈隐藏期间不会误触发。
 *
 * @returns 手动注销当前守卫的函数（幂等）。
 */
export function onBeforeRouteUpdate<TRouteMap extends object = WevuNamedRouteMap>(
  updateGuard: RouteUpdateGuard<NoInfer<TRouteMap>>,
): () => void {
  return registerComponentGuard(
    'update',
    'onBeforeRouteUpdate',
    updateGuard as unknown as NavigationGuard,
  )
}
