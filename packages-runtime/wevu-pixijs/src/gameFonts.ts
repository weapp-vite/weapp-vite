import type { MiniGameAssetSource } from './gameAssetSource'
import { isHttpsAssetUrl } from './gameAssetSource'

/** 宿主或应用的字体加载器；返回可放入 Canvas font 字符串的字体名，null 表示未加载。 */
export type MiniGameFontLoader = (path: string) => string | null | PromiseLike<string | null>

/** 加载字体并返回字体名。同一来源共享加载，缺失、失败不缓存。 */
export type LoadMiniGameFont = (source: MiniGameAssetSource) => Promise<string | null>

interface FontRequest {
  promise: Promise<string | null>
  cancel?: () => void
}

function cancelFonts(entries: Map<string, FontRequest> | undefined) {
  if (entries) {
    for (const entry of entries.values()) {
      entry.cancel?.()
    }
    entries.clear()
  }
}

export function createGameFonts(readFont?: MiniGameFontLoader, readRemoteFont?: MiniGameFontLoader) {
  let stopped = false
  let localFonts: Map<string, FontRequest> | undefined
  let remoteFonts: Map<string, FontRequest> | undefined

  const loadFont: LoadMiniGameFont = (source) => {
    const remote = typeof source !== 'string'
    const path = remote ? source?.url : source
    if (stopped) {
      return Promise.reject(new Error(`Cannot load font after the game stops: ${path}`))
    }
    if (remote && (typeof path !== 'string' || !isHttpsAssetUrl(path))) {
      return Promise.reject(new TypeError('Remote game assets require an absolute HTTPS URL'))
    }
    if (!path.length) {
      return Promise.reject(new TypeError('Game font path must not be empty'))
    }
    const loader = remote ? readRemoteFont : readFont
    if (!loader) {
      return Promise.resolve(null)
    }
    const cache = remote ? (remoteFonts ??= new Map()) : (localFonts ??= new Map())
    const existing = cache.get(path)
    if (existing) {
      return existing.promise
    }
    let resolveFont!: (family: string | null) => void
    let rejectFont!: (error: unknown) => void
    const promise = new Promise<string | null>((resolve, reject) => {
      resolveFont = resolve
      rejectFont = reject
    })
    const entry: FontRequest = {
      promise,
      cancel: () => rejectFont(new Error(`Game stopped before loading font: ${path}`)),
    }
    cache.set(path, entry)

    async function read(loader: MiniGameFontLoader) {
      try {
        const family = await loader(path)
        if (!family) {
          cache.delete(path)
        }
        resolveFont(family || null)
      }
      catch (error) {
        cache.delete(path)
        rejectFont(error)
      }
      finally {
        delete entry.cancel
      }
    }
    void read(loader)
    return promise
  }

  return {
    loadFont,
    dispose() {
      stopped = true
      cancelFonts(localFonts)
      cancelFonts(remoteFonts)
    },
  }
}
