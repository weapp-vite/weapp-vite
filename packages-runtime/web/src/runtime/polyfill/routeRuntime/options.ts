import type { NavigationBarConfig } from '../../../compiler/wxml'
import type { ComponentOptions, ComponentPublicInstance } from '../../component'
import type { WeappComponentInstance } from '../../component/elementTypes'
import type { PageResizeEvent } from '../../component/types'
import type { TemplateRenderer } from '../../template'
import type { MiniProgramAsyncOptions, MiniProgramBaseResult } from '../types'
import { WEVU_RESOLVE_PUBLIC_INSTANCE_METHOD } from '@weapp-core/constants'

export interface RegisterMeta {
  id: string
  template?: TemplateRenderer
  style?: string
  navigationBar?: NavigationBarConfig
}

export interface PageHooks {
  onLoad?: (this: ComponentPublicInstance, query: Record<string, string>) => void
  onReady?: (this: ComponentPublicInstance) => void
  onShow?: (this: ComponentPublicInstance) => void
  onHide?: (this: ComponentPublicInstance) => void
  onUnload?: (this: ComponentPublicInstance) => void
  onResize?: (this: ComponentPublicInstance, event: PageResizeEvent) => void
}

export interface PageRecord {
  tag: string
  hooks: PageHooks
  instances: Set<ComponentPublicInstance>
  navigationBar?: NavigationBarConfig
}

export interface ComponentRecord {
  tag: string
}

export interface PageStackEntry {
  id: string
  query: Record<string, string>
  active: boolean
  element?: HTMLElement & WeappComponentInstance
  instance?: ComponentPublicInstance
  scrollTop?: number
  destroyed?: boolean
  ready?: boolean
  routeEventId?: string
  onRouteMounted?: () => void
  onRouteReady?: () => void
}

export interface RouteMeta {
  id: string
  query: Record<string, string>
  entry: PageStackEntry
}

interface AppLifecycleHooks {
  onLaunch?: (this: AppRuntime, options: AppLaunchOptions) => void
  onShow?: (this: AppRuntime, options: AppLaunchOptions) => void
  onHide?: (this: AppRuntime, options: AppHideOptions) => void
}

export type AppRuntime = Record<string, unknown> & Partial<AppLifecycleHooks> & {
  globalData?: Record<string, unknown>
}

export interface AppLaunchOptions {
  path: string
  scene: number
  query: Record<string, string>
  referrerInfo: Record<string, unknown>
}

export interface AppHideOptions {
  reason: 0 | 1 | 2 | 3
}

export type AppHideCallback = (options: AppHideOptions) => void
export type AppShowCallback = (options: AppLaunchOptions) => void

export interface RouteOptions extends MiniProgramAsyncOptions<MiniProgramBaseResult> {
  url: string
}

export interface NavigateBackOptions extends MiniProgramAsyncOptions<MiniProgramBaseResult> {
  delta?: number
}

type MethodHandler = (this: ComponentPublicInstance, ...args: unknown[]) => unknown

export type PageRawOptions = ComponentOptions & PageHooks & Record<string, unknown>
export type ComponentRawOptions = ComponentOptions & Record<string, unknown>

const PAGE_LIFECYCLE_KEYS = new Set(['onLoad', 'onReady', 'onShow', 'onHide', 'onUnload'])
const RESERVED_PAGE_METHOD_KEYS = new Set([
  'data',
  'methods',
  'lifetimes',
  'properties',
  'behaviors',
  'options',
  'observers',
  'mixins',
  ...PAGE_LIFECYCLE_KEYS,
])
const RESERVED_COMPONENT_METHOD_KEYS = new Set([
  'data',
  'methods',
  'lifetimes',
  'pageLifetimes',
  'properties',
  'behaviors',
  'options',
  'observers',
  'mixins',
])

function cloneLifetimes(source: NonNullable<ComponentOptions['lifetimes']>): ComponentOptions['lifetimes'] {
  return {
    ...source,
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isMethodHandler(value: unknown): value is MethodHandler {
  return typeof value === 'function'
}

function normalizeMethodBag(
  source: Record<string, unknown> | undefined,
  reserved: Set<string>,
) {
  const methods: Record<string, MethodHandler> = {}
  const sourceMethods = isRecord(source?.methods) ? source?.methods : undefined

  if (sourceMethods) {
    for (const [key, value] of Object.entries(sourceMethods)) {
      if (isMethodHandler(value)) {
        methods[key] = value
      }
    }
  }

  if (source) {
    for (const [key, value] of Object.entries(source)) {
      if (reserved.has(key)) {
        continue
      }
      if (isMethodHandler(value) && methods[key] === undefined) {
        methods[key] = value
      }
    }
  }
  return methods
}

export function normalizePageOptions(raw: PageRawOptions | undefined): { component: ComponentOptions, hooks: PageHooks } {
  const component = { ...(raw ?? {}) } as ComponentOptions
  component.methods = normalizeMethodBag(raw as Record<string, unknown> | undefined, RESERVED_PAGE_METHOD_KEYS) as ComponentOptions['methods']
  if (raw?.lifetimes) {
    component.lifetimes = cloneLifetimes(raw.lifetimes)
  }
  const hooks: PageHooks = {}
  if (typeof raw?.onLoad === 'function') {
    hooks.onLoad = raw.onLoad as PageHooks['onLoad']
  }
  if (typeof raw?.onReady === 'function') {
    hooks.onReady = raw.onReady as PageHooks['onReady']
  }
  if (typeof raw?.onShow === 'function') {
    hooks.onShow = raw.onShow as PageHooks['onShow']
  }
  if (typeof raw?.onHide === 'function') {
    hooks.onHide = raw.onHide as PageHooks['onHide']
  }
  if (typeof raw?.onUnload === 'function') {
    hooks.onUnload = raw.onUnload as PageHooks['onUnload']
  }
  const onResize = typeof raw?.onResize === 'function' ? raw.onResize : raw?.methods?.onResize
  // Wevu 生成的 resize 已转发页面钩子；普通组件的同名生命周期独立执行。
  const forwardedResize = typeof raw?.pageLifetimes?.resize === 'function'
    && typeof raw.methods?.[WEVU_RESOLVE_PUBLIC_INSTANCE_METHOD] === 'function'
  if (typeof onResize === 'function' && !forwardedResize) {
    hooks.onResize = onResize
  }
  return { component, hooks }
}

export function normalizeComponentOptions(raw: ComponentRawOptions | undefined): ComponentOptions {
  const component = { ...(raw ?? {}) } as ComponentOptions
  component.methods = normalizeMethodBag(raw as Record<string, unknown> | undefined, RESERVED_COMPONENT_METHOD_KEYS) as ComponentOptions['methods']
  if (raw?.lifetimes) {
    component.lifetimes = cloneLifetimes(raw.lifetimes)
  }
  return component
}
