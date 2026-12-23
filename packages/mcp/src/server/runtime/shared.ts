import type {
  DevtoolsRuntimeHooks,
  DevtoolsRuntimeSessionOptions,
} from '@weapp-vite/devtools-runtime'
/* eslint-disable ts/no-use-before-define */
import type { WechatDevtoolsSelectionOptions } from 'weapp-ide-cli'
import { Buffer } from 'node:buffer'
import {
  acquireSharedMiniProgram,
  closeOwnedSharedMiniProgram,
  closeSharedMiniProgram,
  hasSharedMiniProgram,
  releaseSharedMiniProgram,
  releaseSharedMiniProgramByKey,
  resolveDevtoolsProjectPath,
  resolveDevtoolsWorkspacePath,
  resolveSharedMiniProgramSessionKey,
  retainSharedMiniProgram,
  toDevtoolsSerializableValue,
  withRuntimeLease,
} from '@weapp-vite/devtools-runtime'
import { z } from 'zod'

export interface MiniProgramElement {
  tagName?: string
  $?: (selector: string) => Promise<MiniProgramElement | null>
  $$?: (selector: string) => Promise<MiniProgramElement[]>
  tap: () => Promise<void>
}
export interface MiniProgramPage {
  path: string
  query?: unknown
  $: (selector: string, options?: MiniProgramPageQueryOptions) => Promise<MiniProgramElement | null>
  $$?: (selector: string, options?: MiniProgramPageQueryOptions) => Promise<MiniProgramElement[]>
  data: (path?: string) => Promise<unknown>
  size: () => Promise<unknown>
  scrollTop: () => Promise<unknown>
  waitFor: (milliseconds: number) => Promise<void>
}
export interface MiniProgramPageQueryOptions {
  fallback?: boolean
}
export interface MiniProgramLike {
  on: (name: 'console' | 'exception', handler: (payload: unknown) => void) => void
  off?: (name: 'console' | 'exception', handler: (payload: unknown) => void) => void
  currentPage: () => Promise<MiniProgramPage>
  systemInfo: () => Promise<unknown>
  pageStack: () => Promise<MiniProgramPage[]>
  navigateTo: (url: string) => Promise<MiniProgramPage>
  redirectTo: (url: string) => Promise<MiniProgramPage>
  reLaunch: (url: string) => Promise<MiniProgramPage>
  switchTab: (url: string) => Promise<MiniProgramPage>
  navigateBack: () => Promise<MiniProgramPage>
  screenshot: (options?: { timeout?: number }) => Promise<string | Uint8Array | undefined>
  callWxMethod: (method: string, ...args: unknown[]) => Promise<unknown>
}
export interface RuntimeConnectionInput extends WechatDevtoolsSelectionOptions {
  cliPath?: string
  installationId?: string
  runtimeProvider?: 'devtools' | 'headless'
  projectPath: string
  timeout?: number
  port?: number
  preferOpenedSession?: boolean
  preserveProjectRoot?: boolean
  sessionId?: string
}
export interface RuntimeToolOptions {
  manager?: RuntimeSessionManager
  workspaceRoot: string
  runtimeHooks?: DevtoolsRuntimeHooks
}
export const DEFAULT_SCREENSHOT_TIMEOUT = 60_000
const SCREENSHOT_RETRY_DELAY = 500
export interface RuntimeConsoleLogEntry {
  level: string
  message: string
  timestamp: number
  raw: unknown
  projectPath?: string
  sessionKey?: string
  sequence?: number
}
interface AttachedSession {
  miniProgram: MiniProgramLike
  input: RuntimeConnectionInput
  released?: boolean
  onConsole: (payload: unknown) => void
  onException: (payload: unknown) => void
  currentPage?: MiniProgramPage
}
export const connectionSchema = z.object({
  cliPath: z.string().trim().min(1).optional(),
  devtoolsChannel: z.enum(['stable', 'rc', 'nightly']).optional(),
  devtoolsVersion: z.string().regex(/^\d+(?:\.\d+){2,}$/).optional(),
  requireOfficialLatest: z.boolean().optional(),
  projectPath: z.string().trim().min(1).describe('小程序项目路径；支持 workspaceRoot 相对路径'),
  timeout: z.number().int().positive().optional(),
  port: z.number().int().positive().max(65535).optional(),
  preferOpenedSession: z.boolean().optional(),
  preserveProjectRoot: z.boolean().optional(),
  sessionId: z.string().trim().min(1).optional(),
})
export const connectionInputSchema = {
  cliPath: z.string().trim().min(1).optional(),
  devtoolsChannel: z.enum(['stable', 'rc', 'nightly']).optional(),
  devtoolsVersion: z.string().regex(/^\d+(?:\.\d+){2,}$/).optional(),
  requireOfficialLatest: z.boolean().optional(),
  projectPath: z.string().trim().min(1).describe('小程序项目路径；支持 workspaceRoot 相对路径'),
  timeout: z.number().int().positive().optional(),
  port: z.number().int().positive().max(65535).optional(),
  preferOpenedSession: z.boolean().optional(),
  preserveProjectRoot: z.boolean().optional(),
  sessionId: z.string().trim().min(1).optional(),
}
export class RuntimeSessionManager {
  private readonly resolvedInputs = new Map<string, Promise<DevtoolsRuntimeSessionOptions>>()
  private readonly resolvedSessionKeys = new Map<string, string>()
  private readonly logs: RuntimeConsoleLogEntry[] = []
  private readonly attachedSessions = new Map<string, AttachedSession>()
  private readonly maxLogs = 1000
  private logSequence = 0
  private readonly ownedSessions = new Map<string, { input: RuntimeConnectionInput, miniProgram: MiniProgramLike }>()
  constructor(
    private readonly workspaceRoot: string,
    private readonly runtimeHooks: DevtoolsRuntimeHooks = createUnavailableRuntimeHooks(),
  ) {
  }

  async close(input: RuntimeConnectionInput) {
    input = await this.resolveInput(input)
    const projectPath = this.resolveProjectPath(input.projectPath)
    const sessionKey = this.resolveSessionKey(projectPath, input)
    await withRuntimeLease(projectPath, async () => {
      await this.detach(sessionKey)
      await closeSharedMiniProgram(projectPath, input.sessionId || input.port, input)
    })
  }

  clearLogs() {
    this.logs.length = 0
  }

  getLogs(projectPath?: string, afterSequence = 0) {
    return this.logs.filter(entry => (!projectPath || entry.projectPath === this.resolveProjectPath(projectPath)) && (entry.sequence ?? 0) > afterSequence)
  }

  getLogCursor() {
    return this.logSequence
  }

  async prepareProject(projectPath: string, signal: AbortSignal) {
    const options = await this.resolveInput({ projectPath })
    await this.runtimeHooks.prepareProject?.(projectPath, signal, options)
  }

  fork(workspaceRoot = this.workspaceRoot) {
    return new RuntimeSessionManager(workspaceRoot, this.runtimeHooks)
  }

  async dispose() {
    const detached = await Promise.allSettled([...this.attachedSessions.keys()].map(key => this.detach(key)))
    const closed = await Promise.allSettled([...this.ownedSessions].map(async ([key, { input, miniProgram }]) => {
      await closeOwnedSharedMiniProgram(input, miniProgram)
      this.ownedSessions.delete(key)
    }))
    const errors = [...detached, ...closed].filter(result => result.status === 'rejected').map(result => result.reason)
    if (errors.length) {
      throw new AggregateError(errors, 'Runtime session manager cleanup failed')
    }
  }

  resolveProjectPath(projectPath: string) {
    return resolveDevtoolsProjectPath(this.workspaceRoot, projectPath)
  }

  resolveWorkspacePath(filePath: string) {
    return resolveDevtoolsWorkspacePath(this.workspaceRoot, filePath)
  }

  async withMiniProgram<T>(
    input: RuntimeConnectionInput,
    runner: (miniProgram: MiniProgramLike) => Promise<T>,
  ): Promise<T> {
    input = await this.resolveInput(input)
    const projectPath = this.resolveProjectPath(input.projectPath)
    return withRuntimeLease(projectPath, async () => {
      const existed = hasSharedMiniProgram({ ...input, projectPath })
      const miniProgram = await acquireSharedMiniProgram(this.runtimeHooks, {
        ...input,
        port: input.port,
        projectPath,
        sessionId: input.sessionId,
        timeout: input.timeout,
        preferOpenedSession: input.preferOpenedSession,
        preserveProjectRoot: input.preserveProjectRoot ?? true,
        sharedSession: true,
      })
      const sessionKey = this.resolveSessionKey(projectPath, input)
      if (!existed) {
        this.ownedSessions.set(sessionKey, { input: { ...input, projectPath }, miniProgram })
      }
      let failure: unknown
      let failed = false
      let result!: T
      try {
        await this.attach(sessionKey, miniProgram, { ...input, projectPath })
        result = await runner(miniProgram)
      }
      catch (error) {
        failed = true
        failure = error
      }
      try {
        await releaseSharedMiniProgram(projectPath, input.sessionId || input.port, input)
      }
      catch (cleanupError) {
        if (failed) {
          throw new AggregateError([failure, cleanupError], 'Runtime operation and shared reference release failed', { cause: failure })
        }
        throw cleanupError
      }
      if (failed) {
        throw failure
      }
      return result
    })
  }

  async withPage<T>(
    input: RuntimeConnectionInput,
    runner: (page: MiniProgramPage, miniProgram: MiniProgramLike) => Promise<T>,
  ): Promise<T> {
    input = await this.resolveInput(input)
    const projectPath = this.resolveProjectPath(input.projectPath)
    const sessionKey = this.resolveSessionKey(projectPath, input)
    return await this.withMiniProgram(input, async (miniProgram) => {
      const page = await this.resolveCurrentPage(sessionKey, miniProgram)
      if (!page) {
        throw new Error('当前没有活动页面，请先调用 weapp_devtools_connect 确认 DevTools 会话。')
      }
      return await runner(page, miniProgram)
    })
  }

  rememberPage(input: RuntimeConnectionInput, page: MiniProgramPage | null | undefined) {
    if (!page) {
      return
    }
    const projectPath = this.resolveProjectPath(input.projectPath)
    const sessionKey = this.resolveSessionKey(projectPath, input)
    this.attachedSessions.get(sessionKey)!.currentPage = page
  }

  private selectionKey(input: RuntimeConnectionInput) {
    return JSON.stringify([resolveSharedMiniProgramSessionKey(input), input.devtoolsChannel ?? null, input.devtoolsVersion ?? null, input.requireOfficialLatest ?? false])
  }

  private async resolveInput(input: RuntimeConnectionInput) {
    const options = { ...input, projectPath: this.resolveProjectPath(input.projectPath) }
    const key = this.selectionKey(options)
    let resolution = this.resolvedInputs.get(key)
    if (!resolution) {
      resolution = this.runtimeHooks.resolveSessionOptions?.(options) ?? Promise.resolve(options)
      this.resolvedInputs.set(key, resolution)
    }
    try {
      const resolved = await resolution
      this.resolvedSessionKeys.set(key, resolveSharedMiniProgramSessionKey(resolved))
      return { ...resolved, ...input, projectPath: options.projectPath, cliPath: resolved.cliPath, installationId: resolved.installationId }
    }
    catch (error) {
      this.resolvedInputs.delete(key)
      throw error
    }
  }

  private resolveSessionKey(projectPath: string, input: RuntimeConnectionInput) {
    const key = this.selectionKey({ ...input, projectPath })
    return input.installationId ? resolveSharedMiniProgramSessionKey({ ...input, projectPath }) : this.resolvedSessionKeys.get(key) ?? key
  }

  private async attach(sessionKey: string, miniProgram: MiniProgramLike, input: RuntimeConnectionInput) {
    const { projectPath } = input
    const existing = this.attachedSessions.get(sessionKey)
    if (existing?.miniProgram === miniProgram) {
      return
    }
    await this.detach(sessionKey)
    retainSharedMiniProgram(sessionKey)
    const onConsole = (payload: unknown) => {
      this.pushLog({ ...normalizeConsoleEvent(payload), projectPath, sessionKey })
    }
    const onException = (payload: unknown) => {
      this.pushLog({ ...normalizeExceptionEvent(payload), projectPath, sessionKey })
    }
    miniProgram.on('console', onConsole)
    miniProgram.on('exception', onException)
    this.attachedSessions.set(sessionKey, {
      miniProgram,
      input,
      onConsole,
      onException,
    })
  }

  private async resolveCurrentPage(sessionKey: string, miniProgram: MiniProgramLike) {
    try {
      const page = await miniProgram.currentPage()
      this.attachedSessions.get(sessionKey)!.currentPage = page
      return page
    }
    catch (error) {
      const cachedPage = this.attachedSessions.get(sessionKey)?.currentPage
      if (cachedPage && isCurrentPageRecoverableError(error)) {
        return cachedPage
      }
      throw error
    }
  }

  private async detach(projectPath: string) {
    const attached = this.attachedSessions.get(projectPath)
    if (!attached) {
      return
    }
    if (typeof attached.miniProgram.off === 'function') {
      attached.miniProgram.off('console', attached.onConsole)
      attached.miniProgram.off('exception', attached.onException)
    }
    if (attached.released) {
      await closeOwnedSharedMiniProgram(attached.input, attached.miniProgram)
    }
    else {
      attached.released = true
      await releaseSharedMiniProgramByKey(projectPath)
    }
    this.attachedSessions.delete(projectPath)
  }

  private pushLog(entry: RuntimeConsoleLogEntry) {
    this.logs.push({ ...entry, sequence: ++this.logSequence })
    while (this.logs.length > this.maxLogs) {
      this.logs.shift()
    }
  }
}
export function buildUrl(pagePath: string, query?: Record<string, string>) {
  const normalizedPath = pagePath.startsWith('/') ? pagePath : `/${pagePath}`
  if (!query || Object.keys(query).length === 0) {
    return normalizedPath
  }
  const search = new URLSearchParams(query).toString()
  if (!search) {
    return normalizedPath
  }
  return `${normalizedPath}${normalizedPath.includes('?') ? '&' : '?'}${search}`
}
function sleep(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}
function isCaptureScreenshotProtocolTimeout(error: unknown) {
  return error instanceof Error
    && 'code' in error
    && error.code === 'DEVTOOLS_PROTOCOL_TIMEOUT'
    && 'method' in error
    && error.method === 'App.captureScreenshot'
}
function isCurrentPageRecoverableError(error: unknown) {
  if (!(error instanceof Error)) {
    return false
  }
  if ('code' in error && error.code === 'DEVTOOLS_PROTOCOL_TIMEOUT' && 'method' in error) {
    return error.method === 'App.getCurrentPage'
      || error.method === 'App.getPageStack'
      || error.method === 'App.callFunction'
  }
  return error.message.includes('page is not on top of page stack')
}
export async function captureMiniProgramScreenshot(
  miniProgram: MiniProgramLike,
  timeout = DEFAULT_SCREENSHOT_TIMEOUT,
) {
  let lastError: unknown
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const screenshot = await miniProgram.screenshot({ timeout })
      if (screenshot == null) {
        throw new Error('DevTools screenshot returned no data.')
      }
      const buffer = typeof screenshot === 'string'
        ? Buffer.from(screenshot.replace(/^data:image\/[^;]+;base64,/i, '').trim(), 'base64')
        : Buffer.from(screenshot)
      if (buffer.byteLength === 0) {
        throw new Error('DevTools screenshot returned empty data.')
      }
      return buffer
    }
    catch (error) {
      lastError = error
      if (!isCaptureScreenshotProtocolTimeout(error) || attempt === 2) {
        throw error
      }
      await miniProgram.currentPage().catch(() => undefined)
      await sleep(SCREENSHOT_RETRY_DELAY)
    }
  }
  throw lastError
}
export function parseSelectorWithIndex(selector: string) {
  const match = selector.match(/^(.+?)\[index=(\d+)\]$/)
  if (!match?.[1] || !match[2]) {
    return {
      selector,
      index: undefined,
    }
  }
  return {
    selector: match[1],
    index: Number.parseInt(match[2], 10),
  }
}
export async function resolveElement(
  page: MiniProgramPage,
  selectorInput: string,
  innerSelector?: string,
  queryOptions?: MiniProgramPageQueryOptions,
): Promise<MiniProgramElement> {
  const { selector, index } = parseSelectorWithIndex(selectorInput)
  let element: MiniProgramElement | undefined | null
  if (index === undefined) {
    element = await page.$(selector, queryOptions) as MiniProgramElement | null
  }
  else {
    const elements = await queryElements(page, selector, queryOptions)
    if (index < 0 || index >= elements.length) {
      throw new Error(`选择器 "${selector}" 的 index=${index} 超出范围，当前匹配 ${elements.length} 个元素。`)
    }
    element = elements[index]
  }
  if (!element) {
    throw new Error(`未找到元素: ${selectorInput}`)
  }
  if (!innerSelector) {
    return element
  }
  const inner = await callOptionalMethod<MiniProgramElement | null>(element, '$', innerSelector)
  if (!inner) {
    throw new Error(`在元素 "${selectorInput}" 内未找到元素: ${innerSelector}`)
  }
  return inner
}
export async function queryElements(
  page: MiniProgramPage,
  selectorInput: string,
  queryOptions?: MiniProgramPageQueryOptions,
) {
  const { selector, index } = parseSelectorWithIndex(selectorInput)
  const elements = await callOptionalMethod<MiniProgramElement[]>(page, '$$', selector, queryOptions)
  if (!Array.isArray(elements)) {
    return []
  }
  if (index === undefined) {
    return elements
  }
  if (index < 0 || index >= elements.length) {
    throw new Error(`选择器 "${selector}" 的 index=${index} 超出范围，当前匹配 ${elements.length} 个元素。`)
  }
  return [elements[index]!]
}
export async function summarizeElement(element: MiniProgramElement, withWxml = false) {
  const [text, value, size, offset, scrollWidth, scrollHeight, markup] = await Promise.all([
    callMaybe(element, 'text'),
    callMaybe(element, 'value'),
    callMaybe(element, 'size'),
    callMaybe(element, 'offset'),
    callMaybe(element, 'scrollWidth'),
    callMaybe(element, 'scrollHeight'),
    withWxml ? readElementMarkup(element).catch(() => null) : Promise.resolve(null),
  ])
  return compactObject({
    tagName: readProperty(element, 'tagName'),
    text,
    value,
    size,
    offset,
    scrollWidth,
    scrollHeight,
    outerWxml: withWxml && markup?.type === 'outerWxml' ? markup.wxml : null,
    wxml: withWxml && markup?.type !== 'outerWxml' ? markup?.wxml ?? null : undefined,
    wxmlType: withWxml ? markup?.type ?? null : undefined,
  })
}
export async function readElementMarkup(element: MiniProgramElement, outer = false) {
  if (outer) {
    const outerWxml = await callMaybe(element, 'outerWxml')
    if (typeof outerWxml === 'string') {
      return {
        type: 'outerWxml' as const,
        wxml: outerWxml,
      }
    }
  }
  const wxml = await callRequiredMethod<unknown>(element, 'wxml')
  return {
    type: outer ? 'wxml-fallback' as const : 'wxml' as const,
    wxml: typeof wxml === 'string' ? wxml : String(wxml ?? ''),
  }
}
export function toSerializableValue(value: unknown): unknown {
  return toDevtoolsSerializableValue(value)
}
export async function callRequiredMethod<TResult>(
  target: unknown,
  methodName: string,
  ...args: unknown[]
): Promise<TResult> {
  const method = readProperty(target, methodName)
  if (typeof method !== 'function') {
    throw new TypeError(`当前对象不支持 ${methodName} 方法。`)
  }
  return await method.apply(target, args) as TResult
}
export async function callOptionalMethod<TResult>(
  target: unknown,
  methodName: string,
  ...args: unknown[]
): Promise<TResult | undefined> {
  const method = readProperty(target, methodName)
  if (typeof method !== 'function') {
    return undefined
  }
  return await method.apply(target, args) as TResult
}
export async function callMaybe(target: unknown, methodName: string, ...args: unknown[]) {
  try {
    return await callOptionalMethod(target, methodName, ...args)
  }
  catch {
    return undefined
  }
}
export function compactObject<T extends Record<string, unknown>>(input: T) {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined))
}
export function readProperty(target: unknown, key: string): unknown {
  if (!target || typeof target !== 'object') {
    return undefined
  }
  return (target as Record<string, unknown>)[key]
}
function normalizeConsoleEvent(payload: unknown): RuntimeConsoleLogEntry {
  const record = toRecord(payload)
  return {
    level: normalizeLogLevel(record.type ?? record.level ?? record.method),
    message: resolveLogMessage(record, payload),
    timestamp: Date.now(),
    raw: toSerializableValue(payload),
  }
}
function normalizeExceptionEvent(payload: unknown): RuntimeConsoleLogEntry {
  const record = toRecord(payload)
  const error = toRecord(record.error)
  const message = [
    typeof error.message === 'string' ? error.message : undefined,
    typeof record.message === 'string' ? record.message : undefined,
    typeof error.stack === 'string' ? error.stack : undefined,
    typeof record.stack === 'string' ? record.stack : undefined,
  ].filter(Boolean).join('\n')
  return {
    level: 'error',
    message: message || JSON.stringify(toSerializableValue(payload)),
    timestamp: Date.now(),
    raw: toSerializableValue(payload),
  }
}
function normalizeLogLevel(value: unknown) {
  const normalized = String(value ?? 'log').toLowerCase()
  if (normalized === 'warning') {
    return 'warn'
  }
  if (['debug', 'log', 'info', 'warn', 'error'].includes(normalized)) {
    return normalized
  }
  return 'log'
}
function resolveLogMessage(record: Record<string, unknown>, payload: unknown) {
  if (typeof record.text === 'string' && record.text) {
    return record.text
  }
  if (typeof record.message === 'string' && record.message) {
    return record.message
  }
  if (Array.isArray(record.args)) {
    return record.args.map(formatLogArgument).join(' ')
  }
  if (typeof payload === 'string') {
    return payload
  }
  return JSON.stringify(toSerializableValue(payload))
}
function formatLogArgument(value: unknown) {
  const record = toRecord(value)
  if (record.value !== undefined) {
    return typeof record.value === 'string' ? record.value : JSON.stringify(toSerializableValue(record.value))
  }
  if (typeof record.description === 'string') {
    return record.description
  }
  return typeof value === 'string' ? value : JSON.stringify(toSerializableValue(value))
}
function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}
function createUnavailableRuntimeHooks(): DevtoolsRuntimeHooks {
  return {
    async connectMiniProgram() {
      throw new Error('未配置 DevTools runtime hooks。请通过 createWeappViteMcpServer({ runtimeHooks }) 注入 automator 连接能力。')
    },
  }
}
