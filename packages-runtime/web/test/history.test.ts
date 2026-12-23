import type { PageStackEntry } from '../src/runtime/polyfill/routeRuntime/options'
import {
  configureWebRouting,
  disposeWebRouting,
  getWebHistoryStack,
  getWebRoutingConfig,
  getWebRoutingUrl,
  readWebRouteTarget,
  resolveWebRoutingConfig,
  syncWebRouting,
} from '../src/runtime/polyfill/routeRuntime/history'
import { setRuntimeWarningOptions } from '../src/runtime/warning'

interface FakeWindow {
  location: Location
  history: History
  addEventListener: (type: string, listener: () => void) => void
  removeEventListener: (type: string, listener: () => void) => void
  listeners?: Map<string, Set<() => void>>
}

function createFakeWindow(initialUrl: string) {
  let currentUrl = new URL(initialUrl)
  let state: unknown
  const listeners = new Map<string, Set<() => void>>()
  const location = {
    get href() {
      return currentUrl.href
    },
    get pathname() {
      return currentUrl.pathname
    },
    get search() {
      return currentUrl.search
    },
    get hash() {
      return currentUrl.hash
    },
  } as Location
  const history = {
    scrollRestoration: 'auto',
    get state() {
      return state
    },
    pushState(nextState: unknown, _title: string, nextUrl: string) {
      state = nextState
      currentUrl = new URL(nextUrl, currentUrl)
    },
    replaceState(nextState: unknown, _title: string, nextUrl: string) {
      state = nextState
      currentUrl = new URL(nextUrl, currentUrl)
    },
  } as History
  const fakeWindow: FakeWindow = {
    location,
    history,
    listeners,
    addEventListener(type, listener) {
      const bucket = listeners.get(type) ?? new Set()
      bucket.add(listener)
      listeners.set(type, bucket)
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener)
    },
  }
  return { fakeWindow, listeners }
}

function withWindow(fakeWindow: FakeWindow, callback: () => void) {
  const previous = (globalThis as Record<string, unknown>).window
  Object.assign(globalThis, { window: fakeWindow })
  try {
    callback()
  }
  finally {
    disposeWebRouting()
    if (previous === undefined) {
      delete (globalThis as Record<string, unknown>).window
    }
    else {
      Object.assign(globalThis, { window: previous })
    }
  }
}

function entry(id: string, query: Record<string, string> = {}): PageStackEntry {
  return { id, query, active: true }
}

describe('web runtime browser routing', () => {
  it('normalizes routing mode and deployment base', () => {
    expect(resolveWebRoutingConfig()).toEqual({
      mode: 'memory',
      base: '/',
      customRoutes: {},
      redirects: {},
    })
    expect(resolveWebRoutingConfig({ mode: 'history', base: ' /mini/ ' })).toEqual({
      mode: 'history',
      base: '/mini',
      customRoutes: {},
      redirects: {},
    })
    expect(getWebRoutingConfig()).toEqual({
      mode: 'memory',
      base: '/',
      customRoutes: {},
      redirects: {},
    })
  })

  it('reads a history deep link and replaces the initial entry', () => {
    const { fakeWindow } = createFakeWindow('https://example.test/mini/pages/detail/index?sku=42')
    withWindow(fakeWindow, () => {
      const onPopState = vi.fn()
      configureWebRouting({ mode: 'history', base: '/mini' }, [
        'pages/index/index',
        'pages/detail/index',
      ], onPopState)
      expect(readWebRouteTarget(['pages/index/index', 'pages/detail/index'])).toEqual({
        id: 'pages/detail/index',
        query: { sku: '42' },
      })
      syncWebRouting([entry('pages/detail/index', { sku: '42' })], 'replace')
      expect(fakeWindow.location.pathname).toBe('/mini/pages/detail/index')
      expect(fakeWindow.location.search).toBe('?sku=42')
      expect(getWebHistoryStack(fakeWindow.history.state)).toEqual([
        { id: 'pages/detail/index', query: { sku: '42' }, webviewId: expect.any(Number) },
      ])
      fakeWindow.listeners?.get('popstate')?.forEach(listener => listener())
      expect(onPopState).toHaveBeenCalledWith(
        { id: 'pages/detail/index', query: { sku: '42' } },
        fakeWindow.history.state,
      )
    })
  })

  it('supports hash routing for static hosting and cleans listeners', () => {
    const { fakeWindow, listeners } = createFakeWindow('https://example.test/mini/#/pages/index/index')
    withWindow(fakeWindow, () => {
      configureWebRouting({ mode: 'hash', base: '/mini' }, ['pages/index/index'], vi.fn())
      expect(fakeWindow.history.scrollRestoration).toBe('manual')
      expect(readWebRouteTarget(['pages/index/index'])).toEqual({
        id: 'pages/index/index',
        query: {},
      })
      syncWebRouting([entry('pages/index/index')], 'push')
      expect(fakeWindow.location.hash).toBe('#/pages/index/index')
      expect(listeners.get('popstate')?.size).toBe(1)
      expect(listeners.get('hashchange')?.size).toBe(1)
    })
    expect(listeners.get('popstate')?.size).toBe(0)
    expect(listeners.get('hashchange')?.size).toBe(0)
    expect(fakeWindow.history.scrollRestoration).toBe('auto')
  })

  it('handles memory mode, absent browser globals and malformed URLs', () => {
    disposeWebRouting()
    expect(readWebRouteTarget(['pages/index/index'])).toBeUndefined()
    expect(getWebRoutingUrl()).toBeUndefined()
    expect(configureWebRouting({ mode: 'history' }, ['pages/index/index'], vi.fn())).toEqual({
      mode: 'history',
      base: '/',
      customRoutes: {},
      redirects: {},
    })
    expect(readWebRouteTarget(['pages/index/index'])).toBeUndefined()
    expect(readWebRouteTarget(['pages/index/index'], 'https://example.test/%E0%A4%A')).toBeUndefined()
    expect(readWebRouteTarget(['pages/index/index'], 'http://[')).toBeUndefined()

    const OriginalURL = URL
    vi.stubGlobal('URL', undefined)
    expect(readWebRouteTarget(['pages/index/index'], 'https://example.test/pages/index')).toBeUndefined()
    vi.stubGlobal('URL', OriginalURL)
    disposeWebRouting()
  })

  it('disconnects browser synchronization on disposal and memory reconfiguration', () => {
    const { fakeWindow } = createFakeWindow('https://example.test/')
    withWindow(fakeWindow, () => {
      const pushSpy = vi.spyOn(fakeWindow.history, 'pushState')
      const pages = ['pages/index/index']
      const entries = [entry(pages[0]!)]

      configureWebRouting({ mode: 'history' }, pages, vi.fn())
      syncWebRouting(entries, 'push')
      expect(pushSpy).toHaveBeenCalledTimes(1)

      disposeWebRouting()
      syncWebRouting(entries, 'push')
      expect(pushSpy).toHaveBeenCalledTimes(1)

      configureWebRouting({ mode: 'hash' }, pages, vi.fn())
      syncWebRouting(entries, 'push')
      expect(pushSpy).toHaveBeenCalledTimes(2)
      expect(getWebRoutingUrl()).toBe('/#/pages/index/index')

      configureWebRouting({ mode: 'memory' }, pages, vi.fn())
      syncWebRouting(entries, 'push')
      expect(pushSpy).toHaveBeenCalledTimes(2)
      expect(getWebRoutingUrl()).toBe('/#/pages/index/index')

      configureWebRouting({ mode: 'history' }, pages, vi.fn())
      syncWebRouting(entries, 'push')
      expect(pushSpy).toHaveBeenCalledTimes(3)
      expect(getWebRoutingUrl()).toBe('/pages/index/index')
    })
  })

  it('resolves index shorthand, unknown pages, root bases and mismatched bases', () => {
    const { fakeWindow } = createFakeWindow('https://example.test/pages/index?from=short')
    withWindow(fakeWindow, () => {
      configureWebRouting({ mode: 'history', base: '\\' }, ['pages/index/index'], vi.fn())
      expect(getWebRoutingConfig()).toEqual({
        mode: 'history',
        base: '/',
        customRoutes: {},
        redirects: {},
      })
      expect(readWebRouteTarget(['pages/index/index'])).toEqual({
        id: 'pages/index/index',
        query: { from: 'short' },
      })
      expect(readWebRouteTarget(['pages/index/index'], 'https://example.test/unknown')).toBeUndefined()
      expect(readWebRouteTarget(['pages/index/index'], 'https://example.test/outside/pages/index'))
        .toBeUndefined()
      syncWebRouting([entry('pages/index/index')], 'push')
      expect(getWebRoutingUrl()).toBe('/pages/index/index')
    })
  })

  it('resolves a known page outside the configured deployment base', () => {
    const { fakeWindow } = createFakeWindow('https://example.test/outside/pages/index/index')
    withWindow(fakeWindow, () => {
      configureWebRouting({ mode: 'history', base: '/mini' }, ['outside/pages/index/index'], vi.fn())
      expect(readWebRouteTarget(['outside/pages/index/index'])).toEqual({
        id: 'outside/pages/index/index',
        query: {},
      })
    })
  })

  it('dispatches hash changes with query state and tolerates missing scroll restoration', () => {
    const { fakeWindow, listeners } = createFakeWindow('https://example.test/#/pages/index?source=hash')
    delete (fakeWindow.history as Partial<History>).scrollRestoration
    withWindow(fakeWindow, () => {
      const onPopState = vi.fn()
      configureWebRouting({ mode: 'hash' }, ['pages/index/index'], onPopState)
      expect(readWebRouteTarget(['pages/index/index'])).toEqual({
        id: 'pages/index/index',
        query: { source: 'hash' },
      })
      listeners.get('hashchange')?.forEach(listener => listener())
      expect(onPopState).toHaveBeenCalledWith(
        { id: 'pages/index/index', query: { source: 'hash' } },
        undefined,
      )
      expect(readWebRouteTarget(['pages/index/index'], 'https://example.test/#/unknown'))
        .toBeUndefined()
      syncWebRouting([entry('pages/index/index')], 'replace')
      expect(fakeWindow.location.hash).toBe('#/pages/index/index')
    })
  })

  it('ignores unavailable history APIs, empty stacks and invalid saved state', () => {
    const { fakeWindow } = createFakeWindow('https://example.test/pages/index/index')
    const pushState = fakeWindow.history.pushState
    withWindow(fakeWindow, () => {
      configureWebRouting({ mode: 'history' }, ['pages/index/index'], vi.fn())
      syncWebRouting([], 'push')
      Object.defineProperty(fakeWindow.history, 'pushState', {
        configurable: true,
        value: undefined,
      })
      syncWebRouting([entry('pages/index/index')], 'push')
      Object.defineProperty(fakeWindow.history, 'pushState', {
        configurable: true,
        value: pushState,
      })
      expect(getWebHistoryStack(undefined)).toBeUndefined()
      expect(getWebHistoryStack({ __weappWebRuntime: { stack: null as any } })).toBeUndefined()
    })
  })

  it('maps customRoutes bidirectionally with multi-alias arrays, root paths and slash normalization', () => {
    const pages = ['pages/index/index', 'pages/detail/index', 'pages/about/index']
    const { fakeWindow } = createFakeWindow('https://example.test/mini/d?id=42')
    withWindow(fakeWindow, () => {
      configureWebRouting({
        mode: 'history',
        base: '/mini',
        customRoutes: {
          'pages/index/index': '/',
          '/pages/detail/index/': ['custom-detail/', '/d', '/d', '   ', 123 as any],
          'pages/detail/index': '/d2',
          'pages/about/index': '/about.html',
          '/': '/ignored-empty-key',
          'pages/invalid/index': 42 as any,
          'pages/blank/index': ['  '],
        },
      }, pages, vi.fn())

      const snapshot = getWebRoutingConfig()
      expect(snapshot.customRoutes).toEqual({
        'pages/index/index': '/',
        'pages/detail/index': ['/custom-detail', '/d', '/d2'],
        'pages/about/index': '/about.html',
      })
      ;(snapshot.customRoutes['pages/detail/index'] as string[]).push('/mutated')
      expect(getWebRoutingConfig().customRoutes['pages/detail/index']).toEqual(['/custom-detail', '/d', '/d2'])

      expect(readWebRouteTarget(pages, 'https://example.test/mini')).toEqual({
        id: 'pages/index/index',
        query: {},
      })
      expect(readWebRouteTarget(pages, 'https://example.test/mini/')).toEqual({
        id: 'pages/index/index',
        query: {},
      })
      expect(readWebRouteTarget(pages)).toEqual({
        id: 'pages/detail/index',
        query: { id: '42' },
      })
      expect(readWebRouteTarget(pages, 'https://example.test/mini/d2?from=merged')).toEqual({
        id: 'pages/detail/index',
        query: { from: 'merged' },
      })
      expect(readWebRouteTarget(pages, 'https://example.test/mini/about.html')).toEqual({
        id: 'pages/about/index',
        query: {},
      })
      // 已自定义页面默认收敛原长路径，不再直接匹配。
      expect(readWebRouteTarget(pages, 'https://example.test/mini/pages/detail/index')).toBeUndefined()
      expect(readWebRouteTarget(pages, 'https://example.test/mini/pages/detail')).toBeUndefined()

      // 出站优先使用首项主路径，并保留 root 与 base 前缀。
      syncWebRouting([entry('pages/detail/index', { id: '42' })], 'replace')
      expect(fakeWindow.location.pathname).toBe('/mini/custom-detail')
      expect(fakeWindow.location.search).toBe('?id=42')

      syncWebRouting([entry('pages/index/index')], 'push')
      expect(fakeWindow.location.pathname).toBe('/mini/')
    })

    const { fakeWindow: hashWindow } = createFakeWindow('https://example.test/#/?from=root#frag')
    withWindow(hashWindow, () => {
      configureWebRouting({
        mode: 'hash',
        customRoutes: {
          'pages/index/index': '/',
          'pages/detail/index': '/custom-detail',
        },
      }, pages, vi.fn())
      expect(readWebRouteTarget(pages)).toEqual({
        id: 'pages/index/index',
        query: { from: 'root' },
      })
      syncWebRouting([entry('pages/index/index')], 'replace')
      expect(hashWindow.location.hash).toBe('#/')
      syncWebRouting([entry('pages/detail/index', { id: '7' })], 'push')
      expect(hashWindow.location.hash).toBe('#/custom-detail?id=7')
    })
  })

  it('resolves redirects with query precedence, pageId targets, multi-hop chains and loop guards', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setRuntimeWarningOptions({ level: 'warn', dedupe: false })
    const pages = ['pages/index/index', 'pages/detail/index', 'pages/about/index']
    const { fakeWindow } = createFakeWindow('https://example.test/legacy-promo?utm=seo')
    try {
      withWindow(fakeWindow, () => {
        configureWebRouting({
          mode: 'history',
          customRoutes: {
            'pages/detail/index': '/custom-detail',
          },
          redirects: {
            '/legacy-promo': '/custom-detail?channel=h5&utm=default',
            '/old-id': 'pages/detail/index',
            '/v1/detail': '/legacy-promo?tier=v1&channel=legacy',
            '/about.html': '/pages/about/index',
            '/pages/about/index': '/custom-detail',
            '/loop-a': '/loop-b',
            '/loop-b': '/loop-a',
            '/h0': '/h1',
            '/h1': '/h2',
            '/h2': '/h3',
            '/h3': '/h4',
            '/h4': '/h5',
            '/h5': '/custom-detail',
            '/d0': '/d1',
            '/d1': '/d2',
            '/d2': '/d3',
            '/d3': '/d4',
            '/d4': '/dead-end',
            '   ': '/custom-detail',
            '/blank-target': '   ',
            '/non-string-target': 123 as any,
          },
        }, pages, vi.fn())

        expect(readWebRouteTarget(pages)).toEqual({
          id: 'pages/detail/index',
          query: { channel: 'h5', utm: 'seo' },
        })
        expect(readWebRouteTarget(pages, 'https://example.test/old-id?id=88')).toEqual({
          id: 'pages/detail/index',
          query: { id: '88' },
        })
        expect(readWebRouteTarget(pages, 'https://example.test/v1/detail?utm=ad')).toEqual({
          id: 'pages/detail/index',
          query: { channel: 'legacy', tier: 'v1', utm: 'ad' },
        })
        expect(readWebRouteTarget(pages, 'https://example.test/about.html')).toEqual({
          id: 'pages/about/index',
          query: {},
        })
        // 真实有效页面不被 redirects 覆盖。
        expect(readWebRouteTarget(pages, 'https://example.test/pages/about/index')).toEqual({
          id: 'pages/about/index',
          query: {},
        })
        expect(readWebRouteTarget(pages, 'https://example.test/loop-a')).toBeUndefined()
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('循环重定向'))

        warn.mockClear()
        expect(readWebRouteTarget(pages, 'https://example.test/h0')).toBeUndefined()
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('超过最大跳数'))

        warn.mockClear()
        expect(readWebRouteTarget(pages, 'https://example.test/d0')).toBeUndefined()
        expect(warn).not.toHaveBeenCalled()
      })
    }
    finally {
      warn.mockRestore()
      setRuntimeWarningOptions()
    }
  })

  it('warns on customRoutes conflicts, unknown pages and default page path collisions', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setRuntimeWarningOptions({ level: 'warn', dedupe: false })
    try {
      // 空页面列表初始化时跳过未注册页面校验。
      configureWebRouting({
        mode: 'memory',
        customRoutes: { 'pages/missing/index': '/missing' },
      }, [], vi.fn())
      expect(warn).not.toHaveBeenCalled()

      configureWebRouting({
        mode: 'history',
        customRoutes: {
          'pages/a/index': '/shared',
          'pages/b/index': ['/shared', '/pages/c'],
          'pages/unknown/index': '/pages/d',
        },
        redirects: 'invalid' as any,
      }, ['pages/a/index', 'pages/b/index', 'pages/c/index', 'pages/d/index'], vi.fn())

      const messages = warn.mock.calls.map(call => String(call[0]))
      expect(messages.some(msg => msg.includes('存在路径冲突') && msg.includes('/shared'))).toBe(true)
      expect(messages.some(msg => msg.includes('指向了未注册页面') && msg.includes('pages/unknown/index'))).toBe(true)
      expect(messages.some(msg => msg.includes('与未自定义页面') && msg.includes('pages/c/index'))).toBe(true)
      // 未注册页面不重复触发默认路径碰撞告警。
      expect(messages.filter(msg => msg.includes('与未自定义页面'))).toHaveLength(1)
    }
    finally {
      disposeWebRouting()
      warn.mockRestore()
      setRuntimeWarningOptions()
    }
  })

  it('skips redundant replaceState only when both URL and history stack match', () => {
    const { fakeWindow } = createFakeWindow('https://example.test/custom-detail?id=1')
    withWindow(fakeWindow, () => {
      const replaceSpy = vi.spyOn(fakeWindow.history, 'replaceState')
      configureWebRouting({
        mode: 'history',
        customRoutes: {
          'pages/detail/index': ['/custom-detail', '/d'],
        },
      }, ['pages/detail/index'], vi.fn())

      const current = entry('pages/detail/index', { id: '1' })
      syncWebRouting([current], 'replace')
      expect(replaceSpy).toHaveBeenCalledTimes(1)

      // URL 与页面栈完全一致时跳过冗余 replaceState。
      syncWebRouting([current], 'replace')
      expect(replaceSpy).toHaveBeenCalledTimes(1)

      // 同一对象但 query 变化、或栈项变更时继续 replaceState。
      const diffQueryValue = entry('pages/detail/index', { id: '2' })
      syncWebRouting([diffQueryValue], 'replace')
      expect(replaceSpy).toHaveBeenCalledTimes(2)

      // 相同 URL 但 stack 中 id/webviewId 不同时继续 replaceState。
      fakeWindow.history.replaceState({
        __weappWebRuntime: {
          stack: [{ id: 'pages/detail/index', query: { id: '2' }, webviewId: -999 }],
        },
      }, '', '/custom-detail?id=2')
      replaceSpy.mockClear()
      syncWebRouting([diffQueryValue], 'replace')
      expect(replaceSpy).toHaveBeenCalledTimes(1)

      // 相同 URL 与 webviewId，但 query key 数量或值不同时继续 replaceState。
      fakeWindow.history.replaceState({
        __weappWebRuntime: {
          stack: [{
            id: 'pages/detail/index',
            query: { id: '2', extra: '1' },
            webviewId: (getWebHistoryStack(fakeWindow.history.state)![0]!).webviewId,
          }],
        },
      }, '', '/custom-detail?id=2')
      replaceSpy.mockClear()
      syncWebRouting([diffQueryValue], 'replace')
      expect(replaceSpy).toHaveBeenCalledTimes(1)

      // 相同 URL 与页面，但 stack 长度不同时继续 replaceState。
      syncWebRouting([current, diffQueryValue], 'replace')
      expect(replaceSpy).toHaveBeenCalledTimes(2)
    })
  })
})
