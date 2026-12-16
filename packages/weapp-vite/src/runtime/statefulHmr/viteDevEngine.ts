import type * as RolldownExperimental from 'rolldown/experimental'
import { HmrRuntimeCapabilityError } from '../hmrRuntimeCapabilities'
import { loadHostRolldown } from '../viteHost/engine'

/** 从 Vite 宿主加载配套的 Rolldown，保持原生插件与引擎属于同一模块实例。 */
export const loadViteRolldown = loadHostRolldown

/** 在宿主接管前检查原型，创建引擎后再核对实例，不按宿主名称或版本推断协议。 */
export function assertPatchRenderer(engine: Pick<RolldownExperimental.DevEngine, 'renderPatch'> | undefined) {
  if (typeof engine?.renderPatch !== 'function') {
    throw new HmrRuntimeCapabilityError({
      code: 'runtime-contract',
      message: '当前宿主的 Rolldown DevEngine 缺少 renderPatch，无法保持页面状态，使用 classic 完整刷新。',
    })
  }
}

/** 延迟加载 Vite 使用的原生引擎，保留调用方注入引擎的同步配置接口。 */
export const createViteDevEngine: typeof RolldownExperimental.dev = async (...args) => {
  const runtime = await loadViteRolldown()
  return runtime.dev(...args)
}
