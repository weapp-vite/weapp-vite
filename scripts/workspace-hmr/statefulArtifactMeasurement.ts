import type { StatefulHmrAuditClient, StatefulHmrAuditControl } from './statefulAuditClient'
import type { StatefulHmrAuditEvent } from './statefulAuditUpdate'
import { setTimeout as sleep } from 'node:timers/promises'
import { isStatefulHmrAuditRetirementError } from './statefulAuditClient'

interface StatefulArtifactMeasurementOptions<T> {
  client?: StatefulHmrAuditClient
  readControl: (signal?: AbortSignal) => Promise<StatefulHmrAuditControl>
  isCurrentUpdate: (signal?: AbortSignal) => Promise<boolean>
  measure: (signal: AbortSignal) => Promise<T>
  timeoutMs: number
  deadline?: number
  signal?: AbortSignal
  onEvent?: (event: StatefulHmrAuditEvent) => void
  onAcknowledgement?: (event: { phase: 'start' | 'complete', buildId: string, targetVersion: number }) => void
  isClassicFallback?: (signal: AbortSignal, deadline: number) => Promise<boolean>
}

function abortable<T>(task: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    if (signal.aborted) {
      abort()
    }
    else {
      signal.addEventListener('abort', abort, { once: true })
    }
    task.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

/** 产物观察与补丁消费并行；同一游标先确认旧批次，避免后续产物被交付队列阻塞。 */
export async function measureStatefulTemplateArtifact<T>(options: StatefulArtifactMeasurementOptions<T>): Promise<T> {
  const cancellation = new AbortController()
  const signal = options.signal ? AbortSignal.any([options.signal, cancellation.signal]) : cancellation.signal
  signal.throwIfAborted()
  if (!options.client?.supportsExplicitAcknowledgement) {
    return options.measure(signal)
  }
  const deadline = new AbortController()
  const timeoutFailure = new Error('Timed out consuming a stateful HMR batch matching the current template artifact.')
  const deadlineAt = options.deadline ?? Date.now() + options.timeoutMs
  const deadlineTimer = setTimeout(() => deadline.abort(timeoutFailure), Math.max(0, deadlineAt - Date.now()))
  const consumerSignal = AbortSignal.any([signal, deadline.signal])
  const consumeUntilCancelled = <R>(task: Promise<R>) => abortable(task, consumerSignal)
  const measurement = abortable((async () => options.measure(signal))(), signal)

  async function readControl() {
    while (true) {
      consumerSignal.throwIfAborted()
      if (await options.isClassicFallback?.(consumerSignal, deadlineAt)) {
        consumerSignal.throwIfAborted()
        if (Date.now() >= deadlineAt) {
          throw timeoutFailure
        }
        return undefined
      }
      try {
        return await consumeUntilCancelled(options.readControl(consumerSignal))
      }
      catch (error) {
        if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') {
          throw error
        }
      }
      await consumeUntilCancelled(sleep(25, undefined, { signal: consumerSignal }))
    }
  }

  async function waitForRetiredFallback() {
    if (!options.isClassicFallback) {
      throw new Error('Stateful HMR transport retired without a classic fallback verifier.')
    }
    while (true) {
      consumerSignal.throwIfAborted()
      const classic = await consumeUntilCancelled(Promise.resolve(options.isClassicFallback?.(consumerSignal, deadlineAt)))
      consumerSignal.throwIfAborted()
      if (Date.now() >= deadlineAt) {
        throw timeoutFailure
      }
      if (classic) {
        return
      }
      await consumeUntilCancelled(sleep(Math.min(25, Math.max(0, deadlineAt - Date.now())), undefined, { signal: consumerSignal }))
    }
  }

  async function consumeStateful() {
    const client = options.client!
    try {
      while (true) {
        consumerSignal.throwIfAborted()
        const control = await readControl()
        if (!control) {
          return
        }
        // 总期限由同一个 signal 持有；请求计时器不再重新取整剩余时间、争抢截止错误。
        await consumeUntilCancelled(client.ensureRegistered(control, options.timeoutMs, consumerSignal))
        if (!client.supportsExplicitAcknowledgement) {
          return
        }
        const beforeVersion = client.acknowledgedVersion
        const response = await consumeUntilCancelled(client.poll(Math.min(30_000, options.timeoutMs), consumerSignal))
        options.onEvent?.({ type: response.type ?? 'unknown', targetVersion: response.targetVersion })
        if (response.type === 'retired') {
          // 在途轮询可收到明确退休响应；旧会话此后不再发请求，仍须等待正式 classic 就绪。
          await waitForRetiredFallback()
          return
        }
        if (response.type === 'batch-published') {
          if (response.targetVersion === undefined || response.targetVersion <= beforeVersion) {
            throw new Error('Stateful template consumption requires a newly published batch version.')
          }
          // 下批提交须等当前确认；确认前绑定当前产物，并排除完整重建换代。
          const matches = await consumeUntilCancelled(options.isCurrentUpdate(consumerSignal)).catch((error) => {
            if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
              return false
            }
            throw error
          })
          const current = await readControl()
          if (!current) {
            return
          }
          if (current.buildId !== control.buildId || current.token !== control.token || current.url !== control.url) {
            continue
          }
          options.onAcknowledgement?.({ phase: 'start', buildId: control.buildId, targetVersion: response.targetVersion })
          await consumeUntilCancelled(client.acknowledgePublished(options.timeoutMs, consumerSignal))
          options.onAcknowledgement?.({ phase: 'complete', buildId: control.buildId, targetVersion: response.targetVersion })
          if (matches) {
            return
          }
        }
      }
    }
    catch (error) {
      if (!isStatefulHmrAuditRetirementError(error)) {
        throw error
      }
      // 正式传输通过 HTTP 410 终结旧会话；与成功响应体中的 retired 共用交接期限。
      options.onEvent?.({ type: 'retired', targetVersion: undefined })
      await waitForRetiredFallback()
    }
  }

  async function consume() {
    try {
      await consumeStateful()
      return
    }
    catch (error) {
      if (error !== timeoutFailure) {
        throw error
      }
    }
    // 原有产物观察仍拥有 marker 超时；不能用传输超时掩盖缺失产物。
    await measurement
    throw timeoutFailure
  }

  const consumption = consume()
  try {
    const [result] = await Promise.all([measurement, consumption])
    return result
  }
  catch (error) {
    cancellation.abort(error)
    throw error
  }
  finally {
    clearTimeout(deadlineTimer)
    cancellation.abort()
    await Promise.allSettled([measurement, consumption])
  }
}
