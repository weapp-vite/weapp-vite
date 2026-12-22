import type { ScrollRestorationContext } from '@/router'
import { WEVU_HOOKS_KEY } from '@weapp-core/constants'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from '@/reactivity'
import {
  createRouter,
  createScrollRestoration,
  isNavigationFailure,
  NavigationFailureType,
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  parseQuery,
  stringifyQuery,
  useRoute,
  useScrollRestoration,
} from '@/router'
import { clearActiveRouter } from '@/router/instance'
import { setCurrentInstance, setCurrentSetupContext } from '@/runtime/hooks'
import { createScrollHost, flushScrollJobs, setupScroll } from './helpers/scrollHost'

beforeEach(() => {
  vi.stubGlobal('wx', {
    switchTab: vi.fn(),
    reLaunch: vi.fn(),
    redirectTo: vi.fn(),
    navigateTo: vi.fn(),
    navigateBack: vi.fn(),
  })
})

afterEach(() => {
  clearActiveRouter()
  vi.unstubAllGlobals()
})

it('keeps prototype names as data and ignores inherited query fields', () => {
  const search = '__proto__&__proto__=&constructor=x&toString=y&hasOwnProperty=z'
  const query = parseQuery(search)
  expect(Object.getPrototypeOf(query)).toBeNull()
  expect(Object.getOwnPropertyDescriptor(query, '__proto__')?.value).toEqual([null, ''])
  expect(stringifyQuery(Object.assign(Object.create({ ignored: true }), { q: '' }))).toBe('q=')
  expect(stringifyQuery(query)).toBe(search)
})

it('round trips named field parsers through the classic URL codec', () => {
  const router = createRouter({
    routes: [{ name: 'item', path: '/item/:id' }, { name: 'plain', path: '/plain' }],
    routeParsers: {
      item: {
        params: { id: { required: true, get: value => Number(value?.slice(1)), set: (id: number) => `i${id}` } },
        query: {
          flag: { get: value => value, set: String },
          tags: { format: 'array', get: values => values.map(Number), set: (tags: number[]) => tags.map(String) },
        },
      },
    },
  })
  const result = router.resolve({ name: 'item', params: { id: 7 }, query: { tags: [2, 4], flag: null } })
  expect(result.fullPath).toBe('/item/i7?tags=2&tags=4&flag')
  expect(router.resolve(result.fullPath)).toMatchObject({ params: { id: 7 }, query: { tags: [2, 4], flag: null } })
  expect(router.resolve('/item/i7?flag&flag=').query).toEqual({ flag: '', tags: [] })
  expect(router.resolve('/plain?flag&flag=').query).toEqual({ flag: [null, ''] })
})

it('applies missing, nullish and thrown query fallbacks without swallowing required errors', () => {
  const error = new Error('invalid')
  function get(value: string | null) {
    if (value === 'bad') {
      throw error
    }
    return value === 'skip' ? undefined : value
  }
  const router = createRouter({
    routes: [{ name: 'list', path: '/list' }],
    routeParsers: {
      list: {
        query: {
          key: { get, set: String, required: true },
          page: { get, set: String, default: () => 'first' },
          extra: { get, set: String },
          ids: { format: 'array', get: values => values.map(get), set: (ids: string[]) => ids },
        },
      },
    },
  })
  for (const suffix of ['', '&page', '&page=skip', '&page=bad']) {
    const query = router.resolve(`/list?key=${suffix}&extra=bad&ids=bad`).query
    expect(Object.getPrototypeOf(query)).toBeNull()
    expect({ ...query }).toStrictEqual({ key: '', page: 'first', extra: undefined, ids: [] })
  }
  for (const suffix of ['', '?key', '?key=skip']) {
    expect(() => router.resolve(`/list${suffix}`)).toThrow('list.query.key')
  }
  expect(() => router.resolve('/list?key=bad')).toThrow(error)
})

it('uses array defaults before parsing missing values and propagates failed empty retries', () => {
  const error = new Error('cannot parse')
  const get = vi.fn(() => {
    throw error
  })
  const router = createRouter({
    routes: [{ name: 'list', path: '/list' }, { name: 'strict', path: '/strict' }],
    routeParsers: {
      list: { query: { ids: { format: 'array', get, set: (ids: string[]) => ids, default: () => ['all'] } } },
      strict: { query: { ids: { format: 'array', get, set: (ids: string[]) => ids } } },
    },
  })
  expect(router.resolve('/list').query.ids).toEqual(['all'])
  expect(get).not.toHaveBeenCalled()
  expect(router.resolve('/list?ids=x').query.ids).toEqual(['all'])
  expect(() => router.resolve('/strict?ids=x')).toThrow(error)
  expect(get).toHaveBeenLastCalledWith([])
})

it('rejects a missing required array before the empty-array fallback', () => {
  const router = createRouter({
    routes: [{ name: 'list', path: '/list' }],
    routeParsers: {
      list: { query: { ids: { required: true, format: 'array', get: values => values, set: (ids: string[]) => ids } } },
    },
  })
  expect(() => router.resolve('/list')).toThrow('list.query.ids')
  expect(router.resolve('/list?ids=1&ids=2').query.ids).toEqual(['1', '2'])
})

it('rejects incomplete parsers before resolving a location', () => {
  // @ts-expect-error 模拟未加载的解析器。
  expect(() => createRouter({ routeParsers: { item: { query: { id: undefined } } } })).toThrow('item.query.id')
  // @ts-expect-error 模拟空路由解析器项。
  expect(() => createRouter({ routeParsers: { item: undefined } })).toThrow('item')
})

describe('routeParsers boundaries and cross-feature integration', () => {
  it('sends wire-encoded query to native navigation without leaking default values and allows tab routes with default query', async () => {
    const navigateTo = vi.fn((opts: { url: string, success?: () => void }) => opts.success?.())
    const switchTab = vi.fn((opts: { url: string, success?: () => void }) => opts.success?.())
    vi.stubGlobal('wx', {
      switchTab,
      reLaunch: vi.fn(),
      redirectTo: vi.fn(),
      navigateTo,
      navigateBack: vi.fn(),
    })

    const router = createRouter({
      tabBarEntries: ['/pages/tab/index'],
      routes: [
        { name: 'tab', path: '/pages/tab/index' },
        { name: 'item', path: '/pages/item/:id' },
      ],
      routeParsers: {
        tab: {
          query: {
            page: { get: Number, set: (n: number) => String(n), default: 1 },
          },
        },
        item: {
          params: {
            id: { required: true, get: v => Number(v?.slice(1)), set: (n: number) => `i${n}` },
          },
          query: {
            page: { get: Number, set: (n: number) => `p${n}`, default: 1 },
            tag: { get: v => Number(v?.slice(1)), set: (n: number) => `t${n}` },
          },
        },
      },
    })

    await router.push({ name: 'item', params: { id: 7 }, query: { tag: 9 } })
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/item/i7?tag=t9',
    }))
    expect(router.currentRoute.params).toMatchObject({ id: 7 })
    expect(router.currentRoute.query).toMatchObject({ page: 1, tag: 9 })

    // tabBar 页面仅配置 query default 且未传 URL query 时不应被误判为 tabBarQuery 失败
    await router.push({ name: 'tab' })
    expect(switchTab).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/tab/index',
    }))
    expect(router.currentRoute.query).toMatchObject({ page: 1 })
  })

  it('handles required parser failures during push/replace without calling native navigation and supports addRoute', async () => {
    const navigateTo = vi.fn((opts: { url: string, success?: () => void }) => opts.success?.())
    vi.stubGlobal('wx', {
      switchTab: vi.fn(),
      reLaunch: vi.fn(),
      redirectTo: vi.fn(),
      navigateTo,
      navigateBack: vi.fn(),
    })

    const router = createRouter({
      rejectOnError: false,
      routes: [{ name: 'list', path: '/pages/list/index' }],
      routeParsers: {
        list: {
          query: {
            key: { required: true, get: v => v, set: String },
          },
        },
        late: {
          params: {
            id: { required: true, get: Number, set: (n: number) => String(n) },
          },
        },
      },
    })

    const failure = await router.push('/pages/list/index')
    expect(isNavigationFailure(failure, NavigationFailureType.unknown)).toBe(true)
    expect(navigateTo).not.toHaveBeenCalled()

    // 路由按名称配置的 parser 对后续 addRoute 动态注册的同名路由同样生效
    router.addRoute({ name: 'late', path: '/pages/late/:id' })
    const resolved = router.resolve('/pages/late/42')
    expect(resolved.name).toBe('late')
    expect(resolved.params.id).toBe(42)
  })

  it('works with caseSensitive: false by canonicalizing path and applying routeParsers', async () => {
    const navigateTo = vi.fn((opts: { url: string, success?: () => void }) => opts.success?.())
    vi.stubGlobal('wx', {
      switchTab: vi.fn(),
      reLaunch: vi.fn(),
      redirectTo: vi.fn(),
      navigateTo,
      navigateBack: vi.fn(),
    })

    const router = createRouter({
      caseSensitive: false,
      routes: [{ name: 'item', path: '/pages/Item/:id' }],
      routeParsers: {
        item: {
          params: {
            id: { required: true, get: v => Number(v?.slice(1)), set: (n: number) => `i${n}` },
          },
          query: {
            page: { get: v => Number(v?.slice(1)), set: (n: number) => `p${n}`, default: 1 },
          },
        },
      },
    })

    const fromString = router.resolve('/PAGES/item/i7?page=p3')
    expect(fromString.name).toBe('item')
    expect(fromString.path).toBe('pages/Item/i7')
    expect(fromString.fullPath).toBe('/pages/Item/i7?page=p3')
    expect(fromString.params.id).toBe(7)
    expect(fromString.query.page).toBe(3)

    // 对象目标按大小写不敏感 path（不带 name）也能正确匹配 routeParsers 并回写规范路径
    await router.push({ path: '/pages/ITEM/i8', query: { page: 5 as any } })
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/Item/i8?page=p5',
    }))
    expect(router.currentRoute.params.id).toBe(8)
    expect(router.currentRoute.query.page).toBe(5)
  })

  it('does not double-encode wire query when scrollRestoration resolves a native page with routeParsers', async () => {
    const h = createScrollHost()
    try {
      const router = createRouter({
        routes: [{ name: 'item', path: '/pages/item/:id' }],
        routeParsers: {
          item: {
            params: {
              id: { required: true, get: v => Number(v?.slice(1)), set: (n: number) => `i${n}` },
            },
            query: {
              tag: { get: v => Number(v?.slice(1)), set: (n: number) => `t${n}` },
            },
          },
        },
      })
      const controller = createScrollRestoration({ router, onError: error => h.errors.push(error) })
      try {
        const page = h.makePage({ tag: 't9' }, 'pages/item/i7')
        const event = h.begin(page, 'appLaunch')
        const contexts: ScrollRestorationContext[] = []
        setupScroll(page, () => useScrollRestoration({
          controller,
          capture: () => ({ top: 100 }),
          restore: (_saved, ctx) => {
            contexts.push(ctx)
          },
        }))
        h.arrive(page, event)
        await flushScrollJobs()

        expect(h.errors).toEqual([])
        expect(contexts).toHaveLength(1)
        expect(contexts[0].route.fullPath).toBe('/pages/item/i7?tag=t9')
        expect(contexts[0].route.params).toMatchObject({ id: 7 })
        expect(contexts[0].route.query).toMatchObject({ tag: 9 })
      }
      finally {
        controller.dispose()
      }
    }
    finally {
      h.controller.dispose()
    }
  })

  it('coordinates onBeforeRouteLeave / onBeforeRouteUpdate with warnUnmatched and routeParsers', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const navigateTo = vi.fn((opts: { url: string, success?: () => void }) => opts.success?.())
    const pages: Array<Record<string, any>> = []
    const pageA: Record<string, any> = {
      route: 'pages/item/i1',
      options: { page: 'p1' },
      __wxWebviewId__: 1,
      [WEVU_HOOKS_KEY]: {},
    }
    pages.push(pageA)
    vi.stubGlobal('getCurrentPages', () => pages)
    vi.stubGlobal('wx', {
      switchTab: vi.fn(),
      reLaunch: vi.fn(),
      redirectTo: vi.fn(),
      navigateTo,
      navigateBack: vi.fn(),
    })

    const scope = effectScope()
    try {
      const router = createRouter({
        rejectOnError: false,
        routes: [{ name: 'item', path: '/pages/item/:id' }],
        routeParsers: {
          item: {
            params: {
              id: { required: true, get: v => Number(v?.slice(1)), set: (n: number) => `i${n}` },
            },
            query: {
              page: { get: v => Number(v?.slice(1)), set: (n: number) => `p${n}`, default: 1 },
            },
          },
        },
      })

      let allowLeave = false
      const updateEvents: Array<{ fromId: unknown, toId: unknown, toPage: unknown }> = []
      setCurrentInstance(pageA as any)
      setCurrentSetupContext({ instance: pageA, emit: vi.fn(), attrs: {}, slots: {} })
      scope.run(() => {
        const route = useRoute()
        expect(route.query.page).toBe(1)
        expect(route.params.id).toBe(1)
        onBeforeRouteLeave(() => allowLeave)
        onBeforeRouteUpdate((to, from) => {
          updateEvents.push({ fromId: from.params.id, toId: to.params.id, toPage: to.query.page })
        })
      })
      setCurrentInstance(undefined)
      setCurrentSetupContext(undefined)

      // 离开守卫拦截未匹配导航时，不应触发未匹配告警
      const blocked = await router.push('/pages/unmatched/index')
      expect(isNavigationFailure(blocked, NavigationFailureType.aborted)).toBe(true)
      expect(warn).not.toHaveBeenCalled()

      // 同页参数/query 经 routeParsers 解析后传递给 onBeforeRouteUpdate，且不触发未匹配告警
      await router.push({ name: 'item', params: { id: 1 }, query: { page: 2 } })
      expect(updateEvents).toEqual([{ fromId: 1, toId: 1, toPage: 2 }])
      expect(warn).not.toHaveBeenCalled()

      // 离开守卫放行未匹配导航后，触发一次 [wevu/router] 未匹配告警
      allowLeave = true
      await router.push('/pages/unmatched/index')
      expect(warn).toHaveBeenCalledTimes(1)
      expect(String(warn.mock.calls[0]?.[0])).toContain('[wevu/router]')
    }
    finally {
      scope.stop()
      warn.mockRestore()
    }
  })
})
