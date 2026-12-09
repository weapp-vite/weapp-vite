import type { DownloadMiniGameAsset } from './gameDownloads'

/** 自定义 UTF-8 文本和 JSON 素材的来源，可以使用虚拟路径或现有资源系统。 */
export type MiniGameReadAssetText = (path: string) => string | PromiseLike<string>

/** 字符串沿用宿主的素材路径；对象显式加载远程 HTTPS 文本。 */
export type MiniGameTextSource = string | Readonly<{ url: string }>

/** 读取并解析 JSON。传入解码器时，由调用方校验数据并决定结果类型。 */
export interface LoadMiniGameJson {
  (source: MiniGameTextSource): Promise<unknown>
  <T>(source: MiniGameTextSource, decode: (value: unknown) => T): Promise<Awaited<T>>
}

/** 按字节读取文件区间；省略时从文件首字节读到末尾。 */
export interface MiniGameAssetByteRange {
  readonly position?: number
  readonly length?: number
}

/** 自定义二进制素材来源；由调用方选择文件、内存缓存或其他读法。 */
export type MiniGameReadAssetBytes = (path: string, range?: MiniGameAssetByteRange) => ArrayBuffer | PromiseLike<ArrayBuffer>

/** 读取本地二进制素材，不解码或复制返回的 ArrayBuffer。 */
export type LoadMiniGameBytes = (path: string, range?: MiniGameAssetByteRange) => Promise<ArrayBuffer>

interface NativeReadOptions {
  filePath: string
  encoding?: 'utf8'
  position?: number
  length?: number
  success: (result: { data: string | ArrayBuffer }) => void
  fail: (error: unknown) => void
}

/** 微信文件管理器的异步读取接口；仅实现文本读取的旧宿主可继续使用 loadJson。 */
export interface MiniGameFileSystemHost {
  getFileSystemManager?: () => {
    readFile: (options: NativeReadOptions & { encoding: 'utf8' }) => void
  }
}

let arrayBufferLength: (() => number) | undefined

function readNativeAsset(
  host: MiniGameFileSystemHost,
  isStopped: () => boolean,
  path: string,
  encoding?: 'utf8',
  position?: number,
  length?: number,
): Promise<string | ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const getFiles = host.getFileSystemManager
    if (isStopped()) {
      reject(new Error(`Game stopped before reading asset: ${path}`))
      return
    }
    const files = getFiles?.call(host)
    if (isStopped()) {
      reject(new Error(`Game stopped before reading asset: ${path}`))
      return
    }
    if (!files) {
      reject(new Error(`Mini-game host does not provide getFileSystemManager: ${path}`))
      return
    }
    const request: NativeReadOptions = { filePath: path, success: ({ data }) => resolve(data), fail: reject }
    if (encoding !== undefined) {
      request.encoding = encoding
    }
    if (position !== undefined) {
      request.position = position
    }
    if (length !== undefined) {
      request.length = length
    }
    // 保留旧宿主的文本签名；微信原生 readFile 也接受不传编码的字节请求。
    const readFile = files.readFile as (options: NativeReadOptions) => void
    if (isStopped()) {
      reject(new Error(`Game stopped before reading asset: ${path}`))
      return
    }
    readFile.call(files, request)
  })
}

function validateText(data: unknown, path: string): string {
  if (typeof data !== 'string') {
    throw new TypeError(`Expected UTF-8 text for game asset: ${path}`)
  }
  return data
}

function validateBytes(data: unknown, path: string): ArrayBuffer {
  try {
    // 读取内建属性以识别其他 JS 环境返回的真实 ArrayBuffer。
    const readLength = arrayBufferLength ??= Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')!.get!
    readLength.call(data)
  }
  catch {
    throw new TypeError(`Expected ArrayBuffer for game asset: ${path}`)
  }
  return data as ArrayBuffer
}

function isHttpsAssetUrl(url: string): boolean {
  // 跨宿主使用普通 ASCII 主机名或 IPv4，不依赖小游戏未必提供的 URL 构造器。
  const match = /^https:\/\/((?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)*[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)\.?(?::(\d{1,5}))?(?:[/?#]|$)/i.exec(url)
  if (!match || match[1].length > 253 || Number(match[2] ?? 0) > 65535 || /[\s\\]/.test(url)) {
    return false
  }
  const host = match[1]
  if (!/(?:^|\.)\d+$/.test(host)) {
    return true
  }
  const octets = host.split('.')
  return octets.length === 4 && octets.every(part => /^(?:0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)
}

export function createGameAssetFiles(
  host: MiniGameFileSystemHost,
  isStopped: () => boolean,
  downloadAsset: DownloadMiniGameAsset,
  readText?: MiniGameReadAssetText,
  readBytes?: MiniGameReadAssetBytes,
  readRemoteText?: MiniGameReadAssetText,
) {
  let requests: Set<() => void> | undefined

  function readAsset<S, T>(
    kind: 'JSON' | 'bytes' | 'text',
    path: string,
    acquire: () => S | PromiseLike<S>,
    decode: (source: S) => T,
    awaitDecode = false,
  ): Promise<T> {
    if (isStopped()) {
      return Promise.reject(new Error(`Cannot load ${kind} after the game stops: ${path}`))
    }
    const pending = requests ??= new Set()
    return new Promise((resolve, reject) => {
      const cancel = () => reject(new Error(`Game stopped before loading ${kind}: ${path}`))
      async function consume() {
        try {
          const source = await acquire()
          if (!pending.has(cancel)) {
            return
          }
          const decoded = decode(source)
          const result = awaitDecode ? await decoded : decoded
          if (pending.delete(cancel)) {
            resolve(result)
          }
        }
        catch (error) {
          if (pending.delete(cancel)) {
            reject(error)
          }
        }
      }
      pending.add(cancel)
      void consume()
    })
  }

  function readUtf8(path: string) {
    return readText ? readText(path) : readNativeAsset(host, isStopped, path, 'utf8')
  }

  async function readRemoteUtf8(url: string) {
    if (!isHttpsAssetUrl(url)) {
      throw new TypeError('Remote game text assets require an absolute HTTPS URL')
    }
    if (readRemoteText) {
      return readRemoteText(url)
    }
    const path = await downloadAsset(url)
    if (isStopped()) {
      throw new Error(`Game stopped before reading asset: ${url}`)
    }
    return readUtf8(path)
  }

  function readTextAsset<T>(kind: 'JSON' | 'text', source: MiniGameTextSource, decode: (text: string) => T, awaitDecode = false): Promise<T> {
    const remote = typeof source !== 'string'
    const path = remote ? source?.url : source
    if (typeof path !== 'string') {
      return Promise.reject(new TypeError('Remote game text assets require an absolute HTTPS URL'))
    }
    return readAsset(kind, path, () => remote ? readRemoteUtf8(path) : readUtf8(path), data => decode(validateText(data, path)), awaitDecode)
  }

  function loadText(source: MiniGameTextSource): Promise<string> {
    return readTextAsset('text', source, text => text.replace(/^\uFEFF+/, ''))
  }

  function loadJson(source: MiniGameTextSource): Promise<unknown>
  function loadJson<T>(source: MiniGameTextSource, decode: (value: unknown) => T): Promise<Awaited<T>>
  function loadJson(source: MiniGameTextSource, decode?: (value: unknown) => unknown): Promise<unknown> {
    return readTextAsset('JSON', source, (text) => {
      const value: unknown = JSON.parse(text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text)
      return decode ? decode(value) : value
    }, decode !== undefined)
  }

  const loadBytes: LoadMiniGameBytes = (path, range) => readAsset('bytes', path, () => {
    const position = range?.position
    const length = range?.length
    if (position !== undefined && (!Number.isSafeInteger(position) || position < 0)) {
      throw new RangeError('Game asset byte position must be a non-negative safe integer')
    }
    if (length !== undefined && (!Number.isSafeInteger(length) || length <= 0)) {
      throw new RangeError('Game asset byte length must be a positive safe integer')
    }
    if (isStopped()) {
      throw new Error(`Game stopped before loading bytes: ${path}`)
    }
    return readBytes ? readBytes(path, range) : readNativeAsset(host, isStopped, path, undefined, position, length)
  }, data => validateBytes(data, path))

  return {
    loadJson,
    loadBytes,
    loadText,
    dispose() {
      requests?.forEach(cancel => cancel())
      requests?.clear()
      requests = undefined
    },
  }
}
