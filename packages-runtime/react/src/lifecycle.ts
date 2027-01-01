import { createContext, useContext, useEffectEvent, useLayoutEffect } from 'react'

export type ReactEntryOwner = 'app' | 'page'

export type PageParams = Record<string, string | undefined>

export interface PageRouter {
  /** 以 `/` 开头的页面路径，不含查询参数。 */
  path: string
  /** 原生 `onLoad` 收到的页面参数。 */
  params: PageParams
}

interface LifecyclePayloads {
  hide: void
  launch: WechatMiniprogram.App.LaunchShowOption
  load: PageParams
  pageScroll: WechatMiniprogram.Page.IPageScrollOption
  pullDownRefresh: void
  reachBottom: void
  ready: void
  shareAppMessage: WechatMiniprogram.Page.IShareAppMessageOption
  shareTimeline: void
  show: WechatMiniprogram.App.LaunchShowOption | undefined
  unload: void
}

interface LifecycleResults {
  shareAppMessage: ReturnType<WechatMiniprogram.Page.ILifetime['onShareAppMessage']>
  shareTimeline: ReturnType<WechatMiniprogram.Page.ILifetime['onShareTimeline']>
}

export type LifecycleName = keyof LifecyclePayloads
export type LifecyclePayload<Name extends LifecycleName> = LifecyclePayloads[Name]
export type LifecycleResult<Name extends LifecycleName> = Name extends keyof LifecycleResults ? LifecycleResults[Name] : void
type LifecycleHandler<Name extends LifecycleName> = (payload: LifecyclePayload<Name>) => LifecycleResult<Name>

/** 定义后会改变宿主行为的页面事件（显示分享菜单、持续派发滚动），只在页面用到时启用。 */
const ON_DEMAND_EVENTS = {
  pageScroll: 'onPageScroll',
  shareAppMessage: 'onShareAppMessage',
  shareTimeline: 'onShareTimeline',
} as const

export type OnDemandPageEvent = typeof ON_DEMAND_EVENTS[keyof typeof ON_DEMAND_EVENTS]

export interface ReactEntry {
  /** 返回最后一个非 `undefined` 的回调结果。 */
  emit: <Name extends LifecycleName>(name: Name, payload: LifecyclePayload<Name>) => LifecycleResult<Name> | undefined
  on: <Name extends LifecycleName>(name: Name, handler: LifecycleHandler<Name>, hook: string) => () => void
  owner: ReactEntryOwner
  router?: PageRouter
}

export const ReactEntryContext = createContext<ReactEntry | null>(null)

/** 每个 App 或页面 root 持有独立的注册表，同一页面的多个实例不会互相触发。 */
export function createReactEntry(
  owner: ReactEntryOwner,
  page?: { events: readonly OnDemandPageEvent[], router: PageRouter },
): ReactEntry {
  const handlers = new Map<LifecycleName, Set<LifecycleHandler<any>>>()
  function warnDisabledEvent(name: LifecycleName, hook: string) {
    const event = name in ON_DEMAND_EVENTS && ON_DEMAND_EVENTS[name as keyof typeof ON_DEMAND_EVENTS]
    if (event && page && !page.events.includes(event)) {
      // eslint-disable-next-line no-console -- 没有对应的原生事件时不会抛错，只能在控制台提示。
      console.warn(`[react] 页面 ${page.router.path} 没有启用 ${event}，${hook} 的回调不会执行。请在页面组件中直接调用 ${hook}`)
    }
  }
  return {
    emit(name, payload) {
      const errors: unknown[] = []
      let result: LifecycleResult<typeof name> | undefined
      for (const handler of [...handlers.get(name) ?? []]) {
        try {
          const returned = handler(payload)
          if (returned !== undefined) {
            result = returned
          }
        }
        catch (error) {
          errors.push(error)
        }
      }
      if (errors.length === 1) {
        throw errors[0]
      }
      if (errors.length > 1) {
        // 部分基础库没有 AggregateError，因此用普通错误的 `errors` 保留每个原始错误。
        const messages = errors.map(error => error instanceof Error ? error.message : String(error))
        throw Object.assign(new Error(`[react] ${errors.length} 个 ${name} 回调抛出错误：${messages.join('；')}`), { errors })
      }
      return result
    },
    on(name, handler, hook) {
      // eslint-disable-next-line mini-program/no-unsupported-runtime-api, node/prefer-global/process -- 构建期常量，与 React 一样由项目构建替换。
      if (process.env.NODE_ENV !== 'production' && !handlers.has(name)) {
        warnDisabledEvent(name, hook)
      }
      const registered = handlers.get(name) ?? new Set()
      handlers.set(name, registered.add(handler))
      return () => {
        registered.delete(handler)
      }
    },
    owner,
    router: page?.router,
  }
}

function useReactEntry(hook: string, owner?: ReactEntryOwner) {
  const entry = useContext(ReactEntryContext)
  if (!entry || (owner && entry.owner !== owner)) {
    const location = owner === 'app' ? ' app.tsx ' : owner === 'page' ? '页面 TSX 入口' : ' app.tsx 或页面 TSX 入口'
    throw new Error(`[react] ${hook} 只能在${location}默认导出的组件及其子组件中使用`)
  }
  return entry
}

function useLifecycle<Name extends LifecycleName>(
  hook: string,
  name: Name,
  handler: LifecycleHandler<Name>,
  owner?: ReactEntryOwner,
) {
  const entry = useReactEntry(hook, owner)
  const onEvent = useEffectEvent(handler)
  // 原生事件可能紧跟首次渲染触发，必须在提交阶段同步完成注册。
  useLayoutEffect(() => entry.on(name, payload => onEvent(payload), hook), [entry, hook, name])
}

/** 应用启动时执行一次，只能在 `app.tsx` 中使用。 */
export function useLaunch(handler: (options: WechatMiniprogram.App.LaunchShowOption) => void) {
  useLifecycle('useLaunch', 'launch', handler, 'app')
}

/** 页面加载时执行；加载后才挂载的组件不会补发。 */
export function useLoad(handler: (params: PageParams) => void) {
  useLifecycle('useLoad', 'load', handler, 'page')
}

export function useReady(handler: () => void) {
  useLifecycle('useReady', 'ready', handler, 'page')
}

/** 在页面中响应页面显示；在 `app.tsx` 中响应应用切到前台，并收到启动参数。 */
export function useShow(handler: (options?: WechatMiniprogram.App.LaunchShowOption) => void) {
  useLifecycle('useShow', 'show', handler)
}

/** 在页面中响应页面隐藏；在 `app.tsx` 中响应应用切到后台。 */
export function useHide(handler: () => void) {
  useLifecycle('useHide', 'hide', handler)
}

export function useUnload(handler: () => void) {
  useLifecycle('useUnload', 'unload', handler, 'page')
}

/** 需要在页面 JSON 中开启 `enablePullDownRefresh`。 */
export function usePullDownRefresh(handler: () => void) {
  useLifecycle('usePullDownRefresh', 'pullDownRefresh', handler, 'page')
}

export function useReachBottom(handler: () => void) {
  useLifecycle('useReachBottom', 'reachBottom', handler, 'page')
}

/** 页面滚动时执行。页面未使用时不监听滚动。 */
export function usePageScroll(handler: (options: LifecyclePayload<'pageScroll'>) => void) {
  useLifecycle('usePageScroll', 'pageScroll', handler, 'page')
}

/**
 * 自定义转发给朋友的内容。页面未使用时不显示转发菜单。
 *
 * 多个组件同时使用时，全部回调都会执行，采用最后一个非 `undefined` 的返回值。
 */
export function useShareAppMessage(
  handler: (options: LifecyclePayload<'shareAppMessage'>) => LifecycleResult<'shareAppMessage'>,
) {
  useLifecycle('useShareAppMessage', 'shareAppMessage', handler, 'page')
}

/** 自定义分享到朋友圈的内容，返回值规则与 `useShareAppMessage` 相同。微信要求页面同时支持转发给朋友。 */
export function useShareTimeline(handler: () => LifecycleResult<'shareTimeline'>) {
  useLifecycle('useShareTimeline', 'shareTimeline', handler, 'page')
}

/** 返回当前页面的路径和参数，同一页面实例内引用保持不变。 */
export function useRouter(): PageRouter {
  return useReactEntry('useRouter', 'page').router!
}
