import type { MaybeRefOrGetter } from 'wevu/internal-reactivity'
import type { CanvasBudgetOptions, CanvasBudgetUsage } from './platform/budget'
import type { EChartsEngine, EChartsLoadingOptions, EChartsOption, EChartsProps, ZRenderSetup } from './types'
import { inject, provide } from 'wevu'
import { defaultEngine } from './default-engine'
import { createCanvasBudget } from './platform/budget'

export type { CanvasBudgetOptions, CanvasBudgetUsage } from './platform/budget'

const ECHARTS_KEY = Symbol.for('@wevu/echarts/instance')
const BUDGET_KEY = Symbol.for('@wevu/echarts/canvas-budget')
const ZRENDER_KEY = Symbol.for('@wevu/echarts/zrender')
const THEME_KEY = Symbol.for('@wevu/echarts/theme')
const OPTION_KEY = Symbol.for('@wevu/echarts/option')
const NAMED_OPTIONS_KEY = Symbol.for('@wevu/echarts/named-options')
type NamedOptions = Record<string, MaybeRefOrGetter<EChartsOption>>
const INIT_OPTIONS_KEY = Symbol.for('@wevu/echarts/init-options')
const UPDATE_OPTIONS_KEY = Symbol.for('@wevu/echarts/update-options')
const LOADING_OPTIONS_KEY = Symbol.for('@wevu/echarts/loading-options')

/** 限制当前作用域内同时存活的图表，返回可按需读取的实时用量。 */
export function provideEChartsCanvasBudget(options: CanvasBudgetOptions): CanvasBudgetUsage {
  const budget = createCanvasBudget(options)
  provide(BUDGET_KEY, budget)
  return budget.usage
}

export function provideECharts(value: EChartsEngine): void {
  provide(ECHARTS_KEY, value)
}

/** 向后代画布提供自定义绘制逻辑，不通过小程序属性传递函数或图元。 */
export function provideZRender(setup: ZRenderSetup): void {
  provide(ZRENDER_KEY, setup)
}

type EngineLoader = () => Promise<EChartsEngine>

export interface EChartsLoadOptions {
  /** 单次共享加载请求的超时时间（毫秒），不设置或为 0 时不限时。 */
  timeout?: number
}

function timedLoader<T>(load: () => Promise<T>, { timeout = 0 }: EChartsLoadOptions = {}) {
  if (!Number.isFinite(timeout) || timeout < 0 || timeout > 2147483647) {
    throw new RangeError('ECharts load timeout must be between 0 and 2147483647 ms.')
  }
  if (!timeout) {
    return load
  }
  return () => {
    const request = load()
    let timer: ReturnType<typeof setTimeout>
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error(`ECharts load timed out after ${timeout} ms.`)
        error.name = 'TimeoutError'
        reject(error)
      }, timeout)
    })
    return Promise.race([request, deadline]).finally(() => clearTimeout(timer))
  }
}

/** 返回只预加载引擎的函数，与图表初始化共享请求和成功结果，失败后允许重试。 */
export function provideEChartsLoader(load: EngineLoader, options?: EChartsLoadOptions): EngineLoader {
  const request = timedLoader(load, options)
  let pending: Promise<EChartsEngine> | undefined
  const preload = () => {
    pending ??= Promise.resolve().then(request).catch((error) => {
      pending = undefined
      throw error
    })
    return pending
  }
  provide(ECHARTS_KEY, preload)
  return preload
}

export function provideEChartsTheme(value: MaybeRefOrGetter<EChartsProps['theme']>): void {
  provide(THEME_KEY, value)
}

function namedOptions() {
  return inject<NamedOptions | undefined>(NAMED_OPTIONS_KEY, undefined)
}

function createNamedOptions(): NamedOptions {
  // 子组件可覆盖同名配置，但不能修改父级或兄弟组件的配置。
  return Object.create(namedOptions() ?? null)
}

export function provideEChartsOption(value: MaybeRefOrGetter<EChartsOption>): void
export function provideEChartsOption(key: string, value: MaybeRefOrGetter<EChartsOption>): void
export function provideEChartsOption(keyOrValue: string | MaybeRefOrGetter<EChartsOption>, value?: MaybeRefOrGetter<EChartsOption>): void {
  if (typeof keyOrValue === 'string') {
    if (value === undefined) {
      throw new TypeError('provideEChartsOption(key, value) requires an option value.')
    }
    const options = createNamedOptions()
    options[keyOrValue] = value
    provide(NAMED_OPTIONS_KEY, options)
    return
  }
  provide(OPTION_KEY, keyOrValue)
}

type BundleOption<T> = (bundle: T) => EChartsOption

export interface EChartsBundleLoader<T> {
  (): Promise<EChartsEngine>
  /** 同步读取当前提供者成功加载的模块，不触发下载或配置求值。 */
  getBundle: () => T | undefined
}

/** 共享异步分包，按画布的 option-key 延迟生成配置；预加载只解析引擎。 */
export function provideEChartsBundle<T extends { canvasEngine: EChartsEngine }>(
  load: () => Promise<T>,
  options: BundleOption<T> | Record<string, BundleOption<T>>,
  loadOptions?: EChartsLoadOptions,
): EChartsBundleLoader<T> {
  // 先确定请求未超时，再写入配置来源，避免迟到的旧分包覆盖重试结果。
  const request = timedLoader(load, loadOptions)
  let bundle: T | undefined
  function resolve(create: BundleOption<T>) {
    return () => {
      if (!bundle) {
        throw new Error('Load the ECharts bundle before reading its options.')
      }
      return create(bundle)
    }
  }
  const preload = provideEChartsLoader(async () => {
    const loaded = await request()
    if (!loaded.canvasEngine) {
      throw new Error('The ECharts bundle must export canvasEngine.')
    }
    bundle = loaded
    return loaded.canvasEngine
  })
  if (typeof options === 'function') {
    provideEChartsOption(resolve(options))
  }
  else {
    const named = createNamedOptions()
    for (const [key, create] of Object.entries(options)) {
      named[key] = resolve(create)
    }
    provide(NAMED_OPTIONS_KEY, named)
  }
  return Object.assign(preload, { getBundle: () => bundle })
}

export function provideEChartsInitOptions(value: MaybeRefOrGetter<EChartsProps['initOptions']>): void {
  provide(INIT_OPTIONS_KEY, value)
}

export function provideEChartsUpdateOptions(value: MaybeRefOrGetter<EChartsProps['updateOptions']>): void {
  provide(UPDATE_OPTIONS_KEY, value)
}

export function provideEChartsLoadingOptions(value: MaybeRefOrGetter<EChartsLoadingOptions>): void {
  provide(LOADING_OPTIONS_KEY, value)
}

export function useEChartsOption(key?: string): MaybeRefOrGetter<EChartsOption> | undefined {
  return key ? namedOptions()?.[key] : inject(OPTION_KEY, undefined)
}

export function useEChartsContext() {
  const engine = inject<EChartsEngine | EngineLoader | undefined>(ECHARTS_KEY, undefined) ?? defaultEngine.current
  return {
    echarts: typeof engine === 'function' ? undefined : engine,
    loadEngine: typeof engine === 'function' ? engine : undefined,
    setupZRender: inject<ZRenderSetup | undefined>(ZRENDER_KEY, undefined),
    canvasBudget: inject<ReturnType<typeof createCanvasBudget> | undefined>(BUDGET_KEY, undefined),
    theme: inject(THEME_KEY, undefined),
    option: useEChartsOption(),
    namedOptions: namedOptions(),
    initOptions: inject(INIT_OPTIONS_KEY, undefined),
    updateOptions: inject(UPDATE_OPTIONS_KEY, undefined),
    loadingOptions: inject(LOADING_OPTIONS_KEY, undefined),
  }
}
