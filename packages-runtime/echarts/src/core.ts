import type { EChartsOption } from 'echarts'
import * as echarts from 'echarts/core'

export * from 'echarts/core'
export type { EChartsOption }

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
    echarts.use(pending as never[])
  }
}
