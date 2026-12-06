/** 宿主或应用的字体加载器；返回可放入 Canvas font 字符串的字体名，null 表示未加载。 */
export type MiniGameFontLoader = (path: string) => string | null | PromiseLike<string | null>

/** 加载字体并返回字体名。同一路径共享加载，缺失、失败不缓存。 */
export type LoadMiniGameFont = (path: string) => Promise<string | null>

export function createGameFonts(readFont?: MiniGameFontLoader) {
  let stopped = false
  let entries: Map<string, { promise: Promise<string | null>, cancel?: () => void }> | undefined

  const loadFont: LoadMiniGameFont = (path) => {
    if (stopped) {
      return Promise.reject(new Error(`Cannot load font after the game stops: ${path}`))
    }
    if (!path.length) {
      return Promise.reject(new TypeError('Game font path must not be empty'))
    }
    if (!readFont) {
      return Promise.resolve(null)
    }
    const existing = entries?.get(path)
    if (existing) {
      return existing.promise
    }

    const cache = entries ??= new Map()
    let resolveFont!: (family: string | null) => void
    let rejectFont!: (error: unknown) => void
    const promise = new Promise<string | null>((resolve, reject) => {
      resolveFont = resolve
      rejectFont = reject
    })
    const entry: { promise: Promise<string | null>, cancel?: () => void } = {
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
    void read(readFont)
    return promise
  }

  return {
    loadFont,
    dispose() {
      stopped = true
      if (entries) {
        for (const entry of entries.values()) {
          entry.cancel?.()
        }
        entries.clear()
      }
    },
  }
}
