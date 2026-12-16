import type * as echarts from 'echarts/core'
import type { MaybeRefOrGetter } from 'wevu'
import type { EChartsLoadingOptions, EChartsOption, EChartsProps } from './types'
import { inject, provide } from 'wevu'

const ECHARTS_KEY = Symbol.for('@wevu/echarts/instance')
const THEME_KEY = Symbol.for('@wevu/echarts/theme')
const OPTION_KEY = Symbol.for('@wevu/echarts/option')
const INIT_OPTIONS_KEY = Symbol.for('@wevu/echarts/init-options')
const UPDATE_OPTIONS_KEY = Symbol.for('@wevu/echarts/update-options')
const LOADING_OPTIONS_KEY = Symbol.for('@wevu/echarts/loading-options')

export function provideECharts(value: typeof import('echarts/core')): void {
  provide(ECHARTS_KEY, value)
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
  return {
    echarts: inject<typeof echarts | undefined>(ECHARTS_KEY, undefined),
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
