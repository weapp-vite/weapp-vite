import type { RolldownWatcherEvent } from 'rolldown'
import type { InlineConfig } from 'vite'
import { build } from 'vite'

type WatchResult = Extract<RolldownWatcherEvent, { code: 'BUNDLE_END' | 'ERROR' }>['result']
interface WatchResultClosure {
  close: () => Promise<void>
  closing?: Promise<void>
}
const resultClosures = new WeakMap<WatchResult, WatchResultClosure>()

function getWatchResultClosure(result: WatchResult) {
  let closure = resultClosures.get(result)
  if (!closure) {
    closure = { close: result.close.bind(result) }
    resultClosures.set(result, closure)
  }
  return closure
}

/** 同一个结果可能同时由 Vite、子控制器与父控制器关闭。 */
export function closeViteWatchResult(result: WatchResult) {
  const closure = getWatchResultClosure(result)
  if (!closure.closing) {
    const completion = Promise.withResolvers<void>()
    closure.closing = completion.promise
    try {
      completion.resolve(closure.close())
    }
    catch (error) {
      completion.reject(error)
    }
    // Vite 丢弃了 close 的返回值；保留相同拒绝供控制器等待及记录。
    void completion.promise.catch(() => {})
  }
  return closure.closing
}

/** 在返回给调用者前接管 Vite 的构建结果清理，保留原有日志与元数据监听。 */
export async function buildWithManagedViteWatch(config: InlineConfig) {
  const watcherReady = Promise.withResolvers<void>()
  try {
    const watcher = await build({
      ...config,
      plugins: [...config.plugins ?? [], {
        name: 'weapp-vite:watch-result-owner',
        options: {
          order: 'pre',
          async handler() {
            await watcherReady.promise
          },
        },
      }],
    })
    // Rolldown 1.3 在逐个调用 event listener 前统一进入实例的 emit。
    // 必须在这里共享 close，Vite 的首个 BUNDLE_END listener 不会等待返回的 Promise。
    const emitter = watcher as typeof watcher & {
      emit?: (event: string, ...args: unknown[]) => Promise<void>
    }
    const emit = emitter.emit
    if (emit) {
      emitter.emit = async function (event, ...args) {
        const payload = args[0] as RolldownWatcherEvent | undefined
        if (event === 'event' && (payload?.code === 'BUNDLE_END' || payload?.code === 'ERROR') && payload.result) {
          const result = payload.result
          getWatchResultClosure(result)
          const managedClose = () => closeViteWatchResult(result)
          // Vite 8.4.5 会等待自己的 closeBundle。关闭钩子失败时仍需让
          // 同一事件的控制器监听器收到事件，真实失败继续由 managedClose 暴露。
          const viteClose = () => managedClose().catch(() => {})
          result.close = viteClose
          try {
            return await emit.call(this, event, ...args)
          }
          finally {
            if (result.close === viteClose) {
              result.close = managedClose
            }
          }
        }
        return await emit.call(this, event, ...args)
      }
    }
    return watcher
  }
  finally {
    watcherReady.resolve()
  }
}
