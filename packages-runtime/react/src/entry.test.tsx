import type { ComponentType } from 'react'
import type { MiniProgramEventLike, SerializedHostNode } from './types'
import { WEAPP_REACT_EVENT_METHOD_NAME } from '@weapp-core/constants'
import { useEffect, useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { Button, Text, View } from './components'
import { registerReactApp, registerReactPage } from './entry'
import {
  useHide,
  useLaunch,
  useLoad,
  usePageScroll,
  usePullDownRefresh,
  useReachBottom,
  useReady,
  useRouter,
  useShareAppMessage,
  useShareTimeline,
  useShow,
  useUnload,
} from './lifecycle'
import { createReactMiniProgramRoot } from './renderer'

type NativeOptions = Record<string, (this: object, payload?: unknown) => unknown>

function register(global: 'App' | 'Page', run: () => void) {
  const native = vi.fn()
  vi.stubGlobal(global, native)
  run()
  expect(native).toHaveBeenCalledOnce()
  return native.mock.calls[0]![0] as NativeOptions
}

function registerPage(component: ComponentType, options: Partial<Parameters<typeof registerReactPage>[1]> = {}) {
  return register('Page', () => registerReactPage(component, { renderMode: 'tree', ...options }))
}

/** 模拟宿主创建页面实例；同一份 Page 选项可以同时对应多个实例。 */
function openPage(options: NativeOptions, route = 'pages/detail/index') {
  const updates: Array<Record<string, any>> = []
  const page = {
    ...options,
    route,
    setData(payload: Record<string, unknown>) {
      updates.push(payload)
    },
  }
  return {
    updates,
    call: (name: string, payload?: unknown) => options[name]!.call(page, payload),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('runs page and child component hooks in the native lifecycle order', () => {
  const calls: string[] = []
  function useRecorder(owner: string) {
    useLoad(query => calls.push(`${owner}:load:${query.id}`))
    useShow(() => calls.push(`${owner}:show`))
    useReady(() => calls.push(`${owner}:ready`))
    useHide(() => calls.push(`${owner}:hide`))
    usePullDownRefresh(() => calls.push(`${owner}:refresh`))
    useReachBottom(() => calls.push(`${owner}:bottom`))
    useUnload(() => calls.push(`${owner}:unload`))
    useEffect(() => () => {
      calls.push(`${owner}:cleanup`)
    }, [])
  }
  function Child() {
    useRecorder('child')
    return <Text>child</Text>
  }
  function Detail() {
    useRecorder('page')
    return <View><Child /></View>
  }
  const page = openPage(registerPage(Detail))

  page.call('onLoad', { id: '7' })
  expect(calls.splice(0)).toEqual(['child:load:7', 'page:load:7'])
  for (const [native, hook] of [
    ['onShow', 'show'],
    ['onReady', 'ready'],
    ['onPullDownRefresh', 'refresh'],
    ['onReachBottom', 'bottom'],
    ['onHide', 'hide'],
  ] as const) {
    page.call(native)
    expect(calls.splice(0), native).toEqual([`child:${hook}`, `page:${hook}`])
  }
  page.call('onUnload')
  expect(calls.slice(0, 2)).toEqual(['child:unload', 'page:unload'])
  expect(calls.slice(2).sort()).toEqual(['child:cleanup', 'page:cleanup'])
})

it('keeps hooks and router of stacked instances of the same page separate', () => {
  const calls: string[] = []
  function Detail() {
    const { path, params } = useRouter()
    useShow(() => calls.push(`show:${params.id}`))
    useUnload(() => calls.push(`unload:${params.id}`))
    return <Text>{`${path}?id=${params.id}`}</Text>
  }
  const options = registerPage(Detail)
  const first = openPage(options)
  const second = openPage(options)
  first.call('onLoad', { id: '1' })
  second.call('onLoad', { id: '2' })
  const text = (updates: Array<Record<string, any>>) => updates[0]!.root.cn[0].cn[0].v
  expect(text(first.updates)).toBe('/pages/detail/index?id=1')
  expect(text(second.updates)).toBe('/pages/detail/index?id=2')

  second.call('onShow')
  second.call('onUnload')
  first.call('onShow')
  second.call('onShow')
  expect(calls).toEqual(['show:2', 'unload:2', 'show:1'])
})

it('calls the latest handler and stops calling unmounted components', () => {
  const calls: string[] = []
  function Child() {
    useShow(() => calls.push('child'))
    return <Text>child</Text>
  }
  function Counter() {
    const [count, setCount] = useState(0)
    useShow(() => calls.push(`count:${count}`))
    return (
      <View>
        <Button onTap={() => setCount(value => value + 1)}>next</Button>
        {count === 0 ? <Child /> : null}
      </View>
    )
  }
  const page = openPage(registerPage(Counter))
  page.call('onLoad', {})
  page.call('onShow')
  const button = (page.updates[0]!.root.cn[0].cn as SerializedHostNode[]).find(node => node.nn === 'button')!
  page.call(WEAPP_REACT_EVENT_METHOD_NAME, {
    currentTarget: { dataset: { sid: button.sid } },
    type: 'tap',
  } satisfies MiniProgramEventLike)
  page.call('onShow')
  expect(calls).toEqual(['child', 'count:0', 'count:1'])
})

it('runs late-mounted components after existing ones and never replays past events', () => {
  const calls: string[] = []
  function Child() {
    useLoad(() => calls.push('child:load'))
    useShow(() => calls.push('child:show'))
    return <Text>child</Text>
  }
  function Toggle() {
    const [mounted, setMounted] = useState(false)
    useHide(() => setMounted(value => !value))
    useShow(() => calls.push('page:show'))
    return <View>{mounted ? <Child /> : null}</View>
  }
  const page = openPage(registerPage(Toggle))
  page.call('onLoad', {})
  page.call('onShow')
  expect(calls.splice(0)).toEqual(['page:show'])
  page.call('onHide')
  expect(calls).toEqual([])
  page.call('onShow')
  expect(calls.splice(0)).toEqual(['page:show', 'child:show'])
  page.call('onHide')
  page.call('onShow')
  expect(calls.splice(0)).toEqual(['page:show'])
  page.call('onHide')
  page.call('onShow')
  expect(calls).toEqual(['page:show', 'child:show'])
})

it('lets each lifecycle event read the state set by the previous one', () => {
  const seen: string[] = []
  function Detail() {
    const [phase, setPhase] = useState('initial')
    const next = (name: string) => {
      seen.push(`${name}:${phase}`)
      setPhase(name)
    }
    useLoad(() => next('load'))
    useShow(() => next('show'))
    useReady(() => next('ready'))
    useHide(() => next('hide'))
    useUnload(() => next('unload'))
    return <Text>{phase}</Text>
  }
  const page = openPage(registerPage(Detail))
  for (const name of ['onLoad', 'onShow', 'onReady', 'onHide', 'onUnload']) {
    page.call(name, {})
  }
  expect(seen).toEqual(['load:initial', 'show:load', 'ready:show', 'hide:ready', 'unload:hide'])
})

it('runs every unload handler and still unmounts the page when one throws', () => {
  const cleanup = vi.fn()
  const release = vi.fn()
  function Child() {
    useUnload(() => {
      throw new Error('unload failed')
    })
    return null
  }
  function Broken() {
    useUnload(release)
    useEffect(() => cleanup, [])
    return <View><Child /></View>
  }
  const page = openPage(registerPage(Broken))
  page.call('onLoad', {})
  expect(() => page.call('onUnload')).toThrow('unload failed')
  expect(release).toHaveBeenCalledOnce()
  expect(cleanup).toHaveBeenCalledOnce()
})

it('reports every failed handler of one event through a single error', async () => {
  const cleanup = vi.fn()
  const childError = new Error('child failed')
  const pageError = new Error('page failed')
  function Child() {
    useUnload(() => {
      throw childError
    })
    return null
  }
  function Broken() {
    useUnload(() => {
      throw pageError
    })
    useEffect(() => cleanup, [])
    return <View><Child /></View>
  }
  const page = openPage(registerPage(Broken))
  page.call('onLoad', {})
  let caught: unknown
  try {
    page.call('onUnload')
  }
  catch (error) {
    caught = error
  }
  // 未处理的拒绝会使 Vitest 判定本文件失败，此处等待其上报时机。
  await new Promise(resolve => setTimeout(resolve))
  expect(caught).toMatchObject({ errors: [childError, pageError], message: expect.stringMatching(/child failed.*page failed/) })
  expect(cleanup).toHaveBeenCalledOnce()
})

it('initializes page data for the template the compiler emitted', () => {
  const Empty = () => null
  expect(registerPage(Empty, { renderMode: 'static-bindings' })).toMatchObject({ data: { slots: {} } })
  expect(registerPage(Empty)).toMatchObject({ data: { root: { cn: [] } } })
})

it('defines share and scroll handlers only for the events the page enables', () => {
  const Empty = () => null
  const onDemand = (options: NativeOptions) => Object.keys(options).filter(key => /^on(?:Share|PageScroll)/.test(key))
  expect(onDemand(registerPage(Empty))).toEqual([])
  expect(onDemand(registerPage(Empty, { events: ['onShareTimeline'] }))).toEqual(['onShareTimeline'])
})

it('passes native scroll and share options and returns the last defined share content', () => {
  const calls: unknown[] = []
  function Child() {
    usePageScroll(({ scrollTop }) => calls.push(['child:scroll', scrollTop]))
    useShareAppMessage(({ from }) => ({ title: `child:${from}` }))
    useShareTimeline(() => ({ title: 'child' }))
    return <Text>child</Text>
  }
  function Detail() {
    const [scrollTop, setScrollTop] = useState(0)
    usePageScroll(options => setScrollTop(options.scrollTop))
    useShareAppMessage(({ from }) => from === 'menu' ? { title: `page:${scrollTop}` } : undefined)
    useShareTimeline(() => {
      calls.push('page:timeline')
    })
    return <View><Child /></View>
  }
  const page = openPage(registerPage(Detail, { events: ['onPageScroll', 'onShareAppMessage', 'onShareTimeline'] }))
  page.call('onLoad', {})
  page.call('onPageScroll', { scrollTop: 120 })
  expect(page.call('onShareAppMessage', { from: 'menu' })).toEqual({ title: 'page:120' })
  expect(page.call('onShareAppMessage', { from: 'button' })).toEqual({ title: 'child:button' })
  expect(page.call('onShareTimeline')).toEqual({ title: 'child' })
  expect(calls).toEqual([['child:scroll', 120], 'page:timeline'])
})

it('warns once in development when a hook needs an event the page did not enable', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  function Child() {
    useShareAppMessage(() => ({}))
    usePageScroll(() => {})
    return null
  }
  const Detail = () => (
    <View>
      <Child />
      <Child />
    </View>
  )
  const open = () => openPage(registerPage(Detail, { events: ['onPageScroll'] })).call('onLoad', {})
  try {
    open()
    expect(warn.mock.calls).toEqual([[expect.stringMatching(/\/pages\/detail\/index.*onShareAppMessage.*useShareAppMessage/)]])
    warn.mockClear()
    vi.stubEnv('NODE_ENV', 'production')
    open()
    expect(warn).not.toHaveBeenCalled()
  }
  finally {
    vi.unstubAllEnvs()
    warn.mockRestore()
  }
})

it('runs app hooks once per native event and never renders a view', () => {
  const calls: unknown[] = []
  // App 没有页面文档，原生 DOM 后端的能力检查不能阻断应用启动。
  vi.stubGlobal('__WEAPP_VITE_REACT_RENDERER__', { mode: 'native-dom', platform: 'tt' })
  function Root({ children }: { children?: React.ReactNode }) {
    const [launched, setLaunched] = useState(false)
    useLaunch((options) => {
      calls.push(['launch', options])
      setLaunched(true)
    })
    useShow(options => calls.push(['show', options, launched]))
    useHide(() => calls.push('hide'))
    return children
  }
  const app = register('App', () => registerReactApp(Root))
  const instance = {}
  const options = { path: 'pages/index/index', query: {}, scene: 1001 }
  app.onLaunch!.call(instance, options)
  app.onShow!.call(instance, options)
  app.onHide!.call(instance)
  expect(calls).toEqual([['launch', options], ['show', options, true], 'hide'])
})

it('rejects hooks that never fire for the current entry', () => {
  // renderer 会异步重抛渲染错误，因此在组件内捕获。
  function capture(useHook: () => void) {
    const errors: string[] = []
    function Probe() {
      try {
        useHook()
      }
      catch (error) {
        errors.push((error as Error).message)
      }
      return null
    }
    return { errors, Probe }
  }
  const load = capture(() => useLoad(() => {}))
  register('App', () => registerReactApp(load.Probe)).onLaunch!.call({}, {})
  expect(load.errors[0]).toContain('useLoad 只能在页面 TSX 入口')

  const router = capture(() => useRouter())
  register('App', () => registerReactApp(router.Probe)).onLaunch!.call({}, {})
  expect(router.errors[0]).toContain('useRouter 只能在页面 TSX 入口')

  const share = capture(() => useShareAppMessage(() => ({})))
  register('App', () => registerReactApp(share.Probe)).onLaunch!.call({}, {})
  expect(share.errors[0]).toContain('useShareAppMessage 只能在页面 TSX 入口')

  const launch = capture(() => useLaunch(() => {}))
  openPage(registerPage(launch.Probe)).call('onLoad', {})
  expect(launch.errors[0]).toContain('useLaunch 只能在 app.tsx ')

  const show = capture(() => useShow(() => {}))
  createReactMiniProgramRoot({ setData() {} }).render(<show.Probe />)
  expect(show.errors[0]).toContain('useShow 只能在 app.tsx 或页面 TSX 入口')
})
