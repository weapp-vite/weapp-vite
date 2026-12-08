import type { HmrRuntimeDecision } from './hmrRuntime'
import type { HmrRuntimeFallbackReason } from './hmrRuntimeCapabilities'
import { logger } from '../context/shared'
import { ProjectConfigOutput } from '../utils/projectConfigOutput'
import { ClassicIdeConfigOwner } from './classicIdeConfig'
import { HmrSourcePublicationOwner } from './hmrRuntimeSession/sourcePublication'

export type HmrRuntimePhase = 'stateful' | 'switching' | 'classic'
type ClassicRequestHandler = (reason: HmrRuntimeFallbackReason) => void | Promise<void>

export interface HmrOutputGeneration {
  readonly fingerprint: string
  readonly scopes: ReadonlyMap<string, ReadonlyMap<string, string>>
  readonly writtenScripts: readonly string[]
}

/** 一次 dev 命令共享的单向状态；Vite 配置重启只替换宿主绑定，不重置降级决定。 */
export interface HmrRuntimeSession {
  readonly classicIdeConfig: ClassicIdeConfigOwner
  readonly sourcePublication: HmrSourcePublicationOwner
  readonly projectConfigOutput: ProjectConfigOutput
  readonly outputOwnership: Map<string, Map<string, Set<string>>>
  readonly outputGenerations: Map<string, HmrOutputGeneration>
  readonly phase: HmrRuntimePhase
  readonly fallback: HmrRuntimeFallbackReason | undefined
  resolve: (decision: HmrRuntimeDecision) => HmrRuntimeDecision
  requestClassic: (reason: HmrRuntimeFallbackReason) => void
  bindRequest: (handler: ClassicRequestHandler) => () => void
  markClassic: () => void
  whenSettled: () => Promise<void>
}

const sessions = new WeakMap<object, { session: HmrRuntimeSession, borrowed?: boolean }>()

export function createHmrRuntimeSession(): HmrRuntimeSession {
  let phase: HmrRuntimePhase = 'stateful'
  let requested: HmrRuntimeDecision['configured'] = 'auto'
  let fallback: HmrRuntimeFallbackReason | undefined
  let binding: { handler: ClassicRequestHandler } | undefined
  let dispatched = false
  let handlerSucceeded = false
  let scheduled = false
  let settled: ReturnType<typeof Promise.withResolvers<void>> | undefined

  function scheduleRequest() {
    if (scheduled || dispatched || !binding || phase !== 'switching') {
      return
    }
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      const current = binding
      if (dispatched || !current || phase !== 'switching' || !fallback) {
        return
      }
      dispatched = true
      // 请求者可能正在当前构建任务中；不得同步等待宿主关闭该任务自身。
      let task: void | Promise<void>
      try {
        task = current.handler(fallback)
      }
      catch (error) {
        settled?.reject(error)
        return
      }
      void Promise.resolve(task).then(() => {
        handlerSucceeded = true
        if (phase === 'classic') {
          settled?.resolve()
        }
      }, error => settled?.reject(error))
    })
  }

  return {
    classicIdeConfig: new ClassicIdeConfigOwner(),
    sourcePublication: new HmrSourcePublicationOwner(),
    projectConfigOutput: new ProjectConfigOutput(),
    outputOwnership: new Map(),
    outputGenerations: new Map(),
    get phase() { return phase },
    get fallback() { return fallback },
    resolve(decision) {
      // 降级后即使重读配置，也保留触发本次切换时的用户请求模式。
      if (!fallback) {
        requested = decision.configured
      }
      return fallback ? { ...decision, runtime: 'classic', reason: 'capability-fallback' } : decision
    },
    requestClassic(reason) {
      if (fallback) {
        return
      }
      fallback = { ...reason, files: reason.files ? [...reason.files] : undefined }
      phase = 'switching'
      settled = Promise.withResolvers<void>()
      // 宿主会在自己的错误通道报告失败；提前订阅避免未观察的拒绝。
      void settled.promise.catch(() => {})
      // actual 记录已选择的交付模式；phase 区分切换决策与 classic 产物就绪。
      logger.warn(`[weapp-vite] HMR fallback ${JSON.stringify({ from: 'stateful-experimental', to: 'classic', reason: reason.code, message: reason.message, requested, actual: 'classic', phase, ...(reason.files?.length ? { files: reason.files } : {}) })}`)
      scheduleRequest()
    },
    bindRequest(handler) {
      const current = { handler }
      binding = current
      scheduleRequest()
      return () => {
        if (binding === current) {
          binding = undefined
        }
      }
    },
    markClassic() {
      if (!fallback || phase === 'classic') {
        return
      }
      phase = 'classic'
      logger.info(`[weapp-vite] HMR classic ready ${JSON.stringify({ reason: fallback.code, requested, actual: 'classic', phase })}`)
      logger.info(`[weapp-vite] HMR stage ${JSON.stringify({ actual: 'classic', stage: 'output-published', runtime: 'unconfirmed', message: 'classic 产物已发布，等待 IDE 完整刷新；页面数据、节点和样式需由 runtime 确认。' })}`)
      if (!dispatched || handlerSucceeded) {
        settled?.resolve()
      }
    },
    whenSettled: () => settled?.promise ?? Promise.resolve(),
  }
}

export function getHmrRuntimeSession(ctx: object): HmrRuntimeSession {
  let binding = sessions.get(ctx)
  if (!binding) {
    binding = { session: createHmrRuntimeSession() }
    sessions.set(ctx, binding)
  }
  return binding.session
}

/** 子插件共享命令决策和请求视图，但不能为自己的输出根再次接管 IDE 配置。 */
export function isBorrowedHmrRuntimeSession(ctx: object): boolean {
  return sessions.get(ctx)?.borrowed === true
}

export function attachHmrRuntimeSession(ctx: object, session: HmrRuntimeSession, options?: { borrowed: boolean }): () => void {
  const binding = { session, borrowed: options?.borrowed }
  sessions.set(ctx, binding)
  return () => {
    if (sessions.get(ctx) === binding) {
      sessions.delete(ctx)
    }
  }
}
