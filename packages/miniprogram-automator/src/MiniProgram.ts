import type { AppServiceHeapUsageOptions } from './appServiceHeap'
import type { CDPController } from './cdp'
/**
 * @file 小程序实例控制能力。
 */
import type Connection from './Connection'
import type { ConsoleLogOptions } from './structuredConsole'
import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import process from 'node:process'
import pkg from '../package.json'
import { readAppServiceHeapUsage } from './appServiceHeap'
import { getCDPController } from './cdp'
import { cmpVersion, isFn, isStr, startWith, trim } from './internal/compat'
import Native from './Native'
import { matchesRouteQuery } from './navigation/query'
import Page from './Page'
import { StructuredConsole } from './structuredConsole'
import { decodeQrCode, extractPluginId, isPluginPath, printQrCode } from './util'
import { ViewLayerConsoleBridge } from './viewLayerConsole'

interface IScreenshotOptions {
  path?: string
  timeout?: number
}
interface IAuditsOptions {
  path?: string
}
interface IToolCompileOptions {
  force?: boolean
}
interface IToolClearCacheOptions {
  clean: 'all' | 'auth' | 'compile' | 'file' | 'network' | 'session' | 'storage'
}
type AutomatorCallable = (...args: any[]) => any
interface CurrentPageOptions {
  appFunctionFallback?: boolean
  pageStackFallback?: boolean
  retries?: number
  timeout?: number
}
interface EvaluateOptions {
  timeout?: number
}
interface ProtocolPagePayload {
  __route__?: string
  __webviewId__?: number
  __wxWebviewId__?: number
  options?: any
  pageId?: number
  path?: string
  query?: any
  route?: string
}

const CLOSE_STEP_TIMEOUT = 2000
const CURRENT_PAGE_RETRIES = 3
const CURRENT_PAGE_RETRY_DELAY = 400
const CHANGE_ROUTE_CONTEXT_TIMEOUT = 12_000
const CHANGE_ROUTE_CALL_TIMEOUT = 12_000
const CHANGE_ROUTE_READY_TIMEOUT = 15_000
const CHANGE_ROUTE_POLL_DELAY = 500
const CHANGE_ROUTE_POLL_PROTOCOL_TIMEOUT = 2_500
const CHANGE_ROUTE_APP_FUNCTION_TIMEOUT = 15_000
const CHANGE_ROUTE_APP_FUNCTION_RETRIES = 2
const CHANGE_ROUTE_APP_FUNCTION_RETRY_DELAY = 800
const APP_READY_TIMEOUT = 20_000
const APP_READY_PROBE_TIMEOUT = 3_000
const APP_READY_POLL_DELAY = 500
const SCREENSHOT_RETRIES = 2
const SCREENSHOT_RETRY_DELAY = 500
const CHANGE_ROUTE_DEBUG_ENABLED = process.env.WEAPP_VITE_E2E_CHANGE_ROUTE_DEBUG === '1'

function sleep(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}

function withTimeout<T>(task: Promise<T>, timeoutMs: number) {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Operation timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    task
      .then((value) => {
        clearTimeout(timeout)
        resolve(value)
      })
      .catch((error) => {
        clearTimeout(timeout)
        reject(error)
      })
  })
}

function isOperationTimeoutError(error: unknown, timeoutMs: number) {
  return error instanceof Error && error.message.includes(`Operation timed out after ${timeoutMs}ms`)
}

function isAutomatorResponseTimeout(error: unknown) {
  return error instanceof Error
    && /timeout waiting for automator response/i.test(error.message)
}

function isFnStr(value: unknown) {
  if (!isStr(value)) {
    return false
  }
  const trimmed = trim(value)
  return startWith(trimmed, 'function') || startWith(trimmed, '() =>')
}

function isCurrentPageProtocolTimeout(error: unknown) {
  return isAutomatorResponseTimeout(error)
    || (
      error instanceof Error
      && 'code' in error
      && error.code === 'DEVTOOLS_PROTOCOL_TIMEOUT'
      && 'method' in error
      && error.method === 'App.getCurrentPage'
    )
}

function isPageStackProtocolTimeout(error: unknown) {
  return isAutomatorResponseTimeout(error)
    || (
      error instanceof Error
      && 'code' in error
      && error.code === 'DEVTOOLS_PROTOCOL_TIMEOUT'
      && 'method' in error
      && error.method === 'App.getPageStack'
    )
}

function isCallFunctionProtocolTimeout(error: unknown) {
  return isAutomatorResponseTimeout(error)
    || (
      error instanceof Error
      && 'code' in error
      && error.code === 'DEVTOOLS_PROTOCOL_TIMEOUT'
      && 'method' in error
      && error.method === 'App.callFunction'
    )
}

function isPageMetaMissingError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return message.includes('getPageMetaByWebviewId')
    && message.includes('rawPath')
    && message.includes('is null')
}

function isCurrentFrameTimedOutError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return message.includes('unexpected current frame status timedout')
    || message.includes('[loader] unexpected current frame status timedout')
}

function isCallWxMethodProtocolTimeout(error: unknown) {
  return isAutomatorResponseTimeout(error)
    || (
      error instanceof Error
      && 'code' in error
      && error.code === 'DEVTOOLS_PROTOCOL_TIMEOUT'
      && 'method' in error
      && error.method === 'App.callWxMethod'
    )
}

function isCaptureScreenshotRecoverableError(error: unknown) {
  if (!(error instanceof Error)) {
    return false
  }

  // 协议超时无法取消 DevTools 内部仍在执行的截图任务；调用方应轮换会话，
  // 不能在同一连接上继续堆积请求。IDE 前端重建时返回的 automator response
  // timeout 已经结束当前截图请求，连接仍可继续使用，适合按瞬时失败重试。
  return isAutomatorResponseTimeout(error)
    || error.message.includes('fail to capture screenshot')
}

function isRouteContextProbeError(error: unknown) {
  return isCurrentPageProtocolTimeout(error)
    || isPageStackProtocolTimeout(error)
    || isPageMetaMissingError(error)
    || isCurrentFrameTimedOutError(error)
}

function isRoutePollingRecoverableError(error: unknown) {
  return isRouteContextProbeError(error)
    || isCallFunctionProtocolTimeout(error)
    || isPageStackProtocolTimeout(error)
    || isPageMetaMissingError(error)
}

function resolveAppFunctionTimeout(timeout: number | undefined) {
  return Math.max(timeout ?? CHANGE_ROUTE_APP_FUNCTION_TIMEOUT, CHANGE_ROUTE_APP_FUNCTION_TIMEOUT)
}

function normalizeRoutePath(value: string | undefined) {
  return String(value ?? '')
    .split('?', 1)[0]
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
}

function isPluginNavigationUrl(value: string | undefined) {
  return String(value ?? '').startsWith('plugin://')
}

function matchesRouteChange(options: {
  currentPath: string | undefined
  currentQuery: unknown
  previousPath: string | undefined
  requestedUrl: string | undefined
  expectedRoute: string
  expectedQuery: Record<string, string>
}) {
  const normalizedCurrentPath = normalizeRoutePath(options.currentPath)
  if (!options.expectedRoute || normalizedCurrentPath === options.expectedRoute) {
    return matchesRouteQuery(options.currentQuery, options.expectedQuery)
  }
  if (!isPluginNavigationUrl(options.requestedUrl) || !isPluginPath(options.currentPath)) {
    return false
  }
  return normalizedCurrentPath !== normalizeRoutePath(options.previousPath)
}

function parseRouteQuery(value: string | undefined) {
  const queryText = String(value ?? '').split('?', 2)[1] ?? ''
  const query: Record<string, string> = {}
  if (!queryText) {
    return query
  }
  for (const part of queryText.split('&')) {
    if (!part) {
      continue
    }
    const [rawKey, rawValue = ''] = part.split('=', 2)
    if (!rawKey) {
      continue
    }
    query[decodeURIComponent(rawKey)] = decodeURIComponent(rawValue)
  }
  return query
}

function resolvePagePayloadId(page: ProtocolPagePayload, fallbackId: number) {
  return page.pageId
    ?? page.__wxWebviewId__
    ?? page.__webviewId__
    ?? fallbackId
}

function resolvePagePayloadPath(page: ProtocolPagePayload) {
  return page.path ?? page.route ?? page.__route__ ?? ''
}

function logChangeRouteDebug(message: string) {
  if (!CHANGE_ROUTE_DEBUG_ENABLED) {
    return
  }
  process.stdout.write(`[automator:changeRoute] ${message}\n`)
}
/** MiniProgram 的实现。 */
export default class MiniProgram extends EventEmitter {
  private appBindings = new Map<string, AutomatorCallable>()
  private logEnabled = false
  private logEnabling?: Promise<void>
  private structuredLogs = false
  private structuredConsole: StructuredConsole
  private viewLayerConsoleEnabled = false
  private viewLayerConsoleBridge?: ViewLayerConsoleBridge
  private viewLayerConsoleEnabling?: Promise<boolean>
  private readonly cdp: CDPController
  private pageMap = new Map<number, Page>()
  private nativeIns?: Native
  private disconnecting?: Promise<void>
  private closing?: Promise<void>
  constructor(private connection: Connection) {
    super()
    this.cdp = getCDPController(connection, (method, params, options) => this.send(method, params, options))
    this.structuredConsole = new StructuredConsole(
      (method, params, options) => this.send(method, params, options),
      entry => this.emit('console', this.viewLayerConsoleEnabled
        ? { ...entry, source: 'appservice' }
        : entry),
    )
    connection.on('App.CDPEvent', this.structuredConsole.receive)
    connection.on('App.logAdded', this.onLogAdded)
    connection.on('App.bindingCalled', this.onBindingCalled)
    connection.on('App.exceptionThrown', this.onExceptionThrown)
    connection.on('close', this.stopSubscriptions)
  }

  async pageStack() {
    const { pageStack } = await this.send('App.getPageStack')
    return pageStack.map((page: {
      pageId: number
      path: string
      query: any
    }) => {
      return Page.create(this.connection, {
        id: page.pageId,
        path: page.path,
        query: page.query,
      }, this.pageMap)
    })
  }

  async navigateTo(url: string) {
    return await this.changeRoute('navigateTo', url)
  }

  async redirectTo(url: string) {
    return await this.changeRoute('redirectTo', url)
  }

  async navigateBack() {
    return await this.changeRoute('navigateBack')
  }

  async reLaunch(url: string) {
    return await this.changeRoute('reLaunch', url)
  }

  async switchTab(url: string) {
    return await this.changeRoute('switchTab', url)
  }

  async currentPage(options: CurrentPageOptions = {}) {
    let lastError: unknown
    const retries = options.retries ?? CURRENT_PAGE_RETRIES
    const sendOptions = options.timeout ? { timeout: options.timeout } : undefined
    for (let attempt = 1; attempt <= retries; attempt += 1) {
      try {
        const page = await this.send('App.getCurrentPage', {}, sendOptions) as ProtocolPagePayload
        return this.createPageFromPayload(page)
      }
      catch (error) {
        lastError = error
        if (!isCurrentPageProtocolTimeout(error) && !isPageMetaMissingError(error) && !isCurrentFrameTimedOutError(error)) {
          throw error
        }
        if (attempt < retries) {
          await sleep(CURRENT_PAGE_RETRY_DELAY)
          continue
        }
      }
    }

    if ((options.pageStackFallback ?? true) && (isCurrentPageProtocolTimeout(lastError) || isPageMetaMissingError(lastError) || isCurrentFrameTimedOutError(lastError))) {
      try {
        const { pageStack } = await this.send('App.getPageStack', {}, sendOptions) as { pageStack: ProtocolPagePayload[] }
        const page = pageStack[pageStack.length - 1]
        if (page) {
          return this.createPageFromPayload(page, pageStack.length)
        }
      }
      catch (error) {
        if (!isPageStackProtocolTimeout(error) && !isPageMetaMissingError(error) && !isCurrentFrameTimedOutError(error)) {
          throw error
        }
      }
    }

    if ((options.appFunctionFallback ?? true) && (isCurrentPageProtocolTimeout(lastError) || isPageMetaMissingError(lastError) || isCurrentFrameTimedOutError(lastError))) {
      const pageStack = await this.readAppFunctionPageStack(resolveAppFunctionTimeout(sendOptions?.timeout))
      const page = pageStack[pageStack.length - 1]
      if (page) {
        return page
      }
    }

    throw lastError
  }

  async systemInfo() {
    return await this.callWxMethod('getSystemInfoSync')
  }

  async callWxMethod(method: string, ...args: any[]) {
    return (await this.send('App.callWxMethod', { method, args })).result
  }

  async callWxMethodWithOptions(method: string, options: { timeout?: number } = {}, ...args: any[]) {
    const sendOptions = options.timeout ? { timeout: options.timeout } : undefined
    return (await this.send('App.callWxMethod', { method, args }, sendOptions)).result
  }

  private async callWxMethodWithTimeout(method: string, timeout: number, ...args: any[]) {
    return (await this.send('App.callWxMethod', { method, args }, { timeout })).result
  }

  async mockWxMethod(method: string, result: any, ...args: any[]) {
    if (isFn(result) || isFnStr(result)) {
      await this.send('App.mockWxMethod', {
        method,
        functionDeclaration: result.toString(),
        args,
      })
      return
    }
    await this.send('App.mockWxMethod', { method, result })
  }

  async restoreWxMethod(method: string) {
    await this.send('App.mockWxMethod', { method })
  }

  async callPluginWxMethod(pluginId: string, method: string, ...args: any[]) {
    return (await this.send('App.callWxMethod', { method, pluginId, args })).result
  }

  async mockPluginWxMethod(pluginId: string, method: string, result: any, ...args: any[]) {
    if (isFn(result) || isFnStr(result)) {
      await this.send('App.mockWxMethod', {
        method,
        pluginId,
        functionDeclaration: result.toString(),
        args,
      })
      return
    }
    await this.send('App.mockWxMethod', { method, pluginId, result })
  }

  async restorePluginWxMethod(pluginId: string, method: string) {
    await this.send('App.mockWxMethod', { method, pluginId })
  }

  async evaluate(appFunction: AutomatorCallable | string, ...args: any[]) {
    return await this.evaluateWithOptions(appFunction, {}, ...args)
  }

  async evaluateWithOptions(appFunction: AutomatorCallable | string, options: EvaluateOptions = {}, ...args: any[]) {
    const sendOptions = options.timeout ? { timeout: options.timeout } : undefined
    const { result } = await this.send('App.callFunction', {
      functionDeclaration: appFunction.toString(),
      args,
    }, sendOptions)
    return result
  }

  /** 探测并读取 AppService JS 堆；明确不支持时返回原因，连接故障与无效响应继续抛出。 */
  async getAppServiceHeapUsage(options: AppServiceHeapUsageOptions = {}) {
    return await readAppServiceHeapUsage((method, params, sendOptions) => this.send(method, params, sendOptions), options)
  }

  async pageScrollTo(scrollTop: number) {
    await this.callWxMethod('pageScrollTo', {
      scrollTop,
      duration: 0,
    })
  }

  close(): Promise<void> {
    this.closing ??= (async () => {
      try {
        try {
          await withTimeout(this.send('App.exit'), CLOSE_STEP_TIMEOUT)
        }
        catch {
        }
        await sleep(1000)
        try {
          await withTimeout(this.send('Tool.close'), CLOSE_STEP_TIMEOUT)
        }
        catch {
        }
      }
      finally {
        await this.disconnect()
      }
    })().catch((error: unknown) => {
      this.closing = undefined
      throw error
    })
    return this.closing
  }

  async remote(auto = false) {
    const { qrCode } = await this.send('Tool.enableRemoteDebug', { auto })
    if (qrCode) {
      await printQrCode(await decodeQrCode(qrCode))
    }
    return new Promise<void>((resolve) => {
      this.connection.once('Tool.onRemoteDebugConnected', async () => {
        await sleep(1000)
        resolve()
      })
    })
  }

  disconnect(): Promise<void> {
    if (this.disconnecting) {
      return this.disconnecting
    }
    this.stopSubscriptions()
    this.disconnecting = Promise.resolve(this.connection.dispose()).catch((error: unknown) => {
      this.disconnecting = undefined
      throw error
    })
    return this.disconnecting
  }

  private stopSubscriptions = () => {
    this.structuredConsole.stop()
    this.cdp.stop()
    this.connection.off('App.CDPEvent', this.structuredConsole.receive)
    this.connection.off('App.logAdded', this.onLogAdded)
    this.connection.off('App.bindingCalled', this.onBindingCalled)
    this.connection.off('App.exceptionThrown', this.onExceptionThrown)
    this.connection.off('close', this.stopSubscriptions)
  }

  /** 等待已接收的结构化日志完成 Error 属性检查并发布。 */
  async flushConsole() {
    await this.structuredConsole.flush()
  }

  /** 启用 AppService 日志收集，可选转发 view layer（包括 WXS）日志。 */
  enableLog(timeout?: number, options: ConsoleLogOptions = {}): Promise<void> {
    const startedAt = Date.now()
    const remainingTimeout = () => timeout === undefined
      ? undefined
      : Math.max(0, timeout - (Date.now() - startedAt))
    if (this.logEnabling) {
      if (options.structured !== undefined && options.structured !== this.structuredLogs) {
        return Promise.reject(new Error('Cannot change console format while logging is being enabled'))
      }
      if (options.viewLayer !== undefined) {
        this.viewLayerConsoleEnabled = options.viewLayer
      }
      return options.viewLayer === true
        ? this.logEnabling.then(async () => {
            await this.enableViewLayerConsole(remainingTimeout())
          })
        : this.logEnabling
    }
    if (options.viewLayer !== undefined) {
      this.viewLayerConsoleEnabled = options.viewLayer
    }
    this.structuredLogs = options.structured ?? this.structuredLogs
    this.structuredConsole.enabled = this.structuredLogs
    this.logEnabled = false
    const request = async (method: string, params: Record<string, unknown> = {}) => {
      if (timeout === undefined) {
        return await this.send(method, params)
      }
      const remaining = timeout - (Date.now() - startedAt)
      if (remaining <= 0) {
        throw new Error(`Timed out enabling console logging within ${timeout}ms`)
      }
      return await this.send(method, params, { timeout: remaining })
    }
    this.logEnabling = (async () => {
      if (!this.structuredLogs) {
        await request('App.enableLog')
      }
      let cdpMethod = this.structuredLogs ? 'App.CDPEnable' : 'App.CDPCommand'
      try {
        if (this.structuredLogs) {
          // 显式建立原始事件通道，不依赖 CDPCommand 在部分 SDK 中的隐式订阅副作用。
          if (timeout === undefined) {
            await this.cdp.refresh()
          }
          else {
            const remaining = timeout - (Date.now() - startedAt)
            if (remaining <= 0) {
              throw new Error(`Timed out enabling console logging within ${timeout}ms`)
            }
            await this.cdp.refresh({ timeout: remaining })
          }
          cdpMethod = 'App.CDPCommand'
        }
        // 新版基础库通过 inspector 转发日志，必须主动启用 Runtime 域。
        await request('App.CDPCommand', { domain: 'Runtime', method: 'enable', params: {} })
      }
      catch (error) {
        // 旧版基础库直接包装 console，仅兼容原生协议明确返回的不支持响应。
        if (!(error instanceof Error) || error.message !== `appservice ${cdpMethod} unimplemented`) {
          throw error
        }
        if (this.structuredLogs) {
          this.structuredConsole.enabled = false
          await request('App.enableLog')
        }
      }
      this.logEnabled = true
      if (this.viewLayerConsoleEnabled) {
        await this.enableViewLayerConsole(remainingTimeout(), options.viewLayer === true)
      }
    })().finally(async () => {
      await this.flushConsole()
      this.logEnabling = undefined
    })
    return this.logEnabling
  }

  private async enableViewLayerConsole(timeout?: number, force = false): Promise<boolean> {
    this.viewLayerConsoleBridge ??= new ViewLayerConsoleBridge(
      (method, params, options) => this.send(method, params, options),
    )
    if (this.viewLayerConsoleEnabling) {
      const installed = await this.viewLayerConsoleEnabling
      return force ? await this.enableViewLayerConsole(timeout, true) : installed
    }
    const install = this.viewLayerConsoleBridge.install(timeout, force)
    this.viewLayerConsoleEnabling = install.finally(() => {
      this.viewLayerConsoleEnabling = undefined
    })
    return await this.viewLayerConsoleEnabling
  }

  override on(event: string | symbol, listener: (...args: any[]) => void): this {
    if (event === 'console' && !this.logEnabled) {
      this.enableLog().catch(() => {})
    }
    super.on(event, listener)
    return this
  }

  async exposeFunction(name: string, bindingFunction: AutomatorCallable) {
    if (this.appBindings.has(name)) {
      throw new Error(`Failed to expose function with name ${name}: already exists!`)
    }
    this.appBindings.set(name, bindingFunction)
    await this.send('App.addBinding', { name })
  }

  async checkVersion(timeout?: number) {
    const toolInfo = timeout === undefined
      ? await this.send('Tool.getInfo')
      : await this.send('Tool.getInfo', {}, { timeout })
    this.connection.configureToolInfo(toolInfo)
    const sdkVersion = toolInfo.SDKVersion
    if (typeof sdkVersion !== 'string' || !sdkVersion.trim()) {
      return
    }
    if (sdkVersion !== 'dev' && cmpVersion(sdkVersion, '2.7.3') < 0) {
      throw new Error(`SDKVersion is currently ${sdkVersion}, while automator(${pkg.version}) requires at least version 2.7.3`)
    }
  }

  /**
   * @description 等待原生协议返回真实页面标识和路径，避免返回半就绪自动化会话。
   */
  async waitForAppReady(timeout = APP_READY_TIMEOUT) {
    const startedAt = Date.now()
    let lastError: unknown

    while (Date.now() - startedAt < timeout) {
      const remainingTimeout = timeout - (Date.now() - startedAt)
      try {
        const page: unknown = await this.send('App.getCurrentPage', {}, {
          timeout: Math.min(APP_READY_PROBE_TIMEOUT, remainingTimeout),
        })
        if (page && typeof page === 'object'
          && 'pageId' in page && typeof page.pageId === 'number'
          && Number.isSafeInteger(page.pageId) && page.pageId >= 0
          && 'path' in page && typeof page.path === 'string' && page.path.trim()) {
          return
        }
        lastError = new Error('App.getCurrentPage returned no ready page with a valid pageId and path')
      }
      catch (error) {
        if (!isCurrentPageProtocolTimeout(error) && !isPageMetaMissingError(error) && !isCurrentFrameTimedOutError(error)) {
          throw error
        }
        lastError = error
      }
      const remainingAfterProbe = timeout - (Date.now() - startedAt)
      if (remainingAfterProbe > 0) {
        await sleep(Math.min(APP_READY_POLL_DELAY, remainingAfterProbe))
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error(`Timed out waiting App domain readiness after ${timeout}ms`)
  }

  async screenshot(options: IScreenshotOptions = {}) {
    const sendOptions = options.timeout ? { timeout: options.timeout } : undefined
    let lastError: unknown
    let data: string

    for (let attempt = 1; attempt <= SCREENSHOT_RETRIES; attempt += 1) {
      try {
        const result = await this.send('App.captureScreenshot', {}, sendOptions)
        data = result.data
        if (!options.path) {
          return data
        }
        await fs.writeFile(options.path, data, 'base64')
        return
      }
      catch (error) {
        lastError = error
        if (!isCaptureScreenshotRecoverableError(error) || attempt === SCREENSHOT_RETRIES) {
          throw error
        }
        await sleep(SCREENSHOT_RETRY_DELAY)
      }
    }

    throw lastError
  }

  async testAccounts() {
    return (await this.send('Tool.getTestAccounts')).accounts
  }

  /**
   * @description 获取开发者工具 Tool 域基础信息。
   */
  async toolInfo() {
    return await this.send('Tool.getInfo')
  }

  /**
   * @description 触发开发者工具执行一次项目编译。
   */
  async compile(options: IToolCompileOptions = {}) {
    return await this.send('Tool.compile', options)
  }

  /**
   * @description 清理开发者工具缓存。
   */
  async clearCache(options: IToolClearCacheOptions) {
    return await this.send('Tool.clearCache', options)
  }

  /**
   * @description 调用开发者工具 Tool 域协议方法。
   */
  async tool(method: string, params: Record<string, any> = {}) {
    return await this.send(`Tool.${method}`, params)
  }

  async stopAudits(options: IAuditsOptions = {}) {
    const result = await this.send('Tool.stopAudits')
    if (options.path) {
      await fs.writeFile(options.path, result.report, 'utf8')
    }
    return JSON.parse(result.data)
  }

  async getTicket() {
    return await this.send('Tool.getTicket')
  }

  async setTicket(ticket: string) {
    await this.send('Tool.setTicket', { ticket })
  }

  async refreshTicket() {
    await this.send('Tool.refreshTicket')
  }

  native() {
    if (!this.nativeIns) {
      this.nativeIns = new Native(this.connection)
    }
    return this.nativeIns
  }

  private async changeRoute(method: string, url?: string) {
    const currentPage = await this.resolveRouteContextPage()
    logChangeRouteDebug(`start method=${method} url=${url ?? '<none>'} current=${currentPage?.path ?? '<none>'}`)
    let routeCommandSent = false
    try {
      if (currentPage && isPluginPath(currentPage.path)) {
        await this.callPluginWxMethod(extractPluginId(currentPage.path), method, { url })
      }
      else {
        await this.callWxMethodWithTimeout(method, CHANGE_ROUTE_CALL_TIMEOUT, { url })
      }
      routeCommandSent = true
    }
    catch (error) {
      if (
        isCallWxMethodProtocolTimeout(error)
        || isOperationTimeoutError(error, CHANGE_ROUTE_CALL_TIMEOUT)
        || isPageMetaMissingError(error)
      ) {
        routeCommandSent = true
        logChangeRouteDebug(`call-timeout method=${method} url=${url ?? '<none>'}`)
      }
      else {
        throw error
      }
    }

    const expectedRoute = normalizeRoutePath(url)
    const expectedRouteQuery = parseRouteQuery(url)
    const startedAt = Date.now()
    let lastPage: Page | undefined
    let lastError: unknown

    while (Date.now() - startedAt <= CHANGE_ROUTE_READY_TIMEOUT) {
      try {
        const page = await this.readRoutePollingCurrentPage()
        lastPage = page
        logChangeRouteDebug(`poll method=${method} url=${url ?? '<none>'} current=${page?.path ?? '<none>'}`)
        if (matchesRouteChange({
          currentPath: page?.path,
          currentQuery: page?.query,
          previousPath: currentPage?.path,
          requestedUrl: url,
          expectedRoute,
          expectedQuery: expectedRouteQuery,
        })) {
          logChangeRouteDebug(`ready method=${method} url=${url ?? '<none>'} current=${page?.path ?? '<none>'}`)
          if (this.viewLayerConsoleEnabled) {
            await this.enableViewLayerConsole(undefined, true)
          }
          return page
        }
      }
      catch (error) {
        lastError = error
        logChangeRouteDebug(`poll-error method=${method} url=${url ?? '<none>'} error=${error instanceof Error ? error.message : String(error)}`)
      }

      try {
        const stack = await this.readRoutePollingPageStack()
        const stackTop = stack[stack.length - 1]
        if (stackTop) {
          lastPage = stackTop
          logChangeRouteDebug(`stack method=${method} url=${url ?? '<none>'} current=${stackTop.path}`)
          if (matchesRouteChange({
            currentPath: stackTop.path,
            currentQuery: stackTop.query,
            previousPath: currentPage?.path,
            requestedUrl: url,
            expectedRoute,
            expectedQuery: expectedRouteQuery,
          })) {
            logChangeRouteDebug(`stack-ready method=${method} url=${url ?? '<none>'} current=${stackTop.path}`)
            if (this.viewLayerConsoleEnabled) {
              await this.enableViewLayerConsole(undefined, true)
            }
            return stackTop
          }
        }
      }
      catch (error) {
        lastError = error
        logChangeRouteDebug(`stack-error method=${method} url=${url ?? '<none>'} error=${error instanceof Error ? error.message : String(error)}`)
        if (isOperationTimeoutError(error, CHANGE_ROUTE_CONTEXT_TIMEOUT) || isRoutePollingRecoverableError(error)) {
          await sleep(CHANGE_ROUTE_POLL_DELAY)
          continue
        }
      }
      await sleep(CHANGE_ROUTE_POLL_DELAY)
    }

    if (lastPage) {
      logChangeRouteDebug(`timeout method=${method} url=${url ?? '<none>'} current=${lastPage.path}`)
      throw new Error(`Timed out waiting route ${expectedRoute || '<current>'} after ${method}; current page: ${lastPage.path}`)
    }

    logChangeRouteDebug(`timeout method=${method} url=${url ?? '<none>'} current=<none> error=${lastError instanceof Error ? lastError.message : String(lastError)}`)
    if (isRoutePollingRecoverableError(lastError)) {
      if (routeCommandSent && expectedRoute) {
        if (this.viewLayerConsoleEnabled) {
          await this.enableViewLayerConsole(undefined, true)
        }
        return this.createPageFromPayload({
          pageId: 1,
          path: `/${expectedRoute}`,
          query: expectedRouteQuery,
        })
      }
      throw new Error(`Timed out waiting route ${expectedRoute || '<current>'} after ${method}; last recoverable error: ${lastError instanceof Error ? lastError.message : String(lastError)}`)
    }
    throw lastError instanceof Error
      ? lastError
      : new Error(`Timed out waiting route ${expectedRoute || '<current>'} after ${method}`)
  }

  private async resolveRouteContextPage() {
    const currentPageTask = this.currentPage({
      appFunctionFallback: false,
      retries: 1,
      timeout: CHANGE_ROUTE_POLL_PROTOCOL_TIMEOUT,
    })
      .catch((error) => {
        if (isRoutePollingRecoverableError(error)) {
          return undefined
        }
        throw error
      })
    const timeoutTask = sleep(CHANGE_ROUTE_CONTEXT_TIMEOUT).then(() => undefined)

    try {
      return await Promise.race([currentPageTask, timeoutTask])
    }
    finally {
      void currentPageTask.catch(() => {})
    }
  }

  private async readRoutePollingCurrentPage() {
    const page = await this.send('App.getCurrentPage', {}, {
      timeout: CHANGE_ROUTE_POLL_PROTOCOL_TIMEOUT,
    }) as ProtocolPagePayload
    return this.createPageFromPayload(page)
  }

  private async readRoutePollingPageStack() {
    try {
      const { pageStack } = await this.send('App.getPageStack', {}, {
        timeout: CHANGE_ROUTE_POLL_PROTOCOL_TIMEOUT,
      }) as { pageStack: ProtocolPagePayload[] }
      return this.createPagesFromPayloads(pageStack)
    }
    catch (error) {
      if (!isPageStackProtocolTimeout(error) && !isPageMetaMissingError(error)) {
        throw error
      }
      throw error
    }
  }

  private createPageFromPayload(page: ProtocolPagePayload, fallbackId = 1) {
    const protocolId = page.pageId ?? page.__wxWebviewId__ ?? page.__webviewId__
    return Page.create(this.connection, {
      id: resolvePagePayloadId(page, fallbackId),
      hasStableIdentity: typeof protocolId === 'number' && Number.isSafeInteger(protocolId) && protocolId >= 0,
      path: resolvePagePayloadPath(page),
      query: page.query ?? page.options ?? {},
    }, this.pageMap)
  }

  private createPagesFromPayloads(pageStack: ProtocolPagePayload[]) {
    return pageStack.map((page, index) => this.createPageFromPayload(page, index + 1))
  }

  private async readAppFunctionPageStack(
    timeout = CHANGE_ROUTE_APP_FUNCTION_TIMEOUT,
    retries = CHANGE_ROUTE_APP_FUNCTION_RETRIES,
  ) {
    let lastError: unknown
    for (let attempt = 1; attempt <= retries; attempt += 1) {
      try {
        const { result } = await this.send('App.callFunction', {
          functionDeclaration: `function () {
            var pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
            return pages.map(function (page) {
              return {
                pageId: page.pageId || page.__wxWebviewId__ || page.__webviewId__,
                path: page.path || page.route || page.__route__ || '',
                query: page.query || page.options || {}
              };
            });
          }`,
          args: [],
        }, {
          timeout,
        }) as { result: ProtocolPagePayload[] }
        return this.createPagesFromPayloads(Array.isArray(result) ? result : [])
      }
      catch (error) {
        lastError = error
        if (!isCallFunctionProtocolTimeout(error) || attempt >= retries) {
          throw error
        }
        await sleep(CHANGE_ROUTE_APP_FUNCTION_RETRY_DELAY)
      }
    }
    throw lastError
  }

  /** 返回当前连接共享的 CDP 调试入口。 */
  CDP() {
    return this.cdp.session
  }

  /** 发送原始自动化协议，沿用连接的请求超时及清理契约。 */
  async send(method: string, params: Record<string, any> = {}, options?: { timeout?: number }) {
    return options
      ? await this.connection.send(method, params, options)
      : await this.connection.send(method, params)
  }

  private onLogAdded = (payload: any) => {
    if (payload?.source === 'webview' && !this.viewLayerConsoleEnabled) {
      return
    }
    if (this.structuredConsole.enabled && payload?.source !== 'webview') {
      return
    }
    this.emit('console', this.viewLayerConsoleEnabled && payload?.source !== 'webview'
      ? { ...payload, source: 'appservice' }
      : payload)
  }

  private onBindingCalled = (payload: {
    name: string
    args: any[]
  }) => {
    const binding = this.appBindings.get(payload.name)
    if (!binding) {
      return
    }
    try {
      binding(...payload.args)
    }
    catch {
    }
  }

  private onExceptionThrown = (payload: any) => {
    this.emit('exception', payload)
  }
}
