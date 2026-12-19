import { canvasEngine, registerEChartsModules as register } from './core'
import { defaultEngine } from './default-engine'

/** 根入口为画布设置默认引擎；异步分包的 core 入口不应反向依赖画布。 */
export function registerEChartsModules(modules: readonly unknown[]): void {
  register(modules)
  defaultEngine.current = canvasEngine
}
