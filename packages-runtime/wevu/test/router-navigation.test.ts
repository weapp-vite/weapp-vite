import { WEVU_HOOKS_KEY } from '@weapp-core/constants'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createNavigationFailure,
  createRouter,
  isNavigationFailure,
  NavigationFailureType,
} from '@/router'
import { getInitialNavigationRunner } from '@/router/initialNavigation'
import { clearActiveRouter } from '@/router/instance'
import { createRouteStateController } from '@/router/routeStateController'
import { notifyRouteStateSync } from '@/router/routeSync'
import { callHookList, setCurrentInstance, setCurrentSetupContext } from '@/runtime/hooks'

describe('router navigation helpers', () => {
  afterEach(() => {
    setCurrentInstance(undefined)
    setCurrentSetupContext(undefined)
    clearActiveRouter()
    delete (globalThis as any).getCurrentPages
    delete (globalThis as any).wx
    delete (globalThis as any).__wxConfig
  })

  it('creates and detects navigation failure', () => {
    const failure = createNavigationFailure(NavigationFailureType.cancelled, undefined, undefined, {
      errMsg: 'navigateTo:fail cancel',
    })

    expect(isNavigationFailure(failure)).toBe(true)
    expect(isNavigationFailure(failure, NavigationFailureType.cancelled)).toBe(true)
    expect(isNavigationFailure(failure, NavigationFailureType.aborted)).toBe(false)
    expect(isNavigationFailure(new Error('x'))).toBe(false)
  })

  it('push resolves target with current route path and calls native navigateTo', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {
          tab: 'all',
        },
      },
    ])

    const router = createRouter()
    const result = await router.push('./detail?scene=1')

    expect(result).toBeUndefined()
    expect(navigateTo).toHaveBeenCalledTimes(1)
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/home/detail?scene=1',
    }))
  })

  it('runs initial page guards before the page runtime is mounted', async () => {
    const pages: any[] = []
    const order: string[] = []
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = createRouter({
      routes: [{ name: 'home', path: '/pages/home/index' }],
    })
    let resolveLogin!: () => void
    router.beforeEach(async () => {
      order.push('beforeEach:start')
      await new Promise<void>((resolve) => {
        resolveLogin = resolve
      })
      order.push('beforeEach:done')
    })

    pages.push({ route: 'pages/home/index', options: {} })
    const runner = getInitialNavigationRunner()
    expect(runner).toBeDefined()
    const pending = runner!(pages[0], pages[0].options)
    await Promise.resolve()
    expect(order).toEqual(['beforeEach:start'])

    resolveLogin()
    await pending
    expect(order).toEqual(['beforeEach:start', 'beforeEach:done'])
    expect(router.currentRoute.path).toBe('pages/home/index')
  })

  it('defaults initial navigation to eager and exposes blocking as an explicit option', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any
    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    const eagerRouter = createRouter()
    expect(eagerRouter.options.initialNavigationMode).toBe('eager')

    const blockingRouter = createRouter({ initialNavigationMode: 'blocking' })
    expect(blockingRouter.options.initialNavigationMode).toBe('blocking')
  })

  it('resolves initial guard redirects before mounting the requested page', async () => {
    const pages = [{ route: 'pages/home/index', options: {} }]
    const order: string[] = []
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = createRouter({
      routes: [
        { name: 'home', path: '/pages/home/index' },
        { name: 'login', path: '/pages/login/index' },
      ],
    })
    router.beforeEach((to) => {
      order.push(`guard:${to?.path}`)
      return to?.path.replace(/^\/+/, '') === 'pages/home/index' ? '/pages/login/index' : undefined
    })

    const runner = getInitialNavigationRunner()!
    await runner(pages[0], pages[0].options)

    expect(order).toEqual(['guard:pages/home/index', 'guard:pages/login/index'])
    expect(router.currentRoute.path).toBe('pages/login/index')
  })

  it.each([
    { target: { name: 'login', query: { next: 'home' } }, tabBar: false, url: '/pages/login/index?next=home' },
    { target: '/pages/login/index?next=home', tabBar: false, url: '/pages/login/index?next=home' },
    { target: { name: 'login' }, tabBar: true, url: '/pages/login/index' },
  ])('executes blocking initial redirects through the host router: $url tabBar=$tabBar', async ({ target, tabBar, url }) => {
    const pages = [{ route: 'pages/home/index', options: {} }]
    const redirectTo = vi.fn((options: any) => options.success?.({}))
    const switchTab = vi.fn((options: any) => options.success?.({}))
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab,
        reLaunch: vi.fn(),
        redirectTo,
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = createRouter({
      initialNavigationMode: 'blocking',
      tabBarEntries: tabBar ? ['/pages/login/index'] : [],
      routes: [
        { name: 'home', path: '/pages/home/index' },
        { name: 'login', path: '/pages/login/index' },
      ],
    })
    router.beforeEach(to => to?.name === 'home' ? target : undefined)

    const runner = getInitialNavigationRunner()!
    const result = await runner(pages[0], pages[0].options)

    expect(result).toEqual(expect.objectContaining({ __wevuNavigationFailure: true }))
    expect(tabBar ? switchTab : redirectTo).toHaveBeenCalledWith(expect.objectContaining({ url }))
    expect(tabBar ? redirectTo : switchTab).not.toHaveBeenCalled()
    expect(router.currentRoute.path).toBe('pages/login/index')
  })

  it('rejects initial navigation failures after an aborting guard completes', async () => {
    const pages = [{ route: 'pages/home/index', options: {} }]
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    createRouter({ routes: [{ name: 'home', path: '/pages/home/index' }] }).beforeEach(() => false)
    const runner = getInitialNavigationRunner()!

    await expect(runner(pages[0], pages[0].options)).resolves.toMatchObject({
      __wevuNavigationFailure: true,
      type: NavigationFailureType.aborted,
    })
  })

  it('runs initial page guards when the router already resolved the same current page', async () => {
    const page = { route: 'pages/home/index', options: {} }
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
    ;(globalThis as any).getCurrentPages = vi.fn(() => [page])

    const router = createRouter({
      routes: [{ name: 'home', path: '/pages/home/index' }],
    })
    const order: string[] = []
    let resolveGuard!: () => void
    router.beforeEach(async () => {
      order.push('beforeEach:start')
      await new Promise<void>((resolve) => {
        resolveGuard = resolve
      })
      order.push('beforeEach:done')
    })

    const runner = getInitialNavigationRunner()
    expect(runner).toBeDefined()
    const pending = runner!(page, page.options)
    await Promise.resolve()
    expect(order).toEqual(['beforeEach:start'])

    resolveGuard()
    await pending
    expect(order).toEqual(['beforeEach:start', 'beforeEach:done'])
  })

  it('keeps hash in route resolution but strips hash for native navigation url', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    const resolved = router.resolve('./detail?scene=1#comment')
    expect(resolved.fullPath).toBe('/pages/home/detail?scene=1#comment')
    expect(resolved.hash).toBe('#comment')

    const result = await router.push('./detail?scene=1#comment')
    expect(result).toBeUndefined()
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/home/detail?scene=1',
    }))
  })

  it('returns aborted failure for hash-only navigation changes', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {
          tab: 'all',
        },
      },
    ])

    const router = createRouter()
    const result = await router.push('/pages/home/index?tab=all#comment')
    expect(isNavigationFailure(result, NavigationFailureType.aborted)).toBe(true)
    expect(result?.message).toContain('Hash-only navigation is not supported')
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('supports custom parseQuery and stringifyQuery through useRouter options', async () => {
    const parseQueryHook = vi.fn(() => ({
      from: 'codec',
    }))
    const stringifyQueryHook = vi.fn((query: any) => {
      if (query.from) {
        return `from=${query.from}`
      }
      return ''
    })
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      parseQuery: parseQueryHook,
      stringifyQuery: stringifyQueryHook,
    })

    const resolved = router.resolve('/pages/detail/index?scene=1')
    expect(parseQueryHook).toHaveBeenCalledWith('scene=1')
    expect(resolved.query).toEqual({
      from: 'codec',
    })
    expect(resolved.fullPath).toBe('/pages/detail/index?from=codec')

    const result = await router.push('/pages/detail/index?scene=1')
    expect(result).toBeUndefined()
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/detail/index?from=codec',
    }))
  })

  it('resolves named routes with params and preserves route metadata', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: {
        'post-detail': '/pages/post/:id/index',
      },
    })

    const resolved = router.resolve({
      name: 'post-detail',
      params: {
        id: 123,
      },
      query: {
        from: 'home',
      },
      hash: 'comment',
    })
    expect(resolved).toEqual({
      path: 'pages/post/123/index',
      fullPath: '/pages/post/123/index?from=home#comment',
      query: {
        from: 'home',
      },
      hash: '#comment',
      href: '/pages/post/123/index?from=home#comment',
      name: 'post-detail',
      matched: [
        {
          name: 'post-detail',
          path: '/pages/post/:id/index',
        },
      ],
      params: {
        id: '123',
      },
    })

    const result = await router.push({
      name: 'post-detail',
      params: {
        id: 123,
      },
      query: {
        from: 'home',
      },
    })
    expect(result).toBeUndefined()
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/post/123/index?from=home',
    }))
  })

  it('infers route name when resolving static named route paths', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: [
        {
          name: 'home',
          path: '/pages/home/index',
        },
      ],
    })

    expect(router.resolve('/pages/home/index').name).toBe('home')
  })

  it('resolves route meta from matched route records', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: [
        {
          name: 'dashboard',
          path: '/pages/dashboard/index',
          meta: {
            requiresAuth: true,
            layout: 'admin',
          },
        },
      ],
    })

    const resolved = router.resolve('/pages/dashboard/index')
    expect(resolved.name).toBe('dashboard')
    expect(resolved.href).toBe('/pages/dashboard/index')
    expect(resolved.matched).toEqual([
      {
        name: 'dashboard',
        path: '/pages/dashboard/index',
        meta: {
          requiresAuth: true,
          layout: 'admin',
        },
      },
    ])
    expect(resolved.meta).toEqual({
      requiresAuth: true,
      layout: 'admin',
    })
  })

  it('infers name and params for dynamic route path resolution', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: {
        'post-detail': '/pages/post/:id/index',
      },
    })

    const resolved = router.resolve('/pages/post/123/index')
    expect(resolved.name).toBe('post-detail')
    expect(resolved.params).toEqual({
      id: '123',
    })
    expect(resolved.matched).toEqual([
      {
        name: 'post-detail',
        path: '/pages/post/:id/index',
      },
    ])
  })

  it('infers route name from alias path and keeps canonical matched record', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: [
        {
          name: 'dashboard',
          path: '/pages/dashboard/index',
          alias: '/pages/admin/index',
        },
      ],
    })

    const resolved = router.resolve('/pages/admin/index')
    expect(resolved.name).toBe('dashboard')
    expect(resolved.path).toBe('pages/admin/index')
    expect(resolved.matched).toEqual([
      {
        name: 'dashboard',
        path: '/pages/dashboard/index',
        aliasPath: '/pages/admin/index',
      },
    ])
    expect(router.getRoutes()).toEqual([
      {
        name: 'dashboard',
        path: '/pages/dashboard/index',
        alias: '/pages/admin/index',
      },
    ])
  })

  it('matches nested child route records through inherited parent alias paths', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: [
        {
          name: 'home',
          path: '/pages/home',
          alias: '/pages/admin',
          children: [
            {
              name: 'home-detail',
              path: 'detail/:id',
            },
          ],
        },
      ],
    })

    const resolved = router.resolve('/pages/admin/detail/42')
    expect(resolved.name).toBe('home-detail')
    expect(resolved.params).toEqual({
      id: '42',
    })
    expect(resolved.matched).toEqual([
      {
        name: 'home',
        path: '/pages/home',
      },
      {
        name: 'home-detail',
        path: '/pages/home/detail/:id',
        aliasPath: '/pages/admin/detail/:id',
      },
    ])
    expect(router.getRoutes()).toEqual([
      {
        name: 'home',
        path: '/pages/home',
        alias: '/pages/admin',
      },
      {
        name: 'home-detail',
        path: '/pages/home/detail/:id',
        alias: '/pages/admin/detail/:id',
      },
    ])
  })

  it('supports nested route records by flattening children paths', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: [
        {
          name: 'home',
          path: '/pages/home',
          meta: {
            layout: 'base',
            requiresAuth: false,
          },
          children: [
            {
              name: 'home-detail',
              path: 'detail/:id',
              meta: {
                requiresAuth: true,
                page: 'detail',
              },
            },
          ],
        },
      ],
    })

    expect(router.hasRoute('home')).toBe(true)
    expect(router.hasRoute('home-detail')).toBe(true)
    expect(router.getRoutes()).toEqual([
      {
        name: 'home',
        path: '/pages/home',
        meta: {
          layout: 'base',
          requiresAuth: false,
        },
      },
      {
        name: 'home-detail',
        path: '/pages/home/detail/:id',
        meta: {
          requiresAuth: true,
          page: 'detail',
        },
      },
    ])

    const resolvedByName = router.resolve({
      name: 'home-detail',
      params: {
        id: 3,
      },
    })
    expect(resolvedByName.fullPath).toBe('/pages/home/detail/3')
    expect(resolvedByName.matched).toEqual([
      {
        name: 'home',
        path: '/pages/home',
        meta: {
          layout: 'base',
          requiresAuth: false,
        },
      },
      {
        name: 'home-detail',
        path: '/pages/home/detail/:id',
        meta: {
          requiresAuth: true,
          page: 'detail',
        },
      },
    ])

    const resolvedByPath = router.resolve('/pages/home/detail/3')
    expect(resolvedByPath.name).toBe('home-detail')
    expect(resolvedByPath.params).toEqual({
      id: '3',
    })
    expect(resolvedByPath.matched).toEqual([
      {
        name: 'home',
        path: '/pages/home',
        meta: {
          layout: 'base',
          requiresAuth: false,
        },
      },
      {
        name: 'home-detail',
        path: '/pages/home/detail/:id',
        meta: {
          requiresAuth: true,
          page: 'detail',
        },
      },
    ])
    expect(resolvedByPath.meta).toEqual({
      layout: 'base',
      requiresAuth: true,
      page: 'detail',
    })

    const jsonMeta = JSON.parse('{"__proto__":{"title":"own-key"},"layout":"leaf"}') as Record<string, unknown>
    router.addRoute('home', { name: 'own-meta', path: 'own-meta', meta: jsonMeta })
    const resolvedMeta = router.resolve({ name: 'own-meta' }).meta!
    expect(resolvedMeta).toEqual({ ...jsonMeta, requiresAuth: false })
    expect(Object.hasOwn(resolvedMeta, '__proto__')).toBe(true)
    expect(Object.getPrototypeOf(resolvedMeta)).toBe(Object.prototype)
  })

  it('returns unknown navigation failure for invalid named route targets', async () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: {
        'home': '/pages/home/index',
        'post-detail': '/pages/post/:id/index',
      },
    })

    await expect(router.push({
      name: 'missing-route',
    })).rejects.toMatchObject({
      type: NavigationFailureType.unknown,
      message: expect.stringContaining('Named route "missing-route"'),
    })

    await expect(router.push({
      name: 'post-detail',
    })).rejects.toMatchObject({
      type: NavigationFailureType.unknown,
      message: expect.stringContaining('Missing required param "id"'),
    })
  })

  it('keeps loose params mode by default for unused named-route params', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: {
        'post-detail': '/pages/post/:id/index',
      },
    })

    const result = await router.push({
      name: 'post-detail',
      params: {
        id: 1,
        extra: 'unused',
      },
    })
    expect(result).toBeUndefined()
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/post/1/index',
    }))
  })

  it('strict params mode rejects unexpected named-route params', async () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      paramsMode: 'strict',
      namedRoutes: {
        'post-detail': '/pages/post/:id/index',
      },
    })

    await expect(router.push({
      name: 'post-detail',
      params: {
        id: 1,
        extra: 'unused',
      },
    })).rejects.toMatchObject({
      type: NavigationFailureType.unknown,
      message: expect.stringContaining('Unexpected params for named route "post-detail": extra'),
    })
  })

  it('provides hasRoute and getRoutes for named route introspection', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: {
        'home': '/pages/home/index',
        'post-detail': '/pages/post/:id/index',
      },
    })

    expect(router.hasRoute('home')).toBe(true)
    expect(router.hasRoute('post-detail')).toBe(true)
    expect(router.hasRoute('unknown')).toBe(false)
    expect(router.getRoutes()).toEqual([
      {
        name: 'home',
        path: '/pages/home/index',
      },
      {
        name: 'post-detail',
        path: '/pages/post/:id/index',
      },
    ])
  })

  it('supports Vue Router style routes option for route introspection', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'home',
          path: '/pages/home/index',
        },
        {
          name: 'post-detail',
          path: '/pages/post/:id/index',
        },
      ],
    })

    expect(router.hasRoute('home')).toBe(true)
    expect(router.hasRoute('post-detail')).toBe(true)
    expect(router.getRoutes()).toEqual([
      {
        name: 'home',
        path: '/pages/home/index',
      },
      {
        name: 'post-detail',
        path: '/pages/post/:id/index',
      },
    ])
    expect(router.options.routes).toEqual([
      {
        name: 'home',
        path: '/pages/home/index',
      },
      {
        name: 'post-detail',
        path: '/pages/post/:id/index',
      },
    ])
    expect(router.options.namedRoutes).toEqual(router.options.routes)
  })

  it('gives namedRoutes higher precedence when routes and namedRoutes overlap', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'home',
          path: '/pages/home/from-routes',
        },
      ],
      namedRoutes: {
        home: '/pages/home/from-named-routes',
      },
    })

    const resolvedByName = router.resolve({
      name: 'home',
    })
    expect(resolvedByName.fullPath).toBe('/pages/home/from-named-routes')
    expect(router.getRoutes()).toEqual([
      {
        name: 'home',
        path: '/pages/home/from-named-routes',
      },
    ])
    warn.mockRestore()
  })

  it('warns when routes and namedRoutes contain duplicate route names', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'home',
          path: '/pages/home/from-routes',
        },
      ],
      namedRoutes: {
        home: '/pages/home/from-named-routes',
      },
    })

    expect(router.resolve({
      name: 'home',
    }).fullPath).toBe('/pages/home/from-named-routes')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]?.[0]).toContain('duplicate route names detected')
    expect(warn.mock.calls[0]?.[0]).toContain('"home" (routes:/pages/home/from-routes -> namedRoutes:/pages/home/from-named-routes)')
    warn.mockRestore()
  })

  it('allows routes records without explicit names and derives names from normalized paths', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          path: '/pages/home/index',
        },
        {
          path: 'packageA/pages/demo/index',
        },
      ],
    })

    expect(router.hasRoute('pages/home/index')).toBe(true)
    expect(router.hasRoute('packageA/pages/demo/index')).toBe(true)
    expect(router.resolve({
      name: 'packageA/pages/demo/index',
    }).fullPath).toBe('/packageA/pages/demo/index')
    expect(router.getRoutes()).toEqual([
      {
        name: 'pages/home/index',
        path: '/pages/home/index',
      },
      {
        name: 'packageA/pages/demo/index',
        path: '/packageA/pages/demo/index',
      },
    ])
  })

  it('warns and skips route records with missing name or path', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: '',
          path: '/pages/invalid/name',
        } as any,
        {
          name: 'invalid-path',
          path: '',
        } as any,
        {
          name: 'valid-route',
          path: '/pages/valid/index',
        },
      ],
      namedRoutes: {
        '': '/pages/empty-name/index',
        'invalid-map-path': '',
        'valid-map-route': '/pages/valid-map/index',
      } as any,
    })

    expect(router.hasRoute('valid-route')).toBe(true)
    expect(router.hasRoute('valid-map-route')).toBe(true)
    expect(router.hasRoute('invalid-path')).toBe(false)
    expect(warn.mock.calls.map(call => String(call[0]))).toEqual(expect.arrayContaining([
      expect.stringContaining('ignored route record "invalid-path" at routes[1]: route path is required'),
      expect.stringContaining('ignored route record at namedRoutes: route name is required'),
      expect.stringContaining('ignored route record "invalid-map-path" at namedRoutes: route path is required'),
    ]))
    warn.mockRestore()
  })

  it('warns and normalizes duplicate alias declarations', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'alias-home',
          path: '/pages/home/index',
          alias: [
            '/pages/home/index',
            '/pages/home/alias',
            '/pages/home/alias',
          ],
        },
      ],
    })

    expect(router.getRoutes()).toEqual([
      {
        name: 'alias-home',
        path: '/pages/home/index',
        alias: '/pages/home/alias',
      },
    ])
    expect(warn.mock.calls.map(call => String(call[0]))).toEqual(expect.arrayContaining([
      expect.stringContaining('ignored alias "/pages/home/index" for route "alias-home" at routes[0]: alias is same as route path'),
      expect.stringContaining('ignored duplicate alias "/pages/home/alias" for route "alias-home" at routes[0]'),
    ]))
    warn.mockRestore()
  })

  it('warns and skips circular children references in route records', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const circularRoute: any = {
      name: 'home',
      path: '/pages/home',
    }
    circularRoute.children = [
      circularRoute,
      {
        name: 'home-child',
        path: 'child',
      },
    ]

    const router = createRouter({
      routes: [circularRoute],
    })

    expect(router.hasRoute('home')).toBe(true)
    expect(router.hasRoute('home-child')).toBe(true)
    expect(router.resolve('/pages/home/child').name).toBe('home-child')
    expect(warn.mock.calls.map(call => String(call[0]))).toEqual(expect.arrayContaining([
      expect.stringContaining('ignored route record at routes[0].children[0]: detected circular children reference'),
    ]))
    warn.mockRestore()
  })

  it('uses the overriding route guard when routes and namedRoutes overlap', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const routesBeforeEnter = vi.fn(() => '/pages/login/index?from=routes')
    const namedRoutesBeforeEnter = vi.fn(() => '/pages/login/index?from=named-routes')
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'home',
          path: '/pages/home/from-routes',
          beforeEnter: routesBeforeEnter,
        },
      ],
      namedRoutes: [
        {
          name: 'home',
          path: '/pages/home/from-named-routes',
          beforeEnter: namedRoutesBeforeEnter,
        },
      ],
    })

    await expect(router.push({
      name: 'home',
    })).resolves.toBeUndefined()
    expect(routesBeforeEnter).not.toHaveBeenCalled()
    expect(namedRoutesBeforeEnter).toHaveBeenCalledTimes(1)
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/login/index?from=named-routes',
    }))
    warn.mockRestore()
  })

  it('uses the overriding route redirect when routes and namedRoutes overlap', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const redirectTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo,
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'legacy',
          path: '/pages/legacy/from-routes',
          redirect: '/pages/login/index?from=routes',
        },
      ],
      namedRoutes: [
        {
          name: 'legacy',
          path: '/pages/legacy/from-named-routes',
          redirect: '/pages/login/index?from=named-routes',
        },
      ],
    })

    await expect(router.push({
      name: 'legacy',
    })).resolves.toBeUndefined()
    expect(redirectTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/login/index?from=named-routes',
    }))
    warn.mockRestore()
  })

  it('supports guard redirect with named route target', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: {
        'home': '/pages/home/index',
        'post-detail': '/pages/post/:id/index',
      },
    })
    router.beforeEach(() => ({
      name: 'post-detail',
      params: {
        id: 9,
      },
      query: {
        from: 'guard',
      },
    }))

    const result = await router.push('/pages/detail/index')
    expect(result).toBeUndefined()
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/post/9/index?from=guard',
    }))
  })

  it('supports route record beforeEnter guards', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const beforeEnter = vi.fn(() => '/pages/login/index?from=before-enter')
    const router = createRouter({
      namedRoutes: [
        {
          name: 'protected',
          path: '/pages/protected/index',
          beforeEnter,
        },
      ],
    })

    const result = await router.push({
      name: 'protected',
    })
    expect(result).toBeUndefined()
    expect(beforeEnter).toHaveBeenCalledTimes(1)
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/login/index?from=before-enter',
    }))
  })

  it('matches dynamic route records for path-based beforeEnter navigation', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const beforeEnter = vi.fn((to) => {
      expect(to?.params).toEqual({
        id: '42',
      })
      return '/pages/login/index?from=dynamic-path'
    })

    const router = createRouter({
      namedRoutes: [
        {
          name: 'post-detail',
          path: '/pages/post/:id/index',
          beforeEnter,
        },
      ],
    })

    const result = await router.push('/pages/post/42/index')
    expect(result).toBeUndefined()
    expect(beforeEnter).toHaveBeenCalledTimes(1)
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/login/index?from=dynamic-path',
    }))
  })

  it('matches alias path for route record beforeEnter navigation', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const beforeEnter = vi.fn((to) => {
      expect(to?.name).toBe('post-detail')
      expect(to?.params).toEqual({
        id: '42',
      })
      return '/pages/login/index?from=alias'
    })

    const router = createRouter({
      namedRoutes: [
        {
          name: 'post-detail',
          path: '/pages/post/:id/index',
          alias: '/pages/article/:id/index',
          beforeEnter,
        },
      ],
    })

    const resolved = router.resolve('/pages/article/42/index')
    expect(resolved.name).toBe('post-detail')
    expect(resolved.params).toEqual({
      id: '42',
    })
    expect(resolved.matched).toEqual([
      {
        name: 'post-detail',
        path: '/pages/post/:id/index',
        aliasPath: '/pages/article/:id/index',
      },
    ])

    const result = await router.push('/pages/article/42/index')
    expect(result).toBeUndefined()
    expect(beforeEnter).toHaveBeenCalledTimes(1)
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/login/index?from=alias',
    }))
  })

  it('matches nested child route records for path-based beforeEnter navigation', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const beforeEnter = vi.fn((to) => {
      expect(to?.name).toBe('home-detail')
      expect(to?.params).toEqual({
        id: '7',
      })
      return '/pages/login/index?from=nested-child'
    })

    const router = createRouter({
      namedRoutes: [
        {
          name: 'home',
          path: '/pages/home',
          children: [
            {
              name: 'home-detail',
              path: 'detail/:id',
              beforeEnter,
            },
          ],
        },
      ],
    })

    const result = await router.push('/pages/home/detail/7')
    expect(result).toBeUndefined()
    expect(beforeEnter).toHaveBeenCalledTimes(1)
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/login/index?from=nested-child',
    }))
  })

  it('runs nested beforeEnter guards from parent to child', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const callOrder: string[] = []
    const parentBeforeEnter = vi.fn(() => {
      callOrder.push('parent')
    })
    const childBeforeEnter = vi.fn(() => {
      callOrder.push('child')
    })

    const router = createRouter({
      namedRoutes: [
        {
          name: 'home',
          path: '/pages/home',
          beforeEnter: parentBeforeEnter,
          children: [
            {
              name: 'home-detail',
              path: 'detail/:id',
              beforeEnter: childBeforeEnter,
            },
          ],
        },
      ],
    })

    const result = await router.push('/pages/home/detail/7')
    expect(result).toBeUndefined()
    expect(parentBeforeEnter).toHaveBeenCalledTimes(1)
    expect(childBeforeEnter).toHaveBeenCalledTimes(1)
    expect(callOrder).toEqual(['parent', 'child'])
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/home/detail/7',
    }))
  })

  it('stops nested beforeEnter chain when parent guard redirects', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const parentBeforeEnter = vi.fn(() => '/pages/login/index?from=parent-guard')
    const childBeforeEnter = vi.fn()

    const router = createRouter({
      namedRoutes: [
        {
          name: 'home',
          path: '/pages/home',
          beforeEnter: parentBeforeEnter,
          children: [
            {
              name: 'home-detail',
              path: 'detail/:id',
              beforeEnter: childBeforeEnter,
            },
          ],
        },
      ],
    })

    const result = await router.push('/pages/home/detail/8')
    expect(result).toBeUndefined()
    expect(parentBeforeEnter).toHaveBeenCalledTimes(1)
    expect(childBeforeEnter).not.toHaveBeenCalled()
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/login/index?from=parent-guard',
    }))
  })

  it('applies parent route redirect before nested child guards', async () => {
    const navigateTo = vi.fn()
    const redirectTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo,
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const childBeforeEnter = vi.fn()

    const router = createRouter({
      namedRoutes: [
        {
          name: 'home',
          path: '/pages/home',
          redirect: '/pages/login/index?from=parent-record',
          children: [
            {
              name: 'home-detail',
              path: 'detail/:id',
              beforeEnter: childBeforeEnter,
            },
          ],
        },
      ],
    })

    const result = await router.push('/pages/home/detail/8')
    expect(result).toBeUndefined()
    expect(childBeforeEnter).not.toHaveBeenCalled()
    expect(redirectTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/login/index?from=parent-record',
    }))
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('supports route record redirect before navigation', async () => {
    const navigateTo = vi.fn()
    const redirectTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo,
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: [
        {
          name: 'legacy-home',
          path: '/pages/legacy/index',
          redirect: '/pages/new/index?from=legacy',
        },
      ],
    })

    const result = await router.push({
      name: 'legacy-home',
    })
    expect(result).toBeUndefined()
    expect(redirectTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/new/index?from=legacy',
    }))
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('exposes redirectedFrom on resolved redirect targets', () => {
    const redirectTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo,
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: [
        {
          name: 'legacy-home',
          path: '/pages/legacy/index',
          redirect: '/pages/new/index?from=legacy',
        },
      ],
    })

    let finalTo: any
    router.afterEach((to) => {
      finalTo = to
    })

    return router.push({ name: 'legacy-home' }).then(() => {
      expect(finalTo?.fullPath).toBe('/pages/new/index?from=legacy')
      expect(finalTo?.redirectedFrom).toMatchObject({
        fullPath: '/pages/legacy/index',
        name: 'legacy-home',
      })
    })
  })

  it('supports adding and removing named routes at runtime', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    expect(router.hasRoute('dynamic-post')).toBe(false)

    const removeDynamicPostRoute = router.addRoute({
      name: 'dynamic-post',
      path: '/pages/post/:id/index',
    })
    expect(router.hasRoute('dynamic-post')).toBe(true)
    expect(router.getRoutes()).toEqual([
      {
        name: 'dynamic-post',
        path: '/pages/post/:id/index',
      },
    ])

    const resolvedByName = router.resolve({
      name: 'dynamic-post',
      params: {
        id: 7,
      },
    })
    expect(resolvedByName.fullPath).toBe('/pages/post/7/index')

    const pushed = await router.push({
      name: 'dynamic-post',
      params: {
        id: 7,
      },
    })
    expect(pushed).toBeUndefined()
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/post/7/index',
    }))

    removeDynamicPostRoute()
    expect(router.hasRoute('dynamic-post')).toBe(false)
    await expect(router.push({
      name: 'dynamic-post',
      params: {
        id: 7,
      },
    })).rejects.toMatchObject({
      type: NavigationFailureType.unknown,
      message: expect.stringContaining('Named route "dynamic-post"'),
    })

    router.addRoute({
      name: 'dynamic-post',
      path: '/pages/post/:id/index',
    })
    expect(router.hasRoute('dynamic-post')).toBe(true)
    router.removeRoute('dynamic-post')
    expect(router.hasRoute('dynamic-post')).toBe(false)
  })

  it('supports adding and removing nested routes at runtime', async () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    const removeNestedRoutes = router.addRoute({
      name: 'home',
      path: '/pages/home',
      children: [
        {
          name: 'home-detail',
          path: 'detail/:id',
        },
      ],
    })

    expect(router.hasRoute('home')).toBe(true)
    expect(router.hasRoute('home-detail')).toBe(true)
    expect(router.resolve('/pages/home/detail/9').name).toBe('home-detail')

    removeNestedRoutes()
    expect(router.hasRoute('home')).toBe(false)
    expect(router.hasRoute('home-detail')).toBe(false)
  })

  it('addRoute throws for missing route name or path', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'home',
          path: '/pages/home',
        },
      ],
    })

    expect(() => router.addRoute({
      name: '',
      path: '/pages/missing-name/index',
    } as any)).toThrowError('Route name is required when adding a named route')
    expect(() => router.addRoute({
      name: 'missing-path',
      path: '',
    } as any)).toThrowError('Route path is required when adding named route "missing-path"')
    expect(() => router.addRoute('home', {
      name: '',
      path: 'settings',
    } as any)).toThrowError('Route name is required when adding a named route')
  })

  it('addRoute throws for circular children references', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    const circularRoute: any = {
      name: 'circular-home',
      path: '/pages/circular/home',
    }
    circularRoute.children = [circularRoute]

    expect(() => router.addRoute(circularRoute)).toThrowError(
      'Circular children reference detected when adding named route "circular-home"',
    )
  })

  it('supports addRoute(parentName, route) with relative child path', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: [
        {
          name: 'home',
          path: '/pages/home',
        },
      ],
    })

    const removeChildRoute = router.addRoute('home', {
      name: 'home-settings',
      path: 'settings',
    })

    expect(router.hasRoute('home-settings')).toBe(true)
    expect(router.resolve('/pages/home/settings').name).toBe('home-settings')
    expect(router.getRoutes()).toEqual([
      {
        name: 'home',
        path: '/pages/home',
      },
      {
        name: 'home-settings',
        path: '/pages/home/settings',
      },
    ])

    removeChildRoute()
    expect(router.hasRoute('home-settings')).toBe(false)
    expect(router.hasRoute('home')).toBe(true)
  })

  it('addRoute replacement removes previous nested children and old path matches', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'home',
          path: '/pages/home',
          children: [
            {
              name: 'home-detail',
              path: 'detail/:id',
            },
          ],
        },
      ],
    })

    expect(router.resolve('/pages/home/detail/9').name).toBe('home-detail')
    router.addRoute({
      name: 'home',
      path: '/pages/dashboard',
    })

    expect(router.hasRoute('home')).toBe(true)
    expect(router.hasRoute('home-detail')).toBe(false)
    expect(router.resolve('/pages/home/detail/9').name).toBeUndefined()
    expect(router.resolve({
      name: 'home',
    }).fullPath).toBe('/pages/dashboard')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('replaced existing route "home" (/pages/home -> /pages/dashboard) and removed 1 nested route(s)'))
    warn.mockRestore()
  })

  it('addRoute replacement updates static path lookup for renamed route path', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'home',
          path: '/pages/home/index',
        },
      ],
    })

    expect(router.resolve('/pages/home/index').name).toBe('home')
    router.addRoute({
      name: 'home',
      path: '/pages/home/new-index',
    })

    expect(router.resolve('/pages/home/index').name).toBeUndefined()
    expect(router.resolve('/pages/home/new-index').name).toBe('home')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('replaced existing route "home" (/pages/home/index -> /pages/home/new-index) and removed 0 nested route(s)'))
    warn.mockRestore()
  })

  it('addRoute replacement updates alias and beforeEnter chains for new records', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const beforeEnterOld = vi.fn(() => '/pages/login/index?from=old')
    const beforeEnterNew = vi.fn(() => '/pages/login/index?from=new')
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'home',
          path: '/pages/home',
          alias: '/pages/member',
          beforeEnter: beforeEnterOld,
          children: [
            {
              name: 'home-detail',
              path: 'detail/:id',
            },
          ],
        },
      ],
    })

    router.addRoute({
      name: 'home',
      path: '/pages/dashboard',
      alias: '/pages/admin',
      beforeEnter: beforeEnterNew,
      children: [
        {
          name: 'home-settings',
          path: 'settings',
        },
      ],
    })

    expect(router.hasRoute('home-detail')).toBe(false)
    expect(router.hasRoute('home-settings')).toBe(true)
    expect(router.resolve('/pages/member/detail/1').name).toBeUndefined()
    expect(router.resolve('/pages/admin/settings').name).toBe('home-settings')
    await expect(router.push('/pages/admin/settings')).resolves.toBeUndefined()
    expect(beforeEnterOld).not.toHaveBeenCalled()
    expect(beforeEnterNew).toHaveBeenCalledTimes(1)
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/login/index?from=new',
    }))
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('replaced existing route "home" (/pages/home -> /pages/dashboard) and removed 1 nested route(s)'))
    warn.mockRestore()
  })

  it('addRoute replacement refreshes redirect and alias resolution', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const redirectTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo,
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'legacy',
          path: '/pages/legacy/index',
          alias: '/pages/legacy/alias',
          redirect: '/pages/login/index?from=old',
        },
      ],
    })

    router.addRoute({
      name: 'legacy',
      path: '/pages/new/index',
      alias: '/pages/new/alias',
      redirect: '/pages/login/index?from=new',
    })

    expect(router.resolve('/pages/legacy/alias').name).toBeUndefined()
    expect(router.resolve('/pages/new/alias').name).toBe('legacy')
    await expect(router.push('/pages/new/alias')).resolves.toBeUndefined()
    expect(redirectTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/login/index?from=new',
    }))
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('replaced existing route "legacy" (/pages/legacy/index -> /pages/new/index) and removed 0 nested route(s)'))
    warn.mockRestore()
  })

  it('inherits parent alias paths for addRoute(parentName, route) children', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: [
        {
          name: 'home',
          path: '/pages/home',
          alias: '/pages/admin',
        },
      ],
    })

    router.addRoute('home', {
      name: 'home-log',
      path: 'log/:day',
    })

    const resolved = router.resolve('/pages/admin/log/2026-03-07')
    expect(resolved.name).toBe('home-log')
    expect(resolved.params).toEqual({
      day: '2026-03-07',
    })
    expect(resolved.matched).toEqual([
      {
        name: 'home',
        path: '/pages/home',
      },
      {
        name: 'home-log',
        path: '/pages/home/log/:day',
        aliasPath: '/pages/admin/log/:day',
      },
    ])
    expect(router.getRoutes()).toEqual([
      {
        name: 'home',
        path: '/pages/home',
        alias: '/pages/admin',
      },
      {
        name: 'home-log',
        path: '/pages/home/log/:day',
        alias: '/pages/admin/log/:day',
      },
    ])
  })

  it('removeRoute removes nested child route records together', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: [
        {
          name: 'home',
          path: '/pages/home',
          children: [
            {
              name: 'home-detail',
              path: 'detail/:id',
            },
          ],
        },
      ],
    })

    expect(router.hasRoute('home')).toBe(true)
    expect(router.hasRoute('home-detail')).toBe(true)

    router.removeRoute('home')

    expect(router.hasRoute('home')).toBe(false)
    expect(router.hasRoute('home-detail')).toBe(false)
    expect(router.getRoutes()).toEqual([])
    expect(router.resolve('/pages/home/detail/1').name).toBeUndefined()
  })

  it('supports clearing all named routes at runtime', async () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      namedRoutes: {
        home: '/pages/home/index',
      },
    })

    router.addRoute({
      name: 'dynamic-post',
      path: '/pages/post/:id/index',
    })

    expect(router.hasRoute('home')).toBe(true)
    expect(router.hasRoute('dynamic-post')).toBe(true)
    expect(router.resolve('/pages/home/index').name).toBe('home')

    router.clearRoutes()

    expect(router.hasRoute('home')).toBe(false)
    expect(router.hasRoute('dynamic-post')).toBe(false)
    expect(router.getRoutes()).toEqual([])
    expect(router.resolve('/pages/home/index').name).toBeUndefined()

    await expect(router.push({ name: 'home' })).rejects.toMatchObject({
      type: NavigationFailureType.unknown,
      message: expect.stringContaining('Named route "home"'),
    })
  })

  it('replace returns duplicated failure when navigating to same location', async () => {
    const redirectTo = vi.fn()
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo,
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {
          tab: 'all',
        },
      },
    ])

    const router = createRouter()
    const result = await router.replace('/pages/home/index?tab=all')

    expect(isNavigationFailure(result)).toBe(true)
    expect(isNavigationFailure(result, NavigationFailureType.duplicated)).toBe(true)
    expect(redirectTo).not.toHaveBeenCalled()
  })

  it('back wraps native failure into NavigationFailure', async () => {
    const navigateBack = vi.fn((options: any) => {
      options.fail?.({ errMsg: 'navigateBack:fail cancel' })
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack,
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {
          tab: 'all',
        },
      },
    ])

    const router = createRouter()
    const result = await router.back(2)

    expect(navigateBack).toHaveBeenCalledWith(expect.objectContaining({ delta: 2 }))
    expect(isNavigationFailure(result, NavigationFailureType.cancelled)).toBe(true)
  })

  it('go with negative delta delegates to back navigation', async () => {
    const navigateBack = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack,
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    const result = await router.go(-3)
    expect(result).toBeUndefined()
    expect(navigateBack).toHaveBeenCalledWith(expect.objectContaining({ delta: 3 }))
  })

  it('go with zero delta is a no-op', async () => {
    const navigateBack = vi.fn()
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack,
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    const result = await router.go(0)
    expect(result).toBeUndefined()
    expect(navigateBack).not.toHaveBeenCalled()
  })

  it('forward returns aborted failure because mini-program router does not support it', async () => {
    const navigateBack = vi.fn()
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack,
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    const result = await router.forward()
    expect(isNavigationFailure(result, NavigationFailureType.aborted)).toBe(true)
    expect(result?.message).toContain('Forward navigation is not supported')
    expect(navigateBack).not.toHaveBeenCalled()
  })

  it('exposes currentRoute on router and keeps named route state reactive with route hooks', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    let pages = [
      {
        route: 'pages/home/index',
        options: {
          tab: 'all',
        },
      },
    ]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = createRouter({
      routes: [
        {
          name: 'home',
          path: '/pages/home/index',
          meta: {
            layout: 'tab',
          },
        },
        {
          name: 'profile',
          path: '/pages/profile/index',
          meta: {
            requiresAuth: true,
          },
        },
      ],
    })
    expect(router.currentRoute.fullPath).toBe('/pages/home/index?tab=all')
    expect(router.currentRoute.path).toBe('pages/home/index')
    expect(router.currentRoute.name).toBe('home')
    expect(router.currentRoute.meta).toEqual({
      layout: 'tab',
    })
    expect(router.currentRoute.matched).toEqual([
      {
        name: 'home',
        path: '/pages/home/index',
        meta: {
          layout: 'tab',
        },
      },
    ])

    pages = [
      {
        route: 'pages/profile/index',
        options: {
          from: 'mine',
        },
      } as any,
    ]

    callHookList(instance, 'onShow')
    expect(router.currentRoute.fullPath).toBe('/pages/profile/index?from=mine')
    expect(router.currentRoute.path).toBe('pages/profile/index')
    expect(router.currentRoute.name).toBe('profile')
    expect(router.currentRoute.meta).toEqual({
      requiresAuth: true,
    })
    expect(router.currentRoute.matched).toEqual([
      {
        name: 'profile',
        path: '/pages/profile/index',
        meta: {
          requiresAuth: true,
        },
      },
    ])
  })

  it('infers currentRoute params from dynamic route records', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/post/550/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'post-detail',
          path: '/pages/post/:id/index',
        },
      ],
    })

    expect(router.currentRoute.name).toBe('post-detail')
    expect(router.currentRoute.params).toEqual({
      id: '550',
    })
    expect(router.currentRoute.matched).toEqual([
      {
        name: 'post-detail',
        path: '/pages/post/:id/index',
      },
    ])
  })

  it('isReady resolves immediately for mini-program router', async () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    await expect(router.isReady()).resolves.toBeUndefined()
  })

  it('install is a no-op compatibility method', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    expect(() => router.install({})).not.toThrow()
  })

  it('exposes normalized options snapshot', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      tabBarEntries: ['pages/home/index'],
      namedRoutes: {
        home: '/pages/home/index',
      },
      paramsMode: 'strict',
      maxRedirects: 3,
      rejectOnError: false,
    })

    expect(router.options).toMatchObject({
      tabBarEntries: ['/pages/home/index'],
      routes: [
        {
          name: 'home',
          path: '/pages/home/index',
        },
      ],
      namedRoutes: [
        {
          name: 'home',
          path: '/pages/home/index',
        },
      ],
      paramsMode: 'strict',
      maxRedirects: 3,
      rejectOnError: false,
    })

    router.addRoute({
      name: 'dynamic-post',
      path: '/pages/post/:id/index',
    })
    expect(router.options.namedRoutes).toEqual([
      {
        name: 'home',
        path: '/pages/home/index',
      },
    ])
    expect(router.options.routes).toEqual([
      {
        name: 'home',
        path: '/pages/home/index',
      },
    ])
    expect(Object.isFrozen(router.options)).toBe(true)
    expect(Object.isFrozen(router.options.routes)).toBe(true)
    expect(Object.isFrozen(router.options.namedRoutes)).toBe(true)
    expect(() => {
      ;(router.options as any).maxRedirects = 99
    }).toThrow(TypeError)
    expect(() => {
      ;(router.options.routes as any).push({
        name: 'hacked',
        path: '/pages/hacked/index',
      })
    }).toThrow(TypeError)
  })

  it('push auto-switches to tabBar entries', async () => {
    const switchTab = vi.fn((options: any) => {
      options.success?.({})
    })
    const navigateTo = vi.fn()
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab,
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/profile/index',
        options: {},
      },
    ])

    const router = createRouter({
      tabBarEntries: ['pages/home/index'],
    })

    const result = await router.push('/pages/home/index')
    expect(result).toBeUndefined()
    expect(switchTab).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/home/index',
    }))
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('push auto-switches to tabBar pages from host app config when tabBarEntries is omitted', async () => {
    const switchTab = vi.fn((options: any) => {
      options.success?.({})
    })
    const navigateTo = vi.fn()
    const redirectTo = vi.fn()
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab,
        reLaunch: vi.fn(),
        redirectTo,
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
    ;(globalThis as any).__wxConfig = {
      tabBar: {
        list: [
          { pagePath: 'pages/index/index', text: '首页' },
          { pagePath: '/pages/mine/index', text: '我的' },
        ],
      },
    }
    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/login/index',
        options: {},
      },
    ])

    const router = createRouter()
    const result = await router.replace('/pages/index/index')

    expect(result).toBeUndefined()
    expect(switchTab).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/index/index',
    }))
    expect(redirectTo).not.toHaveBeenCalled()
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('replace auto-switches when host tabBar paths use the .html suffix', async () => {
    const switchTab = vi.fn((options: any) => options.success?.({}))
    const redirectTo = vi.fn()
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: { switchTab, reLaunch: vi.fn(), redirectTo, navigateTo: vi.fn(), navigateBack: vi.fn() },
    } as any
    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
    ;(globalThis as any).__wxConfig = { tabBar: { list: [{ pagePath: 'pages/index/index.html' }] } }
    ;(globalThis as any).getCurrentPages = vi.fn(() => [{ route: 'pages/login/index', options: {} }])

    const router = createRouter()
    await router.replace('/pages/index/index')

    expect(switchTab).toHaveBeenCalledWith(expect.objectContaining({ url: '/pages/index/index' }))
    expect(redirectTo).not.toHaveBeenCalled()
  })

  it('returns aborted failure when tabBar navigation contains query', async () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/profile/index',
        options: {},
      },
    ])

    const router = createRouter({
      tabBarEntries: ['pages/home/index'],
    })
    const result = await router.push('/pages/home/index?from=profile')

    expect(isNavigationFailure(result, NavigationFailureType.aborted)).toBe(true)
  })

  it('beforeEach can abort and unregister guards', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const guard = vi.fn(() => false)
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    const removeGuard = router.beforeEach(guard)

    const blocked = await router.push('/pages/detail/index')
    expect(isNavigationFailure(blocked, NavigationFailureType.aborted)).toBe(true)
    expect(navigateTo).not.toHaveBeenCalled()
    expect(guard).toHaveBeenCalledTimes(1)

    removeGuard()

    const allowed = await router.push('/pages/detail/index')
    expect(allowed).toBeUndefined()
    expect(navigateTo).toHaveBeenCalledTimes(1)
  })

  it('beforeEach supports redirect result', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    router.beforeEach(() => '/pages/login/index?from=home')

    const result = await router.push('/pages/detail/index')
    expect(result).toBeUndefined()
    expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/login/index?from=home',
    }))
  })

  it('beforeResolve redirect can dispatch to switchTab for tabBar routes', async () => {
    const switchTab = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab,
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/profile/index',
        options: {},
      },
    ])

    const router = createRouter({
      tabBarEntries: ['pages/home/index'],
    })
    router.beforeResolve(() => '/pages/home/index')

    const result = await router.push('/pages/detail/index')
    expect(result).toBeUndefined()
    expect(switchTab).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/home/index',
    }))
  })

  it('guard redirect supports replace semantics', async () => {
    const navigateTo = vi.fn()
    const redirectTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo,
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    router.beforeEach(() => ({
      to: '/pages/login/index?from=home',
      replace: true,
    }))

    const result = await router.push('/pages/detail/index')
    expect(result).toBeUndefined()
    expect(redirectTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/login/index?from=home',
    }))
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('returns aborted failure when guard redirects exceed maxRedirects', async () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      maxRedirects: 1,
    })
    router.beforeEach((to) => {
      return to?.path === 'pages/a/index' ? '/pages/b/index' : '/pages/a/index'
    })

    const result = await router.push('/pages/detail/index')
    expect(isNavigationFailure(result, NavigationFailureType.aborted)).toBe(true)
  })

  it('afterEach receives success and failure contexts', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const calls: any[] = []
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    router.afterEach((to, from, failure, context) => {
      calls.push({ to, from, failure, context })
    })

    const duplicated = await router.push('/pages/home/index')
    expect(isNavigationFailure(duplicated, NavigationFailureType.duplicated)).toBe(true)

    const success = await router.push('/pages/detail/index')
    expect(success).toBeUndefined()

    expect(calls).toHaveLength(2)
    expect(calls[0]).toMatchObject({
      from: { path: 'pages/home/index' },
      to: { path: 'pages/home/index' },
      failure: { type: NavigationFailureType.duplicated },
      context: { mode: 'push' },
    })
    expect(calls[1]).toMatchObject({
      from: { path: 'pages/home/index' },
      to: { path: 'pages/detail/index' },
      failure: undefined,
      context: { mode: 'push' },
    })
  })

  it('uses the last successful router navigation as from in following hooks', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const guardCalls: any[] = []
    const afterCalls: any[] = []
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    router.beforeEach((to, from) => {
      guardCalls.push({ to, from })
    })
    router.afterEach((to, from) => {
      afterCalls.push({ to, from })
    })

    await router.push('/pages/detail/index')
    await router.push('/pages/profile/index')

    expect(router.currentRoute.path).toBe('pages/profile/index')
    expect(guardCalls).toMatchObject([
      {
        from: { path: 'pages/home/index' },
        to: { path: 'pages/detail/index' },
      },
      {
        from: { path: 'pages/detail/index' },
        to: { path: 'pages/profile/index' },
      },
    ])
    expect(afterCalls).toMatchObject([
      {
        from: { path: 'pages/home/index' },
        to: { path: 'pages/detail/index' },
      },
      {
        from: { path: 'pages/detail/index' },
        to: { path: 'pages/profile/index' },
      },
    ])
  })

  it('restores currentRoute after back so the same target can be pushed again', async () => {
    const pages = [
      {
        route: 'pages/page1/index',
        options: {},
      },
    ]
    const navigateTo = vi.fn((options: any) => {
      pages.push({
        route: 'pages/page2/index',
        options: {},
      })
      options.success?.({})
    })
    const navigateBack = vi.fn((options: any) => {
      pages.pop()
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack,
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
    ;(globalThis as any).wx = instance.router
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = createRouter({
      routes: [
        {
          name: 'page1',
          path: '/pages/page1/index',
        },
        {
          name: 'page2',
          path: '/pages/page2/index',
        },
      ],
    })

    await expect(router.push({ name: 'page2' })).resolves.toBeUndefined()
    expect(router.currentRoute.path).toBe('pages/page2/index')

    await expect(router.back()).resolves.toBeUndefined()
    expect(router.currentRoute.path).toBe('pages/page1/index')

    await expect(router.push({ name: 'page2' })).resolves.toBeUndefined()
    expect(navigateTo).toHaveBeenCalledTimes(2)
  })

  it('provides the resolved stack target to router.back guards and hooks', async () => {
    const pages = [
      {
        route: 'pages/page1/index',
        options: {
          source: 'back-target',
        },
      },
      {
        route: 'pages/page2/index',
        options: {},
      },
    ]
    const navigateBack = vi.fn((options: any) => {
      pages.pop()
      options.success?.({})
    })
    const guardCalls: any[] = []
    const afterCalls: any[] = []
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack,
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
    ;(globalThis as any).wx = instance.router
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = createRouter({
      routes: [
        {
          name: 'page1',
          path: '/pages/page1/index',
        },
        {
          name: 'page2',
          path: '/pages/page2/index',
        },
      ],
    })
    notifyRouteStateSync({ page: pages[1] })
    router.beforeEach((to, from) => {
      guardCalls.push({ to, from })
    })
    router.afterEach((to, from) => {
      afterCalls.push({ to, from })
    })

    await expect(router.back()).resolves.toBeUndefined()

    expect(guardCalls).toMatchObject([
      {
        from: { path: 'pages/page2/index' },
        to: {
          fullPath: '/pages/page1/index?source=back-target',
          name: 'page1',
          path: 'pages/page1/index',
        },
      },
    ])
    expect(afterCalls).toMatchObject(guardCalls)
    expect(router.currentRoute.fullPath).toBe('/pages/page1/index?source=back-target')
  })

  it('restores currentRoute from the activated page when the host performs back navigation', async () => {
    const page1 = {
      route: 'pages/page1/index',
      options: {
        source: 'host-back',
      },
    }
    const pages: Array<{ options: Record<string, string>, route: string }> = [page1]
    const navigateTo = vi.fn((options: any) => {
      pages.push({
        route: 'pages/page2/index',
        options: {},
      })
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = createRouter({
      routes: [
        {
          name: 'page1',
          path: '/pages/page1/index',
        },
        {
          name: 'page2',
          path: '/pages/page2/index',
        },
      ],
    })
    const guardCalls: any[] = []
    const afterCalls: any[] = []
    router.beforeEach((to, from) => {
      guardCalls.push({ to, from })
    })
    router.afterEach((to, from) => {
      afterCalls.push({ to, from })
    })

    await router.push({ name: 'page2' })
    expect(router.currentRoute.path).toBe('pages/page2/index')
    guardCalls.length = 0
    afterCalls.length = 0

    notifyRouteStateSync({ page: page1, source: 'page' })
    await vi.waitFor(() => {
      expect(afterCalls).toHaveLength(1)
    })
    expect(router.currentRoute.fullPath).toBe('/pages/page1/index?source=host-back')
    expect(router.currentRoute.name).toBe('page1')
    expect(guardCalls).toMatchObject([
      {
        from: { path: 'pages/page2/index' },
        to: {
          fullPath: '/pages/page1/index?source=host-back',
          name: 'page1',
          path: 'pages/page1/index',
        },
      },
    ])
    expect(afterCalls).toMatchObject(guardCalls)

    await expect(router.push({ name: 'page2' })).resolves.toBeUndefined()
    expect(navigateTo).toHaveBeenCalledTimes(2)
  })

  it('ignores a delayed native sync for a managed navigation already settled by the router', async () => {
    const page1 = {
      route: 'pages/page1/index',
      options: {},
    }
    const page2 = {
      route: 'pages/page2/index',
      options: {},
    }
    const pages = [page1]
    const navigateTo = vi.fn((options: any) => {
      pages.push(page2)
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = createRouter({
      routes: [
        { name: 'page1', path: '/pages/page1/index' },
        { name: 'page2', path: '/pages/page2/index' },
      ],
    })
    const guardCalls: any[] = []
    const afterCalls: any[] = []
    router.beforeEach((to, from) => {
      guardCalls.push({ to, from })
    })
    router.afterEach((to, from) => {
      afterCalls.push({ to, from })
    })

    await expect(router.push({ name: 'page2' })).resolves.toBeUndefined()
    setCurrentInstance(page2 as any)
    setCurrentSetupContext({ instance: page2, emit: vi.fn(), attrs: {}, slots: {} })
    createRouteStateController({
      beforeRouteStateSync: () => {},
    })
    notifyRouteStateSync({ page: page2, source: 'page' })
    await Promise.resolve()

    expect(guardCalls).toHaveLength(1)
    expect(afterCalls).toHaveLength(1)
  })

  it('syncs currentRoute after native switchTab succeeds', async () => {
    const switchTab = vi.fn((options: any) => {
      options.success?.({})
    })
    const success = vi.fn()
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab,
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'home',
          path: '/pages/home/index',
        },
        {
          name: 'profile',
          path: '/pages/profile/index',
        },
      ],
    })

    router.nativeRouter.switchTab({
      url: '/pages/profile/index',
      success,
    })

    expect(success).toHaveBeenCalledTimes(1)
    expect(switchTab).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/profile/index',
    }))
    expect(router.currentRoute.path).toBe('pages/profile/index')
    expect(router.currentRoute.name).toBe('profile')
  })

  it('syncs currentRoute after wx.switchTab succeeds', async () => {
    const switchTab = vi.fn((options: any) => {
      options.success?.({})
    })
    ;(globalThis as any).wx = {
      switchTab,
      reLaunch: vi.fn(),
      redirectTo: vi.fn(),
      navigateTo: vi.fn(),
      navigateBack: vi.fn(),
    }
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      routes: [
        {
          name: 'home',
          path: '/pages/home/index',
        },
        {
          name: 'profile',
          path: '/pages/profile/index',
        },
      ],
    })

    ;(globalThis as any).wx.switchTab({
      url: '/pages/profile/index',
    })

    expect(switchTab).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/profile/index',
    }))
    expect(router.currentRoute.path).toBe('pages/profile/index')
    expect(router.currentRoute.name).toBe('profile')
  })

  it('onError receives thrown guard errors and supports unregister', async () => {
    const navigateTo = vi.fn((options: any) => {
      options.success?.({})
    })
    const errors: any[] = []
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter()
    const removeOnError = router.onError((error, context) => {
      errors.push({ error, context })
    })

    const guardError = new Error('guard boom')
    router.beforeEach(() => {
      throw guardError
    })

    await expect(router.push('/pages/detail/index')).rejects.toMatchObject({
      type: NavigationFailureType.aborted,
      cause: guardError,
    })
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({
      error: guardError,
      context: {
        mode: 'push',
        from: { path: 'pages/home/index' },
        to: { path: 'pages/detail/index' },
        failure: { type: NavigationFailureType.aborted },
      },
    })

    removeOnError()
    await expect(router.push('/pages/detail/index')).rejects.toMatchObject({
      type: NavigationFailureType.aborted,
      cause: guardError,
    })
    expect(errors).toHaveLength(1)
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('can resolve unexpected failures when rejectOnError is disabled', async () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const router = createRouter({
      rejectOnError: false,
    })
    router.beforeEach(() => {
      throw new Error('guard boom')
    })

    const result = await router.push('/pages/detail/index')
    expect(isNavigationFailure(result, NavigationFailureType.aborted)).toBe(true)
  })

  it('onError ignores expected navigation failures', async () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    ;(globalThis as any).getCurrentPages = vi.fn(() => [
      {
        route: 'pages/home/index',
        options: {},
      },
    ])

    const onError = vi.fn()
    const router = createRouter()
    router.onError(onError)

    const result = await router.push('/pages/home/index')
    expect(isNavigationFailure(result, NavigationFailureType.duplicated)).toBe(true)
    expect(onError).not.toHaveBeenCalled()
  })

  it('resolve uses latest route state after route hooks update', () => {
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo: vi.fn(),
        navigateBack: vi.fn(),
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })

    let pages = [
      {
        route: 'pages/home/index',
        options: {
          tab: 'all',
        },
      },
    ]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = createRouter()
    expect(router.resolve('./detail').fullPath).toBe('/pages/home/detail')

    pages = [
      {
        route: 'pages/profile/index',
        options: {
          from: 'mine',
        },
      } as any,
    ]

    callHookList(instance, 'onShow')
    expect(router.resolve('./detail').fullPath).toBe('/pages/profile/detail')
  })

  describe('caseSensitive route matching option (#2972)', () => {
    function setupNativeRouter(currentRoute = 'pages/home/index') {
      const navigateTo = vi.fn((options: any) => options.success?.({}))
      const redirectTo = vi.fn((options: any) => options.success?.({}))
      const switchTab = vi.fn((options: any) => options.success?.({}))
      const instance = {
        __wevu: {},
        [WEVU_HOOKS_KEY]: {},
        router: {
          switchTab,
          reLaunch: vi.fn(),
          redirectTo,
          navigateTo,
          navigateBack: vi.fn(),
        },
      } as any
      setCurrentInstance(instance)
      setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
      ;(globalThis as any).getCurrentPages = vi.fn(() => [
        {
          route: currentRoute,
          options: {},
        },
      ])
      return { navigateTo, redirectTo, switchTab }
    }

    it('defaults to caseSensitive: true without emitting deprecation/config warnings', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      setupNativeRouter()

      const router = createRouter({
        routes: [
          {
            name: 'user',
            path: '/pages/User/index',
            alias: '/pages/Member/index',
          },
          {
            name: 'post',
            path: '/pages/Post/:id/Detail',
          },
        ],
      })

      expect(router.options.caseSensitive).toBe(true)
      expect(warn).not.toHaveBeenCalled()

      expect(router.resolve('/pages/user/index').matched).toEqual([])
      expect(router.resolve('/pages/user/index').name).toBeUndefined()
      expect(router.resolve('/pages/member/index').matched).toEqual([])
      expect(router.resolve('/pages/post/42/detail').matched).toEqual([])

      expect(router.resolve('/pages/User/index').name).toBe('user')
      expect(router.resolve('/pages/Member/index').name).toBe('user')
      expect(router.resolve('/pages/Post/42/Detail').name).toBe('post')
      warn.mockRestore()
    })

    it('matches static paths, aliases, dynamic static segments, and writes back canonical path when caseSensitive is false', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const { navigateTo, redirectTo, switchTab } = setupNativeRouter()

      const router = createRouter({
        caseSensitive: false,
        tabBarEntries: ['/pages/TabHome/index'],
        routes: [
          {
            name: 'tab-home',
            path: '/pages/TabHome/index',
          },
          {
            name: 'user',
            path: '/pages/User/index',
            alias: '/pages/Member/index',
          },
          {
            name: 'post',
            path: '/pages/Post/:id/Detail',
            alias: '/pages/Article/:id/Detail',
          },
          {
            name: 'files',
            path: '/pages/Files/:segments+/Edit',
          },
        ],
      })

      expect(router.options.caseSensitive).toBe(false)
      expect(warn).not.toHaveBeenCalled()

      // 静态主路径命中并回写规范拼写，不误标 aliasPath
      const resolvedStatic = router.resolve('/pages/user/index?tab=1#top')
      expect(resolvedStatic.name).toBe('user')
      expect(resolvedStatic.path).toBe('pages/User/index')
      expect(resolvedStatic.fullPath).toBe('/pages/User/index?tab=1#top')
      expect(resolvedStatic.href).toBe('/pages/User/index?tab=1#top')
      expect(resolvedStatic.matched).toEqual([
        {
          name: 'user',
          path: '/pages/User/index',
        },
      ])

      // 静态 alias 命中并回写规范 alias 拼写
      const resolvedAlias = router.resolve('/pages/member/index?from=alias')
      expect(resolvedAlias.name).toBe('user')
      expect(resolvedAlias.path).toBe('pages/Member/index')
      expect(resolvedAlias.fullPath).toBe('/pages/Member/index?from=alias')
      expect(resolvedAlias.matched).toEqual([
        {
          name: 'user',
          path: '/pages/User/index',
          aliasPath: '/pages/Member/index',
        },
      ])

      // 动态路由静态段大小写不敏感匹配，参数值保持原始大小写，静态段回写规范拼写
      const resolvedDynamic = router.resolve('/pages/post/AbC-42/detail?from=feed')
      expect(resolvedDynamic.name).toBe('post')
      expect(resolvedDynamic.params).toEqual({ id: 'AbC-42' })
      expect(resolvedDynamic.path).toBe('pages/Post/AbC-42/Detail')
      expect(resolvedDynamic.fullPath).toBe('/pages/Post/AbC-42/Detail?from=feed')
      expect(resolvedDynamic.matched).toEqual([
        {
          name: 'post',
          path: '/pages/Post/:id/Detail',
        },
      ])

      // 动态 alias 命中
      const resolvedDynamicAlias = router.resolve('/pages/article/XyZ/detail')
      expect(resolvedDynamicAlias.name).toBe('post')
      expect(resolvedDynamicAlias.params).toEqual({ id: 'XyZ' })
      expect(resolvedDynamicAlias.path).toBe('pages/Article/XyZ/Detail')
      expect(resolvedDynamicAlias.matched).toEqual([
        {
          name: 'post',
          path: '/pages/Post/:id/Detail',
          aliasPath: '/pages/Article/:id/Detail',
        },
      ])

      // 可重复参数回溯与规范路径回写保持同步
      const resolvedRepeatable = router.resolve('/pages/files/a/Edit/b/edit')
      expect(resolvedRepeatable.name).toBe('files')
      expect(resolvedRepeatable.params).toEqual({ segments: ['a', 'Edit', 'b'] })
      expect(resolvedRepeatable.path).toBe('pages/Files/a/Edit/b/Edit')

      // 原生 push / replace / switchTab 均收到规范拼写路径
      await router.push('/pages/user/index?tab=2')
      expect(navigateTo).toHaveBeenCalledWith(expect.objectContaining({
        url: '/pages/User/index?tab=2',
      }))

      await router.replace('/pages/post/MixedId/detail?from=replace')
      expect(redirectTo).toHaveBeenCalledWith(expect.objectContaining({
        url: '/pages/Post/MixedId/Detail?from=replace',
      }))

      await router.push('/pages/tabhome/index')
      expect(switchTab).toHaveBeenCalledWith(expect.objectContaining({
        url: '/pages/TabHome/index',
      }))

      expect(warn).not.toHaveBeenCalled()
      warn.mockRestore()
    })

    it('detects case-folded duplicate aliases and conflicting route paths when caseSensitive is false', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      setupNativeRouter()

      // caseSensitive: true 时仅大小写不同的路径不冲突
      createRouter({
        caseSensitive: true,
        routes: [
          { name: 'user-upper', path: '/pages/User/index' },
          { name: 'user-lower', path: '/pages/user/index' },
        ],
      })
      expect(warn).not.toHaveBeenCalled()

      // caseSensitive: false 时仅大小写不同的 alias 与跨路由路径冲突均被归一化检测并告警
      const router = createRouter({
        caseSensitive: false,
        routes: [
          {
            name: 'user-upper',
            path: '/pages/User/index',
            alias: ['/pages/user/index', '/pages/Member/index', '/pages/member/index'],
          },
          {
            name: 'user-lower',
            path: '/pages/user/index',
          },
          {
            name: 'member-conflict',
            path: '/pages/other/index',
            alias: '/pages/MEMBER/index',
          },
        ],
      })

      const warnings = warn.mock.calls.map(call => String(call[0]))
      expect(warnings).toEqual(expect.arrayContaining([
        expect.stringContaining('ignored alias "/pages/user/index" for route "user-upper"'),
        expect.stringContaining('ignored duplicate alias "/pages/member/index" for route "user-upper"'),
        expect.stringContaining('conflicting route paths detected'),
      ]))
      expect(warnings.some(msg => msg.includes('"user-lower" (/pages/user/index) conflicts with "user-upper" (/pages/User/index)'))).toBe(true)
      expect(warnings.some(msg => msg.includes('"member-conflict" (/pages/MEMBER/index) conflicts with "user-upper" (/pages/Member/index)'))).toBe(true)

      // 先注册的路由优先，且命中后回写先注册路由的规范拼写
      const resolved = router.resolve('/pages/USER/INDEX')
      expect(resolved.name).toBe('user-upper')
      expect(resolved.path).toBe('pages/User/index')
      warn.mockRestore()
    })
  })

  describe('unmatched location navigation warning (#2974)', () => {
    function setupNativeRouter(currentRoute = 'pages/home/index') {
      const navigateTo = vi.fn((options: any) => options.success?.({}))
      const redirectTo = vi.fn((options: any) => options.success?.({}))
      const instance = {
        __wevu: {},
        [WEVU_HOOKS_KEY]: {},
        router: {
          switchTab: vi.fn((options: any) => options.success?.({})),
          reLaunch: vi.fn((options: any) => options.success?.({})),
          redirectTo,
          navigateTo,
          navigateBack: vi.fn((options: any) => options.success?.({})),
        },
      } as any
      setCurrentInstance(instance)
      setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
      ;(globalThis as any).getCurrentPages = vi.fn(() => [
        {
          route: currentRoute,
          options: {},
        },
      ])
      return { navigateTo, redirectTo }
    }

    it('stays silent by default on open (empty) route table during push/replace/resolve', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      setupNativeRouter()

      const router = createRouter()
      router.resolve('/pages/unregistered/index')
      await router.push('/pages/unregistered/index')
      await router.replace('/pages/another/index')

      expect(warn).not.toHaveBeenCalled()
      warn.mockRestore()
    })

    it('warns once on unmatched push/replace when routes are registered, while resolve and matched routes stay silent', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      setupNativeRouter()

      const router = createRouter({
        routes: [
          {
            name: 'home',
            path: '/pages/home/index',
            alias: '/pages/home-alias/index',
          },
          {
            name: 'post',
            path: '/pages/post/:id/index',
          },
        ],
      })

      // 纯 resolve() 静默
      expect(router.resolve('/pages/missing/index').matched).toEqual([])
      expect(warn).not.toHaveBeenCalled()

      // 命中静态、alias、动态路由均静默
      await router.push('/pages/home-alias/index')
      await router.push('/pages/post/42/index')
      expect(warn).not.toHaveBeenCalled()

      // 未匹配 push 告警一次
      await router.push('/pages/missing/index')
      expect(warn).toHaveBeenCalledTimes(1)
      expect(String(warn.mock.calls[0]?.[0])).toContain('[wevu/router]')
      expect(String(warn.mock.calls[0]?.[0])).toContain('/pages/missing/index')

      // 未匹配 replace 告警一次
      await router.replace('/pages/missing-replace/index?from=test')
      expect(warn).toHaveBeenCalledTimes(2)
      expect(String(warn.mock.calls[1]?.[0])).toContain('/pages/missing-replace/index?from=test')

      warn.mockRestore()
    })

    it('does not warn when a redirect chain eventually matches, and warns once when redirect ends unmatched', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      setupNativeRouter()

      const router = createRouter({
        routes: [
          {
            name: 'home',
            path: '/pages/home/index',
          },
          {
            name: 'target',
            path: '/pages/target/index',
          },
          {
            name: 'old-to-matched',
            path: '/pages/old-matched/index',
            redirect: '/pages/target/index',
          },
          {
            name: 'old-to-unmatched',
            path: '/pages/old-unmatched/index',
            redirect: '/pages/still-missing/index',
          },
        ],
      })

      router.beforeEach((to) => {
        if (to?.path === 'pages/legacy-unmatched/index') {
          return '/pages/target/index'
        }
        return undefined
      })

      // 未匹配入口经 beforeEach 重定向到已匹配路由：不误报
      await router.push('/pages/legacy-unmatched/index')
      // 记录级 redirect 最终命中：不误报
      await router.push('/pages/old-matched/index')
      expect(warn).not.toHaveBeenCalled()

      // 记录级 redirect 最终落到未匹配路由：告警一次且指向最终位置
      await router.push('/pages/old-unmatched/index')
      expect(warn).toHaveBeenCalledTimes(1)
      expect(String(warn.mock.calls[0]?.[0])).toContain('/pages/still-missing/index')

      warn.mockRestore()
    })

    it('respects warnUnmatched true/false overrides and dynamic route table changes', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      setupNativeRouter()

      // 空路由表显式开启 warnUnmatched: true -> 导航告警、resolve 静默
      const optInRouter = createRouter({ warnUnmatched: true })
      expect(optInRouter.options.warnUnmatched).toBe(true)
      optInRouter.resolve('/pages/empty-missing/index')
      expect(warn).not.toHaveBeenCalled()
      await optInRouter.push('/pages/empty-missing/index')
      expect(warn).toHaveBeenCalledTimes(1)

      // 已注册路由表显式关闭 warnUnmatched: false -> 导航静默
      const optOutRouter = createRouter({
        warnUnmatched: false,
        routes: [{ name: 'home', path: '/pages/home/index' }],
      })
      expect(optOutRouter.options.warnUnmatched).toBe(false)
      await optOutRouter.push('/pages/suppressed/index')
      expect(warn).toHaveBeenCalledTimes(1)

      // 动态 addRoute / clearRoutes 联动门控
      const dynamicRouter = createRouter()
      await dynamicRouter.push('/pages/before-add/index')
      expect(warn).toHaveBeenCalledTimes(1)

      dynamicRouter.addRoute({ name: 'home', path: '/pages/home/index' })
      await dynamicRouter.push('/pages/after-add-missing/index')
      expect(warn).toHaveBeenCalledTimes(2)

      dynamicRouter.clearRoutes()
      await dynamicRouter.push('/pages/after-clear/index')
      expect(warn).toHaveBeenCalledTimes(2)

      warn.mockRestore()
    })

    it('stays silent in production NODE_ENV even when routes are registered and warnUnmatched is true', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      vi.stubEnv('NODE_ENV', 'production')
      try {
        setupNativeRouter()
        const router = createRouter({
          warnUnmatched: true,
          routes: [{ name: 'home', path: '/pages/home/index' }],
        })

        await router.push('/pages/prod-missing/index')
        await router.replace('/pages/prod-missing-2/index')

        expect(warn).not.toHaveBeenCalled()
      }
      finally {
        vi.unstubAllEnvs()
        warn.mockRestore()
      }
    })
  })

  it('keeps duplicated failure.from pointing to an immutable snapshot of current displayed route after back navigation', async () => {
    const pages: Array<{ route: string, options: Record<string, string> }> = [
      { route: 'pages/home/index', options: { tab: 'feed' } },
    ]
    const navigateTo = vi.fn((options: any) => {
      const [rawPath, rawSearch = ''] = String(options.url).replace(/^\/+/, '').split('?')
      const query: Record<string, string> = {}
      for (const pair of rawSearch.split('&').filter(Boolean)) {
        const [key, value = ''] = pair.split('=')
        query[key] = value
      }
      pages.push({ route: rawPath, options: query })
      options.success?.({})
    })
    const navigateBack = vi.fn((options: any) => {
      pages.pop()
      options.success?.({})
    })
    const instance = {
      __wevu: {},
      [WEVU_HOOKS_KEY]: {},
      router: {
        switchTab: vi.fn(),
        reLaunch: vi.fn(),
        redirectTo: vi.fn(),
        navigateTo,
        navigateBack,
      },
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const afterCalls: Array<{ mode?: string, from: string, to?: string, failureType?: number }> = []
    const router = createRouter({ rejectOnError: false })
    router.afterEach((to, from, failure, context) => {
      afterCalls.push({
        mode: context?.mode,
        from: from.fullPath,
        to: to?.fullPath,
        failureType: failure?.type,
      })
    })

    expect(await router.push('/pages/detail/index?id=42')).toBeUndefined()
    expect(await router.back()).toBeUndefined()
    expect(router.currentRoute.fullPath).toBe('/pages/home/index?tab=feed')

    // 回退后立即触发重复 push / replace，failure.from 指向当前已显示页且 mode 不是 back
    const duplicatedPush = await router.push('/pages/home/index?tab=feed')
    expect(isNavigationFailure(duplicatedPush, NavigationFailureType.duplicated)).toBe(true)
    if (isNavigationFailure(duplicatedPush)) {
      expect(duplicatedPush.from?.fullPath).toBe('/pages/home/index?tab=feed')
      expect(duplicatedPush.from?.query).toEqual({ tab: 'feed' })
    }

    const duplicatedReplace = await router.replace('/pages/home/index?tab=feed')
    expect(isNavigationFailure(duplicatedReplace, NavigationFailureType.duplicated)).toBe(true)
    if (isNavigationFailure(duplicatedReplace)) {
      expect(duplicatedReplace.from?.fullPath).toBe('/pages/home/index?tab=feed')
    }

    // hash-only 仍按既有契约 aborted 且 failure.from 指向当前已显示页
    const hashOnly = await router.push('/pages/home/index?tab=feed#anchor')
    expect(isNavigationFailure(hashOnly, NavigationFailureType.aborted)).toBe(true)
    if (isNavigationFailure(hashOnly)) {
      expect(hashOnly.from?.fullPath).toBe('/pages/home/index?tab=feed')
    }

    // 后续再次导航不得污染之前捕获的 failure.from 快照
    expect(await router.push('/pages/profile/index')).toBeUndefined()
    if (isNavigationFailure(duplicatedPush)) {
      expect(duplicatedPush.from?.fullPath).toBe('/pages/home/index?tab=feed')
      expect(duplicatedPush.from?.query).toEqual({ tab: 'feed' })
    }

    expect(afterCalls).toEqual([
      { mode: 'push', from: '/pages/home/index?tab=feed', to: '/pages/detail/index?id=42', failureType: undefined },
      { mode: 'back', from: '/pages/detail/index?id=42', to: '/pages/home/index?tab=feed', failureType: undefined },
      { mode: 'push', from: '/pages/home/index?tab=feed', to: '/pages/home/index?tab=feed', failureType: NavigationFailureType.duplicated },
      { mode: 'replace', from: '/pages/home/index?tab=feed', to: '/pages/home/index?tab=feed', failureType: NavigationFailureType.duplicated },
      { mode: 'push', from: '/pages/home/index?tab=feed', to: '/pages/home/index?tab=feed#anchor', failureType: NavigationFailureType.aborted },
      { mode: 'push', from: '/pages/home/index?tab=feed', to: '/pages/profile/index', failureType: undefined },
    ])
  })
})
