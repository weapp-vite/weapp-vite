import type { MpPlatform } from '../types'
import type { HmrRuntime } from './hmrRuntime'
import type { HmrRuntimeFallbackReason } from './hmrRuntimeCapabilities'
import { loadHostRolldown, resolveViteHost } from './viteHost/engine'

/** 仅接受仍支持客户端注册的 DevEngine；pull HMR 尚未接入小程序状态保持交付。 */
export function resolveStatefulHmrDevEngineFallback(DevEngine: unknown): HmrRuntimeFallbackReason | undefined {
  if (typeof DevEngine !== 'function' || typeof DevEngine.prototype?.registerClient !== 'function') {
    return {
      code: 'runtime-contract',
      message: '当前 Vite 配套的 Rolldown 缺少 stateful HMR 所需的 DevEngine 客户端注册能力，使用 classic 完整发布。',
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
    resolveViteHost()
  }
  catch {
    return {
      code: 'runtime-contract',
      message: '当前 Vite 宿主未提供可兼容的 Rolldown DevEngine，使用 classic 完整发布。',
    }
  }

  const { DevEngine } = await loadHostRolldown()
  return resolveStatefulHmrDevEngineFallback(DevEngine)
}
