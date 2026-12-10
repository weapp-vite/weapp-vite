import type { A2uiPrecompiledSessionOptions } from './precompiledRuntime'
import type { A2uiSession } from './types'

export type { A2uiPrecompiledSessionOptions } from './precompiledRuntime'
export type * from './types'

function unavailableOutsideA2uiBuild(): never {
  throw new Error('@wevu/a2ui/precompiled requires the precompileA2ui Vite plugin.')
}

/** 未经构建插件替换时，明确拒绝加载预编译运行时。 */
export function createA2uiSession(_options: A2uiPrecompiledSessionOptions): A2uiSession {
  return unavailableOutsideA2uiBuild()
}

unavailableOutsideA2uiBuild()
