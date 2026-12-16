import type { MaybeRefOrGetter } from 'wevu'
import type { EChartsEngine, EChartsLoadingOptions, EChartsOption, EChartsProps } from './types'
import { inject, provide } from 'wevu'

const ECHARTS_KEY = Symbol.for('@wevu/echarts/instance')
const THEME_KEY = Symbol.for('@wevu/echarts/theme')
const OPTION_KEY = Symbol.for('@wevu/echarts/option')
const NAMED_OPTIONS_KEY = Symbol.for('@wevu/echarts/named-options')
type NamedOptions = Record<string, MaybeRefOrGetter<EChartsOption>>
const INIT_OPTIONS_KEY = Symbol.for('@wevu/echarts/init-options')
const UPDATE_OPTIONS_KEY = Symbol.for('@wevu/echarts/update-options')
const LOADING_OPTIONS_KEY = Symbol.for('@wevu/echarts/loading-options')

export function provideECharts(value: EChartsEngine): void {
  provide(ECHARTS_KEY, value)
}

type EngineLoader = () => Promise<EChartsEngine>

/** 返回只预加载引擎的函数，与图表初始化共享请求和成功结果，失败后允许重试。 */
export function provideEChartsLoader(load: EngineLoader): EngineLoader {
  let pending: Promise<EChartsEngine> | undefined
  const preload = () => {
    pending ??= Promise.resolve().then(load).catch((error) => {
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

/** 共享异步分包，按画布的 option-key 延迟生成配置；预加载只解析引擎。 */
export function provideEChartsBundle<T extends { canvasEngine: EChartsEngine }>(
  load: () => Promise<T>,
  options: BundleOption<T> | Record<string, BundleOption<T>>,
): EngineLoader {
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
    const loaded = await load()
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
  return preload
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
  const engine = inject<EChartsEngine | EngineLoader | undefined>(ECHARTS_KEY, undefined)
  return {
    echarts: typeof engine === 'function' ? undefined : engine,
    loadEngine: typeof engine === 'function' ? engine : undefined,
    theme: inject(THEME_KEY, undefined),
    option: useEChartsOption(),
    namedOptions: namedOptions(),
    initOptions: inject(INIT_OPTIONS_KEY, undefined),
    updateOptions: inject(UPDATE_OPTIONS_KEY, undefined),
    loadingOptions: inject(LOADING_OPTIONS_KEY, undefined),
  }
}
