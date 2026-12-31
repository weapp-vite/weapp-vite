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
  pullDownRefresh: void
  reachBottom: void
  ready: void
  show: WechatMiniprogram.App.LaunchShowOption | undefined
  unload: void
}

type LifecycleName = keyof LifecyclePayloads
type LifecycleHandler<Name extends LifecycleName> = (payload: LifecyclePayloads[Name]) => void

export interface ReactEntry {
  emit: <Name extends LifecycleName>(name: Name, payload: LifecyclePayloads[Name]) => void
  on: <Name extends LifecycleName>(name: Name, handler: LifecycleHandler<Name>) => () => void
  owner: ReactEntryOwner
  router?: PageRouter
}

export const ReactEntryContext = createContext<ReactEntry | null>(null)

/** 每个 App 或页面 root 持有独立的注册表，同一页面的多个实例不会互相触发。 */
export function createReactEntry(owner: ReactEntryOwner, router?: PageRouter): ReactEntry {
  const handlers = new Map<LifecycleName, Set<LifecycleHandler<any>>>()
  return {
    emit(name, payload) {
      const errors: unknown[] = []
      for (const handler of [...handlers.get(name) ?? []]) {
        try {
          handler(payload)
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
    },
    on(name, handler) {
      const registered = handlers.get(name) ?? new Set()
      handlers.set(name, registered.add(handler))
      return () => {
        registered.delete(handler)
      }
    },
    owner,
    router,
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
  useLayoutEffect(() => entry.on(name, payload => onEvent(payload)), [entry, name])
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

/** 返回当前页面的路径和参数，同一页面实例内引用保持不变。 */
export function useRouter(): PageRouter {
  return useReactEntry('useRouter', 'page').router!
}
