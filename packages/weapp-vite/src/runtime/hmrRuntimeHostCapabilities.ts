import type { MpPlatform } from '../types'
import type { HmrRuntime } from './hmrRuntime'
import type { HmrRuntimeFallbackReason } from './hmrRuntimeCapabilities'
import { loadHostRolldown, resolveHostRolldownRuntime } from './viteHost/engine'

/** 按实际宿主的拉取能力准入，不以顶层 Rolldown 版本或旧注册接口推断。 */
export function resolveStatefulHmrDevEngineFallback(DevEngine: unknown): HmrRuntimeFallbackReason | undefined {
  if (typeof DevEngine !== 'function' || typeof DevEngine.prototype?.renderPatch !== 'function') {
    return {
      code: 'runtime-contract',
      message: '当前宿主的 Rolldown DevEngine 缺少 renderPatch，无法保持页面状态，使用 classic 完整刷新。',
    }
  }
}

/** 启动时核验平台和宿主引擎；模板、样式及注册变化仍由实际输入输出判定。 */
export async function resolveStatefulHmrStartupFallback(options: {
  platform: MpPlatform
  runtime: HmrRuntime
}): Promise<HmrRuntimeFallbackReason | undefined> {
  if (options.platform !== 'weapp' && options.runtime === 'stateful-experimental') {
    return {
      code: 'platform',
      message: '当前小程序平台不支持状态保持 HMR，使用 classic 完整发布。',
    }
  }
  if (options.runtime !== 'stateful-experimental') {
    return undefined
  }

  try {
    const { DevEngine } = await loadHostRolldown()
    const fallback = resolveStatefulHmrDevEngineFallback(DevEngine)
    if (fallback) {
      return fallback
    }
    resolveHostRolldownRuntime()
  }
  catch (error) {
    // 只在探测宿主能力时降级；实际运行和编译错误仍由启动流程原样上报。
    return {
      code: 'runtime-contract',
      message: `无法加载宿主配套的 Rolldown 拉取接口，使用 classic 完整刷新：${error instanceof Error ? error.message : String(error)}`,
    }
  }
}
