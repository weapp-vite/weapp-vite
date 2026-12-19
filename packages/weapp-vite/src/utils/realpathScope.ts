import { AsyncLocalStorage } from 'node:async_hooks'
import { realpathSync } from 'node:fs'

interface BuildScope {
  paths?: Map<string, string>
}

const builds = new AsyncLocalStorage<BuildScope | undefined>()
let activePaths: Map<string, string> | undefined

/** 每个插件实例持有自己的构建代次；仅在其钩子执行期间传播，不能污染其他宿主或监听器。 */
export function createBuildRealpathCache() {
  let current: BuildScope | undefined
  function close() {
    if (current) {
      current.paths = undefined
      current = undefined
    }
  }

  return {
    begin() {
      close()
      current = { paths: new Map() }
    },
    close,
    wrap<This, Args extends unknown[], Result>(hook: (this: This, ...args: Args) => Result) {
      return function (this: This, ...args: Args): Result {
        // 子构建可能由另一个构建的同步图遍历触发，不能继承父级的临时缓存。
        const previous = activePaths
        activePaths = undefined
        try {
          return builds.run(current, () => hook.apply(this, args))
        }
        finally {
          activePaths = previous
        }
      }
    },
  }
}

/** 同步遍历在未绑定构建时仍只复用本次调用的成功结果。 */
export function withRealpathScope<T>(read: () => T): T {
  const previous = activePaths
  activePaths ??= builds.getStore()?.paths ?? new Map()
  try {
    return read()
  }
  finally {
    activePaths = previous
  }
}

/** 失败保持原始异常语义，避免缺失文件在随后创建后仍命中失败缓存。 */
export function resolveRealpath(file: string): string {
  const paths = activePaths ?? builds.getStore()?.paths
  const cached = paths?.get(file)
  if (cached !== undefined) {
    return cached
  }
  const resolved = realpathSync.native(file)
  paths?.set(file, resolved)
  return resolved
}
