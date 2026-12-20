import type {
  AddRoute,
  InitialNavigationMode,
  LocationQuery,
  NavigationAfterEachContext,
  NavigationErrorContext,
  NavigationFailure,
  NavigationGuardContext,
  NavigationRedirect,
  RouteLeaveGuard,
  RouteLocationNormalizedLoaded,
  RouteLocationRedirectedFrom,
  RouteParamsMode,
  RouteRecordInput,
  RouteRecordMatched,
  RouteRecordRaw,
  RouterNavigation,
  RouteUpdateGuard,
  SetupContextRouter,
  UseRouterOptions,
} from 'wevu/router'
import { expectError, expectType } from 'tsd'
import { createApp } from 'wevu'
import {
  createNavigationFailure,
  createRouter,
  isNavigationFailure,
  NavigationFailureType,
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  parseQuery,
  resolveRouteLocation,
  stringifyQuery,
  useNativePageRouter,
  useNativeRouter,
  useRoute,
  useRouter,
} from 'wevu/router'

const fieldRouter = createRouter({
  routes: [{ name: 'item', path: '/item/:id' }, { name: 'home', path: '/' }],
  routeParsers: {
    item: {
      params: { id: { required: true, get: Number, set: (id: number) => String(id) } },
      query: {
        page: { default: 1, get: (v: string | null) => v === null ? null : Number(v), set: (v: number) => String(v) },
        tag: { format: 'array', get: values => values.map(Number), set: (values: number[]) => values.map(String) },
        q: { get: v => v, set: String },
      },
    },
  },
})
const item = fieldRouter.resolve({ name: 'item', params: { id: 2 } })
expectType<number>(item.params.id)
expectType<number>(item.query.page)
expectType<number[]>(item.query.tag)
expectType<string | null | undefined>(item.query.q)
expectType<LocationQuery>(fieldRouter.resolve({ name: 'home' }).query)
expectError(fieldRouter.resolve({ name: 'item' }))
expectError(fieldRouter.push({ name: 'item', params: { id: '2' } }))
expectError(fieldRouter.replace({ name: 'item', params: { id: 1 }, query: { tag: 2 } }))
expectError(createRouter({ routeParsers: { item: { query: { q: { get: Number } } } } }))

const parsed = parseQuery('?foo=1&flag')
expectType<LocationQuery>(parsed)

const serialized = stringifyQuery({
  foo: '1',
  flag: null,
  count: 1,
  enabled: true,
})
expectType<string>(serialized)

const resolved = resolveRouteLocation('./detail?tab=all', 'pages/home/index')
expectType<RouteLocationNormalizedLoaded>(resolved)

const resolvedWithMeta = resolveRouteLocation({
  path: '/pages/post/index',
  hash: 'comment',
  name: 'post-detail',
  params: {
    id: 1,
    tags: ['news', true],
  },
})
expectType<RouteLocationNormalizedLoaded>(resolvedWithMeta)

const route = useRoute()
expectType<Readonly<RouteLocationNormalizedLoaded>>(route)
expectType<'loose' | 'strict'>({} as RouteParamsMode)
const initialNavigationMode: InitialNavigationMode = 'eager'
expectType<'eager' | 'blocking'>({} as InitialNavigationMode)

const navigationOptions: UseRouterOptions = {
  tabBarEntries: ['pages/home/index'],
  paramsMode: 'strict',
  initialNavigationTimeout: 12_000,
  initialNavigationMode,
  routes: [
    {
      name: 'home',
      path: '/pages/home/index',
    },
  ],
  namedRoutes: {
    'home': '/pages/home/index',
    'post-detail': '/pages/post/:id/index',
  },
  parseQuery: (search) => {
    return {
      from: search || null,
    }
  },
  stringifyQuery: (query) => {
    const from = (query as Record<string, unknown>).from
    return typeof from === 'string' ? `from=${from}` : ''
  },
  rejectOnError: true,
  caseSensitive: false,
  warnUnmatched: true,
}
const navigation = createRouter(navigationOptions)
expectType<RouterNavigation>(navigation)
expectType<RouterNavigation>(useRouter())
expectType<ReturnType<typeof createApp>>(createApp({ setup() {} }).use(navigation))
expectType<AddRoute>(navigation.addRoute)
expectType<Readonly<UseRouterOptions>>(navigation.options)
expectType<number | undefined>(navigation.options.initialNavigationTimeout)
expectType<'eager' | 'blocking' | undefined>(navigation.options.initialNavigationMode)
expectType<boolean | undefined>(navigation.options.caseSensitive)
expectType<boolean | undefined>(navigation.options.warnUnmatched)
expectType<readonly RouteRecordInput[] | undefined>(navigation.options.routes)

expectError(createRouter({ caseSensitive: 'false' }))
expectError(createRouter({ caseSensitive: 1 }))
expectError(createRouter({ warnUnmatched: 'always' }))
expectError(createRouter({ warnUnmatched: 0 }))
expectType<void>(navigation.install())
expectType<SetupContextRouter>(useNativeRouter())
expectType<SetupContextRouter>(useNativePageRouter())
expectType<Readonly<RouteLocationNormalizedLoaded>>(navigation.currentRoute)
expectType<boolean>(navigation.hasRoute('home'))
expectType<readonly RouteRecordRaw[]>(navigation.getRoutes())
const removeDynamicRoute = navigation.addRoute({
  name: 'dynamic-post',
  path: '/pages/post/:id/index',
  alias: ['/pages/article/:id/index'],
  children: [
    {
      name: 'dynamic-post-reply',
      path: 'reply/:replyId',
    },
  ],
  meta: {
    requiresAuth: true,
  },
  redirect: '/pages/login/index',
  beforeEnter: (to, from, context) => {
    expectType<RouteLocationNormalizedLoaded | undefined>(to)
    expectType<RouteLocationNormalizedLoaded>(from)
    expectType<NavigationGuardContext | undefined>(context)
    return true
  },
})
expectType<() => void>(removeDynamicRoute)
const removeChildRoute = navigation.addRoute('home', {
  name: 'home-settings',
  path: 'settings',
})
expectType<() => void>(removeChildRoute)
expectType<void>(navigation.removeRoute('dynamic-post'))
expectType<void>(navigation.clearRoutes())
expectType<Promise<void>>(navigation.isReady())
expectType<Promise<void | NavigationFailure>>(navigation.go(-1))
expectType<Promise<void | NavigationFailure>>(navigation.forward())

const resolvedByName = navigation.resolve({
  name: 'post-detail',
  params: {
    id: 1,
  },
  query: {
    from: 'feed',
  },
})
expectType<RouteLocationNormalizedLoaded>(resolvedByName)
expectType<string | undefined>(resolvedByName.name)
expectType<string | undefined>(resolvedByName.href)
expectType<readonly RouteRecordMatched[] | undefined>(resolvedByName.matched)
const firstMatchedRecord = resolvedByName.matched?.[0]
expectType<string | undefined>(firstMatchedRecord?.aliasPath)
expectType<RouteLocationRedirectedFrom | undefined>(resolvedByName.redirectedFrom)

const removeGuard = navigation.beforeEach((to, from, context) => {
  expectType<RouteLocationNormalizedLoaded | undefined>(to)
  expectType<RouteLocationNormalizedLoaded>(from)
  expectType<NavigationGuardContext | undefined>(context)
  return true
})
expectType<() => void>(removeGuard)

const removeResolveGuard = navigation.beforeResolve((to, from, context) => {
  expectType<RouteLocationNormalizedLoaded | undefined>(to)
  expectType<RouteLocationNormalizedLoaded>(from)
  expectType<NavigationGuardContext | undefined>(context)
  return {
    to: '/pages/login/index?from=guard',
    replace: true,
  }
})
expectType<() => void>(removeResolveGuard)

const removeAfterEach = navigation.afterEach((to, from, failure, context) => {
  expectType<RouteLocationNormalizedLoaded | undefined>(to)
  expectType<RouteLocationNormalizedLoaded>(from)
  expectType<NavigationFailure | undefined>(failure)
  expectType<NavigationAfterEachContext | undefined>(context)
})
expectType<() => void>(removeAfterEach)

const removeOnError = navigation.onError((error, context: NavigationErrorContext) => {
  expectType<unknown>(error)
  expectType<'push' | 'replace' | 'back'>(context.mode)
  expectType<RouteLocationNormalizedLoaded | undefined>(context.to)
  expectType<RouteLocationNormalizedLoaded>(context.from)
  expectType<NavigationFailure>(context.failure)
})
expectType<() => void>(removeOnError)

const failure = createNavigationFailure(NavigationFailureType.cancelled)
expectType<NavigationFailure>(failure)
expectType<boolean>(isNavigationFailure(failure))

const redirect: NavigationRedirect = {
  to: '/pages/login/index',
  replace: true,
}
expectType<NavigationRedirect>(redirect)

const leaveGuard: RouteLeaveGuard = (to, from, context) => {
  expectType<RouteLocationNormalizedLoaded | undefined>(to)
  expectType<RouteLocationNormalizedLoaded>(from)
  expectType<NavigationGuardContext | undefined>(context)
  return false
}
const stopLeaveGuard = onBeforeRouteLeave(leaveGuard)
expectType<() => void>(stopLeaveGuard)

const stopAsyncLeaveGuard = onBeforeRouteLeave(async (to, from) => {
  expectType<RouteLocationNormalizedLoaded | undefined>(to)
  expectType<RouteLocationNormalizedLoaded>(from)
  return { to: '/pages/login/index', replace: true }
})
expectType<() => void>(stopAsyncLeaveGuard)

const updateGuard: RouteUpdateGuard = (to, from, context) => {
  expectType<RouteLocationNormalizedLoaded>(to)
  expectType<RouteLocationNormalizedLoaded>(from)
  expectType<NavigationGuardContext | undefined>(context)
  return true
}
const stopUpdateGuard = onBeforeRouteUpdate(updateGuard)
expectType<() => void>(stopUpdateGuard)

const stopAsyncUpdateGuard = onBeforeRouteUpdate(async (to, from) => {
  expectType<RouteLocationNormalizedLoaded>(to)
  expectType<RouteLocationNormalizedLoaded>(from)
  return new Error('invalid update')
})
expectType<() => void>(stopAsyncUpdateGuard)

// 负向用例：禁止无效返回值与已弃用的 next() 回调签名
expectError(onBeforeRouteLeave(() => 123))
expectError(onBeforeRouteUpdate(() => 123))
expectError(onBeforeRouteLeave((_to, _from, next: () => void) => {
  next()
}))
expectError(onBeforeRouteUpdate((_to, _from, next: () => void) => {
  next()
}))
