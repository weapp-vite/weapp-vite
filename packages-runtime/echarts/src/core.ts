import type { EChartsOption } from 'echarts'
import type { EChartsEngine } from './types'
import { init, setPlatformAPI, use } from 'echarts/core'

export * from 'echarts/core'
export type { EChartsOption }

/** 供微信分包注入的最小画布引擎，图表模块由插件或业务代码单独注册。 */
export const canvasEngine: EChartsEngine = { init, setPlatformAPI }

const registeredModules = new Set<unknown>()

export function defineEChartsOptions<T extends EChartsOption>(option: T): T {
  return option
}

export function registerEChartsModules(modules: readonly unknown[]): void {
  const pending = modules.filter((module) => {
    if (registeredModules.has(module)) {
      return false
    }
    registeredModules.add(module)
    return true
  })
  if (pending.length) {
    use(pending as never[])
  }
}
