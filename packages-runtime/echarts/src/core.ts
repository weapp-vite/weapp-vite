import type { EChartsOption } from 'echarts'
import type { EChartsEngine } from './types'
import { init, setPlatformAPI, use } from 'echarts/core'

export * from 'echarts/core'
export type { EChartsOption }

/** 模块注册后供普通画布使用，也可由微信分包按需提供。 */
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
