/* eslint-disable ts/no-use-before-define */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ViteDevServer } from 'vite'
import type { HmrRuntimeFallbackReason } from '../hmrRuntimeCapabilities'
import { Buffer } from 'node:buffer'
import { randomBytes } from 'node:crypto'
import { WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE } from '@weapp-core/constants'
import { getHmrRuntimeCapabilityFallback } from '../hmrRuntimeCapabilities'
import { bundleHmrCode, readMappedHmrCode, wrapHmrCode } from './patchPreparation'
import { createStatefulHmrServerState, transitionStatefulHmrServer } from './serverState'

const endpointPath = '/__weapp_vite_stateful_hmr__'
const pollTimeout = 25_000
const publishedBatchExecutionTimeout = 8_000
// 真实 DevTools 在高内存占用时可能需要一个完整的页面重载预算来确认旧产物。
const classicReloadTimeout = 90_000

interface ClientReport {
  action: 'ack' | 'poll' | 'rebuild' | 'register' | 'pull' | 'payload-executed' | 'payload-failed' | 'release'
  buildId: string
  sessionId: string
  token: string
  version: number
  payloads?: string[]
  initialReady?: boolean
  page?: string
  failure?: unknown
  query?: string
}

interface PendingPoll {
  response: ServerResponse
  timeout: ReturnType<typeof setTimeout>
}

interface ClassicReloadRegistration {
  currentBuild: boolean
  pendingBuild: boolean
  currentSession: boolean
  retiredSession: boolean
  hasPage: boolean
  appLoaded: boolean
  pageLoaded: boolean
}

export class StatefulHmrTransport {
  private state = createStatefulHmrServerState(createId())
  private readonly token = createId()
  private readonly pendingPolls = new Map<string, PendingPoll>()
  private closed = false
  private retired = false
  private suspended = false
  private pendingBuildId?: string
  private pageSession?: string
  private classicReload?: ReturnType<typeof Promise.withResolvers<void>>
  private classicReloadConfirmed = false
  private classicPendingBuildId?: string
  private classicReloadRegistrations = 0
  private classicReloadRegistration: ClassicReloadRegistration | null = null
  private publishedVersion = 0
  private clientExecutedVersion = 0
  private publishedBatchWatchdog?: {
    buildId: string
    targetVersion: number
    timer: ReturnType<typeof setTimeout>
  }

  private initialReady = false
  // 通知与载荷按发布队列串行，保证每个唯一模块路径在回执前都保留对应代码。
  private publicationChain: Promise<void> = Promise.resolve()
  private readonly pulls = new Map<string, {
    sessionId: string
    buildId: string
    executed: boolean
    released: boolean
    resolve: () => void
    reject: (error: Error) => void
  }>()

  private readonly executions = new Map<number, PromiseWithResolvers<void>>()

  constructor(
    private readonly server: ViteDevServer,
    private readonly publishUpdate: (buildId: string, source: string, modulePath?: string) => Promise<void>,
    private readonly requestFullBuild: () => void,
    private readonly requestClassic?: (reason: HmrRuntimeFallbackReason, cause?: unknown) => void,
    private readonly reportError?: (error: Error) => void,
    private readonly renderPatch?: (query: string) => Promise<string | undefined>,
  ) {}

  get hasCurrentClient(): boolean {
    return !this.closed && !this.retired && this.state.activeSessionId !== undefined
  }

  get hasLoadedPage(): boolean {
    return this.pageSession !== undefined && this.pageSession === this.state.activeSessionId
  }

  get retainedDeltaBytes(): number {
    return this.state.retainedDeltaBytes
  }

  get retainedDeltaCount(): number {
    return this.state.hostVersion
  }

  install(): void {
    this.server.middlewares.use(endpointPath, this.handleRequest)
  }

  close(): void {
    this.closed = true
    this.clearPublishedBatchWatchdog()
    this.classicReload?.reject(new Error('Stateful HMR transport closed during classic reload'))
    this.cancelPendingDeliveries()
    this.respondToAll({ type: this.retired ? 'retired' : 'rebuilding' })
  }

  retire(): void {
    // 退役发生在写盘期间时，IDE 可能已经读到了下一代控制脚本。
    this.classicPendingBuildId ??= this.pendingBuildId
    this.retired = true
    this.clearPublishedBatchWatchdog()
    this.cancelPendingDeliveries()
    this.respondToAll({ type: 'retired' })
  }

  /** IDE 因配置变化重启时，保留旧磁盘模块，直到新客户端确认已执行旧 App 和首屏。 */
  async waitForClassicReload(suspendScriptReload: () => Promise<boolean>): Promise<void> {
    const reload = Promise.withResolvers<void>()
    void reload.promise.catch(() => {})
    this.classicReload = reload
    if (this.classicReloadConfirmed) {
      reload.resolve()
    }
    const deadline = setTimeout(() => reload.reject(new Error(`[weapp-vite] IDE 未确认旧 AppService 产物已加载，停止 classic 发布。 handoff=${JSON.stringify({
      hasLoadedPage: this.hasLoadedPage,
      registrations: this.classicReloadRegistrations,
      lastRegistration: this.classicReloadRegistration,
    })}`)), classicReloadTimeout)
    try {
      if (await suspendScriptReload()) {
        await reload.promise
      }
    }
    finally {
      clearTimeout(deadline)
      this.classicReload = undefined
    }
  }

  addDelta(code: string, changedIds: string[]): Promise<void> {
    this.apply({ type: 'delta-added', bytes: Buffer.byteLength(code), changedIds, code })
    const execution = Promise.withResolvers<void>()
    void execution.promise.catch(() => {})
    this.executions.set(this.state.hostVersion, execution)
    this.respondToAll({ type: 'changed' })
    return execution.promise
  }

  cancelPendingDeliveries(error = new Error('Stateful HMR delivery cancelled by full synchronization')): void {
    this.suspended = true
    this.clearPublishedBatchWatchdog()
    for (const execution of this.executions.values()) {
      execution.reject(error)
    }
    this.executions.clear()
    for (const pull of this.pulls.values()) {
      pull.reject(error)
    }
    this.pulls.clear()
    this.publishedVersion = 0
    this.clientExecutedVersion = 0
  }

  private acknowledge(body: ClientReport): boolean {
    if (!this.isCurrentClient(body)
      || !Number.isInteger(body.version) || body.version < 0 || body.version > this.publishedVersion) {
      return false
    }
    this.acknowledgeInitial(body)
    // 执行账本属于构建宿主；IDE 重建客户端会清除传输 inFlight，但不能丢弃待确认执行。
    for (const [version, execution] of this.executions) {
      if (version > body.version) {
        break
      }
      this.executions.delete(version)
      execution.resolve()
      this.reportStage('script-executed', body.sessionId, version)
    }
    this.clientExecutedVersion = Math.max(this.clientExecutedVersion, body.version)
    const watchdog = this.publishedBatchWatchdog
    if (watchdog && body.buildId === watchdog.buildId && body.version >= watchdog.targetVersion) {
      this.clearPublishedBatchWatchdog()
    }
    return true
  }

  private clearPublishedBatchWatchdog(): void {
    if (!this.publishedBatchWatchdog) {
      return
    }
    clearTimeout(this.publishedBatchWatchdog.timer)
    this.publishedBatchWatchdog = undefined
  }

  private watchPublishedBatchExecution(buildId: string, targetVersion: number): void {
    const current = this.publishedBatchWatchdog
    if (current && current.buildId === buildId && current.targetVersion <= targetVersion) {
      return
    }
    this.clearPublishedBatchWatchdog()
    if (this.clientExecutedVersion >= targetVersion) {
      return
    }
    const watchdog = {
      buildId,
      targetVersion,
      timer: setTimeout(() => {
        if (this.publishedBatchWatchdog !== watchdog) {
          return
        }
        this.publishedBatchWatchdog = undefined
        if (!this.isCurrentBuild(buildId) || this.state.activeSessionId === undefined || this.clientExecutedVersion >= targetVersion) {
          return
        }
        const message = '微信开发者工具未确认已发布的状态保持 HMR 增量载荷执行，改用完整构建。'
        this.server.config.logger.warn(`[weapp-vite] stateful HMR capability fallback runtime-contract: ${message}`)
        this.requestClassic?.({ code: 'runtime-contract', message })
      }, publishedBatchExecutionTimeout),
    }
    this.publishedBatchWatchdog = watchdog
  }

  private acknowledgeInitial(body: ClientReport): void {
    if (!this.initialReady && Array.isArray(body.payloads) && body.payloads.includes('app.js')) {
      this.initialReady = true
      this.reportStage('script-executed', body.sessionId, 0)
    }
  }

  createBuildId(): string {
    return createId()
  }

  // 控制脚本可能在 writeBundle 返回前执行；只允许这一代提前等待注册。
  setPendingBuild(buildId: string | undefined): void {
    this.pendingBuildId = buildId
  }

  private isRetiredClient(body: ClientReport): boolean {
    return body.buildId !== this.state.buildId || this.state.retiredSessionIds.includes(body.sessionId)
  }

  commitFullBuild(buildId: string): void {
    if (this.retired || this.closed) {
      return
    }
    this.cancelPendingDeliveries()
    this.apply({ type: 'full-build-committed', buildId })
    this.initialReady = false
    this.pageSession = undefined
    this.suspended = false
    this.reportStage('output-published')
    this.respondToAll({ type: 'retired' })
  }

  isCurrentBuild(buildId: string): boolean {
    return !this.suspended && this.state.buildId === buildId
  }

  private reportStage(stage: 'output-published' | 'script-executed', sessionId?: string, version = 0): void {
    this.server.config.logger.info?.(`[weapp-vite] HMR stage ${JSON.stringify({ actual: 'stateful-experimental', stage, buildId: this.state.buildId, sessionId, version, ...(stage === 'output-published' ? { runtime: 'waiting' } : {}) })}`)
  }

  private isCurrentClient(body: ClientReport): boolean {
    return !this.closed && !this.retired && this.isCurrentBuild(body.buildId)
      && body.sessionId === this.state.activeSessionId
  }

  createControl() {
    const address = this.server.httpServer?.address()
    const port = address && typeof address !== 'string' ? address.port : this.server.config.server.port
    return {
      buildId: this.state.buildId,
      token: this.token,
      url: `http://localhost:${port}${endpointPath}`,
    }
  }

  private readonly handleRequest = async (request: IncomingMessage, response: ServerResponse) => {
    if (this.closed || request.method !== 'POST') {
      respond(response, 404, { type: 'not-found' })
      return
    }
    let body: unknown
    try {
      body = JSON.parse(await readBody(request))
    }
    catch {
      respond(response, 400, { type: 'invalid-request' })
      return
    }
    if (!isClientReport(body) || body.token !== this.token) {
      respond(response, 403, { type: 'forbidden' })
      return
    }
    const pageLoaded = typeof body.page === 'string' && body.page.length > 0
      && Array.isArray(body.payloads) && body.payloads.includes('app.js') && body.payloads.includes(`${body.page}.js`)
    if (this.retired) {
      // 仅保留已认证注册的固定字段摘要，超时时区分未重载、载荷未齐与旧会话。
      if (body.action === 'register') {
        this.classicReloadRegistrations++
        this.classicReloadRegistration = {
          currentBuild: body.buildId === this.state.buildId,
          pendingBuild: body.buildId === this.classicPendingBuildId,
          currentSession: body.sessionId === this.state.activeSessionId,
          retiredSession: this.state.retiredSessionIds.includes(body.sessionId),
          hasPage: typeof body.page === 'string' && body.page.length > 0,
          appLoaded: Array.isArray(body.payloads) && body.payloads.includes('app.js'),
          pageLoaded,
        }
      }
      const handoffBuild = body.buildId === this.state.buildId || body.buildId === this.classicPendingBuildId
      if (this.hasLoadedPage && handoffBuild && body.sessionId !== this.state.activeSessionId
        && !this.state.retiredSessionIds.includes(body.sessionId) && body.action === 'register') {
        if (!pageLoaded) {
          respond(response, 202, { type: 'handoff-pending' })
          return
        }
        this.classicReloadConfirmed = true
        this.classicReload?.resolve()
      }
      respond(response, 410, { type: 'retired' })
      return
    }
    if (body.buildId === this.pendingBuildId) {
      respond(response, 202, { type: 'rebuilding' })
      return
    }
    if (this.isRetiredClient(body)) {
      respond(response, 410, { type: 'retired' })
      return
    }
    if (this.suspended && body.action !== 'rebuild') {
      respond(response, 202, { type: 'rebuilding' })
      return
    }
    if (body.action === 'rebuild') {
      if (!Number.isInteger(body.version) || body.version < 0 || body.version > this.state.hostVersion
        || (this.state.activeSessionId !== undefined && body.sessionId !== this.state.activeSessionId)) {
        respond(response, 409, { type: 'rebuilding' })
        return
      }
      const failure = body.failure
      let reportedFailure = false
      if (failure && typeof failure === 'object' && 'reason' in failure) {
        const reason = failure.reason
        if (reason === 'bridge-not-ready' || reason === 'runtime-contract' || reason === 'patch-failed') {
          const message = 'message' in failure && typeof failure.message === 'string' ? failure.message : ''
          const stack = 'stack' in failure && typeof failure.stack === 'string' ? failure.stack : ''
          const diagnostic = `[weapp-vite] stateful HMR client ${reason}: ${message}\n${stack}`
          const capabilityDiagnostic = `[weapp-vite] stateful HMR capability fallback ${reason}: ${message}\n${stack}`
          if (reason === 'bridge-not-ready' || reason === 'runtime-contract') {
            this.server.config.logger.warn(capabilityDiagnostic)
            this.requestClassic?.({ code: 'runtime-contract', message: message || '小程序状态保持 HMR 运行时能力不可用。' })
          }
          else if ('code' in failure && failure.code === WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE) {
            this.server.config.logger.warn(capabilityDiagnostic)
            this.requestClassic?.({ code: 'native-registration', message: message || '原生组件注册契约发生不兼容变化。' })
          }
          else {
            this.server.config.logger.error(diagnostic)
            const error = new Error(message || 'Stateful HMR client patch failed')
            error.stack = stack || error.stack
            this.cancelPendingDeliveries(error)
            this.reportError?.(error)
            respond(response, 422, { type: 'error' })
            return
          }
          reportedFailure = true
        }
      }
      if (!reportedFailure && !this.suspended) {
        this.requestFullBuild()
      }
      respond(response, this.retired ? 410 : 202, { type: this.retired ? 'retired' : 'rebuilding' })
      return
    }
    if (body.action === 'register') {
      const previousSession = this.state.activeSessionId
      const commands = this.apply({
        type: 'client-registered',
        buildId: body.buildId,
        sessionId: body.sessionId,
        version: body.version,
      })
      if (this.state.activeSessionId !== previousSession) {
        const previousPoll = previousSession && this.pendingPolls.get(previousSession)
        if (previousSession && previousPoll) {
          this.finishPoll(previousSession, previousPoll, { type: 'retired' })
        }
        this.clientExecutedVersion = 0
        this.initialReady = false
        for (const pull of this.pulls.values()) {
          pull.reject(new Error('HMR client replaced'))
        }
        this.pulls.clear()
      }
      if (commands.some(command => command.type === 'ignore-client')) {
        respond(response, 409, { type: 'rebuilding' })
        return
      }
      if (commands.some(command => command.type === 'request-full-build')) {
        this.requestFullBuild()
        respond(response, 202, { type: 'rebuilding' })
        return
      }
      this.acknowledgeInitial(body)
      respond(response, 200, {
        type: 'registered',
        acknowledgement: 'explicit-v1',
        ...(body.initialReady !== undefined ? { ready: this.initialReady } : {}),
      })
      if (pageLoaded) {
        this.pageSession = body.sessionId
      }
      return
    }
    if (body.action === 'pull' || body.action === 'payload-executed' || body.action === 'payload-failed' || body.action === 'release') {
      await this.handlePull(body, response)
      return
    }
    // 宿主可在 writeBundle 返回前执行已写出的补丁。发布尚未完成时，
    // 保留 inFlight，避免 client-reported 提前清除执行确认所需的状态。
    if (body.buildId === this.state.buildId && body.sessionId === this.state.activeSessionId
      && body.version > this.publishedVersion && body.version === this.state.inFlight?.targetVersion) {
      respond(response, 202, { type: 'publishing' })
      return
    }
    const acknowledged = this.acknowledge(body)
    if (body.action === 'ack') {
      if (!acknowledged) {
        respond(response, 409, { type: 'confirmation-failed' })
        return
      }
      respond(response, 200, { type: 'acknowledged', version: body.version })
      return
    }
    if (acknowledged && body.initialReady === false && this.initialReady) {
      respond(response, 200, { type: 'ready' })
      return
    }
    if (acknowledged && body.version < this.clientExecutedVersion) {
      respond(response, 200, { type: 'changed' })
      return
    }
    const commands = this.apply({
      type: 'client-reported',
      buildId: body.buildId,
      sessionId: body.sessionId,
      version: body.version,
    })
    const publish = commands.find(command => command.type === 'publish-batch')
    if (publish?.type === 'publish-batch') {
      try {
        let modulePath: string | undefined
        const task = this.publicationChain.then(async () => {
          if (this.isCurrentClient(body) && this.clientExecutedVersion < publish.batch.targetVersion) {
            modulePath = `./notification-${createId()}.js`
            await this.publishUpdate(publish.batch.buildId, renderBatch(publish.batch, createId(), body.sessionId), modulePath)
          }
        })
        this.publicationChain = task.catch(() => {})
        await task
        if (this.isRetiredClient(body) || this.retired || this.closed) {
          respond(response, 410, { type: 'retired' })
          return
        }
        if (!this.isCurrentClient(body)) {
          respond(response, 202, { type: 'rebuilding' })
          return
        }
        if (this.clientExecutedVersion >= publish.batch.targetVersion) {
          respond(response, 200, { type: 'changed' })
          return
        }
        this.publishedVersion = Math.max(this.publishedVersion, publish.batch.targetVersion)
        this.watchPublishedBatchExecution(body.buildId, publish.batch.targetVersion)
        respond(response, 200, { type: 'batch-published', targetVersion: publish.batch.targetVersion, modulePath })
      }
      catch {
        this.apply({
          type: 'batch-publish-failed',
          sessionId: publish.batch.sessionId,
          targetVersion: publish.batch.targetVersion,
        })
        respond(response, 500, { type: 'publish-failed' })
      }
      return
    }
    if (commands.some(command => command.type === 'request-full-build')) {
      this.requestFullBuild()
      respond(response, 202, { type: 'rebuilding' })
      return
    }
    if (commands.some(command => command.type === 'ignore-client')) {
      respond(response, 409, { type: 'rebuilding' })
      return
    }
    if (pageLoaded) {
      this.pageSession = body.sessionId
    }
    this.holdPoll(body.sessionId, response)
  }

  /** 拉取、执行与释放分别确认；写入仍使用会话的 bundler 发布队列。 */
  private async handlePull(body: ClientReport, response: ServerResponse): Promise<void> {
    const query = body.query
    if (!this.isCurrentClient(body) || !Number.isInteger(body.version) || body.version < 0
      || body.version > this.publishedVersion || typeof query !== 'string' || !query.length) {
      respond(response, 409, { type: 'rebuilding' })
      return
    }
    const previous = this.pulls.get(query)
    if (body.action !== 'pull') {
      if (previous && previous.sessionId === body.sessionId && previous.buildId === body.buildId) {
        // release 允许先于执行回执抵达；只有明确的失败才能终止正在等待的执行。
        if (body.action === 'payload-failed' && !previous.executed) {
          this.pulls.delete(query)
          previous.reject(new Error('HMR client failed to execute a pulled payload'))
        }
        else if (body.action === 'payload-executed') {
          previous.executed = true
          previous.resolve()
        }
        else if (body.action === 'release') {
          previous.released = true
        }
        if (previous.executed && previous.released) {
          this.pulls.delete(query)
        }
      }
      respond(response, 200, { type: 'acknowledged' })
      return
    }
    if (!this.renderPatch || previous || this.pulls.size >= 1024) {
      respond(response, 409, { type: 'rebuilding' })
      this.requestFullBuild()
      return
    }
    const execution = Promise.withResolvers<void>()
    void execution.promise.catch(() => {})
    const pull = { ...execution, buildId: body.buildId, sessionId: body.sessionId, executed: false, released: false }
    this.pulls.set(query, pull)
    const task = this.publicationChain.then(async () => {
      if (!this.isCurrentClient(body) || this.pulls.get(query) !== pull) {
        throw new Error('HMR pull belongs to a retired client')
      }
      const code = await this.renderPatch!(query)
      if (!this.isCurrentClient(body) || this.pulls.get(query) !== pull) {
        throw new Error('HMR pull belongs to a retired client')
      }
      if (code === undefined) {
        respond(response, 409, { type: 'rebuilding' })
        this.pulls.delete(query)
        this.requestFullBuild()
        return
      }
      const modulePath = `./payload-${createId()}.js`
      await this.publishUpdate(body.buildId, wrapHmrCode(readMappedHmrCode(code, '__weapp_vite_hmr/pull.js'), `// ${createId()}\nglobalThis.__WEAPP_VITE_STATEFUL_HMR_CLIENT__.receivePayload(${JSON.stringify({ buildId: body.buildId, sessionId: body.sessionId, query })}, () => {\n`, '\n});\n'), modulePath)
      if (!this.isCurrentClient(body)) {
        throw new Error('HMR pull belongs to a retired client')
      }
      respond(response, 200, { type: 'payload-published', modulePath })
      const timeout = setTimeout(() => execution.reject(new Error('HMR pulled payload execution timed out')), 30_000)
      try {
        await execution.promise
      }
      finally {
        clearTimeout(timeout)
      }
    })
    this.publicationChain = task.catch((error) => {
      if (!this.isCurrentClient(body) || this.pulls.get(query) !== pull) {
        if (this.retired || this.closed || this.isRetiredClient(body)) {
          respond(response, 410, { type: 'retired' })
        }
        else {
          respond(response, 409, { type: 'rebuilding' })
        }
        return
      }
      this.pulls.delete(query)
      const fallback = getHmrRuntimeCapabilityFallback(error)
      if (fallback && this.requestClassic) {
        this.requestClassic(fallback, error)
        respond(response, 410, { type: 'retired' })
        return
      }
      this.reportError?.(error instanceof Error ? error : new Error(String(error)))
      respond(response, 500, { type: 'pull-failed' })
    })
    await this.publicationChain
  }

  private apply(event: Parameters<typeof transitionStatefulHmrServer>[1]) {
    const transition = transitionStatefulHmrServer(this.state, event)
    this.state = transition.state
    return transition.commands
  }

  private holdPoll(sessionId: string, response: ServerResponse): void {
    const previous = this.pendingPolls.get(sessionId)
    if (previous) {
      this.finishPoll(sessionId, previous, { type: 'changed' })
    }
    const pending: PendingPoll = {
      response,
      timeout: setTimeout(() => this.finishPoll(sessionId, pending, { type: 'idle' }), pollTimeout),
    }
    this.pendingPolls.set(sessionId, pending)
    response.on('close', () => this.finishPoll(sessionId, pending))
  }

  private finishPoll(sessionId: string, pending: PendingPoll, value?: { type: string }): void {
    if (this.pendingPolls.get(sessionId) !== pending) {
      return
    }
    clearTimeout(pending.timeout)
    this.pendingPolls.delete(sessionId)
    if (value) {
      respond(pending.response, value.type === 'retired' ? 410 : 200, value)
    }
  }

  private respondToAll(value: { type: string }): void {
    for (const [sessionId, pending] of this.pendingPolls) {
      this.finishPoll(sessionId, pending, value)
    }
  }
}

export function renderBatch(
  batch: { buildId: string, deltas: Array<{ changedIds: string[], code: string }>, fromVersion: number, targetVersion: number },
  nonce: string,
  sessionId?: string,
): string {
  const changedIds = [...new Set(batch.deltas.flatMap(delta => delta.changedIds))]
  const metadata = {
    buildId: batch.buildId,
    sessionId,
    changedIds,
    compatible: true,
    fromVersion: batch.fromVersion,
    targetVersion: batch.targetVersion,
  }
  return bundleHmrCode(
    batch.deltas.map((delta, index) => readMappedHmrCode(delta.code, `delta-${batch.fromVersion + index + 1}.js`)),
    `// ${nonce}\nglobalThis.__WEAPP_VITE_STATEFUL_HMR_CLIENT__.receiveBatch(${JSON.stringify(metadata)}, () => {\n`,
    '\n});\n',
  )
}

function isClientReport(value: unknown): value is ClientReport {
  if (!value || typeof value !== 'object') {
    return false
  }
  const candidate = value as Partial<ClientReport>
  return (candidate.action === 'ack' || candidate.action === 'poll' || candidate.action === 'rebuild' || candidate.action === 'register'
    || candidate.action === 'pull' || candidate.action === 'payload-executed' || candidate.action === 'payload-failed' || candidate.action === 'release')
  && typeof candidate.buildId === 'string'
  && typeof candidate.sessionId === 'string'
  && typeof candidate.token === 'string'
  && typeof candidate.version === 'number'
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > 1024 * 1024) {
      throw new Error('stateful HMR request body is too large')
    }
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function respond(response: ServerResponse, status: number, body: unknown): void {
  if (response.writableEnded) {
    return
  }
  response.statusCode = status
  response.setHeader('content-type', 'application/json')
  response.end(JSON.stringify(body))
}

function createId(): string {
  return randomBytes(16).toString('hex')
}
