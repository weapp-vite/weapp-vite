/** 自定义 JSON 素材的文本来源，可以使用虚拟路径或现有资源系统。 */
export type MiniGameReadAssetText = (path: string) => string | PromiseLike<string>

/** 读取并解析 JSON。传入解码器时，由调用方校验数据并决定结果类型。 */
export interface LoadMiniGameJson {
  (path: string): Promise<unknown>
  <T>(path: string, decode: (value: unknown) => T): Promise<Awaited<T>>
}

/** 只依赖微信原生文件管理器的异步文本读取接口。 */
export interface MiniGameFileSystemHost {
  getFileSystemManager?: () => {
    readFile: (options: {
      filePath: string
      encoding: 'utf8'
      success: (result: { data: string | ArrayBuffer }) => void
      fail: (error: unknown) => void
    }) => void
  }
}

export function readNativeGameAssetText(host: MiniGameFileSystemHost, path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const files = host.getFileSystemManager?.()
    if (!files) {
      reject(new Error(`Mini-game host does not provide getFileSystemManager: ${path}`))
      return
    }
    files.readFile({
      filePath: path,
      encoding: 'utf8',
      success({ data }) {
        if (typeof data === 'string') {
          resolve(data)
        }
        else {
          reject(new TypeError(`Expected UTF-8 text for game asset: ${path}`))
        }
      },
      fail: reject,
    })
  })
}

export function createGameJson(readText: MiniGameReadAssetText) {
  let stopped = false
  let requests: Set<() => void> | undefined

  function loadJson(path: string): Promise<unknown>
  function loadJson<T>(path: string, decode: (value: unknown) => T): Promise<Awaited<T>>
  function loadJson(path: string, decode?: (value: unknown) => unknown): Promise<unknown> {
    if (stopped) {
      return Promise.reject(new Error(`Cannot load JSON after the game stops: ${path}`))
    }
    const pending = requests ??= new Set()
    return new Promise((resolve, reject) => {
      const cancel = () => reject(new Error(`Game stopped before loading JSON: ${path}`))
      async function read() {
        try {
          const text = await readText(path)
          if (stopped) {
            return
          }
          const value: unknown = JSON.parse(text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text)
          resolve(decode ? await decode(value) : value)
        }
        catch (error) {
          reject(error)
        }
        finally {
          pending.delete(cancel)
        }
      }
      pending.add(cancel)
      void read()
    })
  }

  return {
    loadJson,
    dispose() {
      stopped = true
      if (requests) {
        for (const cancel of requests) {
          cancel()
        }
        requests.clear()
      }
    },
  }
}
