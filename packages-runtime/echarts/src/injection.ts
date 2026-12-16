import type { MaybeRefOrGetter } from 'wevu'
import type { EChartsEngine, EChartsLoadingOptions, EChartsOption, EChartsProps } from './types'
import { inject, provide } from 'wevu'

const ECHARTS_KEY = Symbol.for('@wevu/echarts/instance')
const THEME_KEY = Symbol.for('@wevu/echarts/theme')
const OPTION_KEY = Symbol.for('@wevu/echarts/option')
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

export function provideEChartsOption(value: MaybeRefOrGetter<EChartsOption>): void
export function provideEChartsOption(key: string, value: MaybeRefOrGetter<EChartsOption>): void
export function provideEChartsOption(keyOrValue: string | MaybeRefOrGetter<EChartsOption>, value?: MaybeRefOrGetter<EChartsOption>): void {
  if (typeof keyOrValue === 'string') {
    if (value === undefined) {
      throw new TypeError('provideEChartsOption(key, value) requires an option value.')
    }
    provide(`${String(OPTION_KEY)}:${keyOrValue}`, value)
    return
  }
  provide(OPTION_KEY, keyOrValue)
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

export function useEChartsContext() {
  const engine = inject<EChartsEngine | EngineLoader | undefined>(ECHARTS_KEY, undefined)
  return {
    echarts: typeof engine === 'function' ? undefined : engine,
    loadEngine: typeof engine === 'function' ? engine : undefined,
    theme: inject(THEME_KEY, undefined),
    option: inject(OPTION_KEY, undefined),
    initOptions: inject(INIT_OPTIONS_KEY, undefined),
    updateOptions: inject(UPDATE_OPTIONS_KEY, undefined),
    loadingOptions: inject(LOADING_OPTIONS_KEY, undefined),
  }
}

export function useEChartsOption(key?: string): MaybeRefOrGetter<EChartsOption> | undefined {
  return inject(key ? `${String(OPTION_KEY)}:${key}` : OPTION_KEY, undefined)
}
