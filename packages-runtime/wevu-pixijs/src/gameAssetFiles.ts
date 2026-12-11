import type { MiniGameAssetSource, ReadDownloadedGameAsset } from './gameAssetSource'
import { isHttpsAssetUrl } from './gameAssetSource'

/** 自定义 UTF-8 文本和 JSON 素材的来源，可以使用虚拟路径或现有资源系统。 */
export type MiniGameReadAssetText = (path: string) => string | PromiseLike<string>

/** 读取并解析 JSON。传入解码器时，由调用方校验数据并决定结果类型。 */
export interface LoadMiniGameJson {
  (source: MiniGameAssetSource): Promise<unknown>
  <T>(source: MiniGameAssetSource, decode: (value: unknown) => T): Promise<Awaited<T>>
}

/** 按字节读取文件区间；省略时从文件首字节读到末尾。 */
export interface MiniGameAssetByteRange {
  readonly position?: number
  readonly length?: number
}

/** 自定义二进制素材来源；由调用方选择文件、内存缓存或其他读法。 */
export type MiniGameReadAssetBytes = (path: string, range?: MiniGameAssetByteRange) => ArrayBuffer | PromiseLike<ArrayBuffer>

/** 读取二进制素材，可传本地路径或 HTTPS 地址，不解码返回的 ArrayBuffer。 */
export type LoadMiniGameBytes = (source: MiniGameAssetSource, range?: MiniGameAssetByteRange) => Promise<ArrayBuffer>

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

export function createGameAssetFiles(
  host: MiniGameFileSystemHost,
  isStopped: () => boolean,
  readDownloadedAsset: ReadDownloadedGameAsset,
  { readAssetText, readAssetBytes, readRemoteAssetText, readRemoteAssetBytes }: {
    readAssetText?: MiniGameReadAssetText
    readAssetBytes?: MiniGameReadAssetBytes
    readRemoteAssetText?: MiniGameReadAssetText
    readRemoteAssetBytes?: MiniGameReadAssetBytes
  },
) {
  let requests: Set<() => void> | undefined
  let localTextReads: Map<string, Promise<string | ArrayBuffer>> | undefined
  let remoteTextReads: Map<string, Promise<string | ArrayBuffer>> | undefined

  function readAsset<S, T>(
    kind: 'JSON' | 'bytes' | 'text',
    input: MiniGameAssetSource,
    acquire: (path: string, remote: boolean) => S | PromiseLike<S>,
    decode: (source: S, path: string) => T,
    awaitDecode = false,
  ): Promise<T> {
    const remote = typeof input !== 'string'
    const path = remote ? input?.url : input
    if (typeof path !== 'string') {
      return Promise.reject(new TypeError('Remote game assets require an absolute HTTPS URL'))
    }
    if (isStopped()) {
      return Promise.reject(new Error(`Cannot load ${kind} after the game stops: ${path}`))
    }
    const pending = requests ??= new Set()
    return new Promise((resolve, reject) => {
      const cancel = () => reject(new Error(`Game stopped before loading ${kind}: ${path}`))
      async function consume() {
        try {
          const source = await acquire(path, remote)
          if (!pending.has(cancel)) {
            return
          }
          const decoded = decode(source, path)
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
    return readAssetText ? readAssetText(path) : readNativeAsset(host, isStopped, path, 'utf8')
  }

  async function readRemote<T>(url: string, readLocal: (path: string) => T | PromiseLike<T>, hasCustomLocalReader: boolean, fetchRemote?: (url: string) => T | PromiseLike<T>) {
    if (!isHttpsAssetUrl(url)) {
      throw new TypeError('Remote game assets require an absolute HTTPS URL')
    }
    if (fetchRemote) {
      return fetchRemote(url)
    }
    if (!hasCustomLocalReader && !host.getFileSystemManager) {
      throw new Error(`Mini-game host does not provide getFileSystemManager: ${url}`)
    }
    return readDownloadedAsset(url, readLocal)
  }

  function acquireText(path: string, remote: boolean) {
    const reads = remote ? (remoteTextReads ??= new Map()) : (localTextReads ??= new Map())
    const current = reads.get(path)
    if (current) {
      return current
    }
    let resolve!: (value: string | ArrayBuffer | PromiseLike<string | ArrayBuffer>) => void
    let reject!: (error: unknown) => void
    const shared = new Promise<string | ArrayBuffer>((finish, fail) => {
      resolve = finish
      reject = fail
    })
    // 先登记；自定义读取器可能在返回数据前同步请求同一路径。
    reads.set(path, shared)
    const forget = () => reads.delete(path)
    void shared.then(forget, forget)
    try {
      const data = remote
        ? readRemote<string | ArrayBuffer>(path, readUtf8, readAssetText !== undefined, readRemoteAssetText)
        : readUtf8(path)
      resolve(data)
      // 同步文本仍可在原有微任务时序内解析。
      return typeof data === 'string' ? data : shared
    }
    catch (error) {
      reject(error)
      return shared
    }
  }

  function readTextAsset<T>(kind: 'JSON' | 'text', source: MiniGameAssetSource, decode: (text: string) => T, awaitDecode = false): Promise<T> {
    return readAsset(
      kind,
      source,
      acquireText,
      (data, path) => decode(validateText(data, path)),
      awaitDecode,
    )
  }

  function loadText(source: MiniGameAssetSource): Promise<string> {
    return readTextAsset('text', source, text => text.replace(/^\uFEFF+/, ''))
  }

  function loadJson(source: MiniGameAssetSource): Promise<unknown>
  function loadJson<T>(source: MiniGameAssetSource, decode: (value: unknown) => T): Promise<Awaited<T>>
  function loadJson(source: MiniGameAssetSource, decode?: (value: unknown) => unknown): Promise<unknown> {
    return readTextAsset('JSON', source, (text) => {
      const value: unknown = JSON.parse(text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text)
      return decode ? decode(value) : value
    }, decode !== undefined)
  }

  const loadBytes: LoadMiniGameBytes = (source, range) => readAsset('bytes', source, (path, remote) => {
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
    if (!remote) {
      return readAssetBytes ? readAssetBytes(path, range) : readNativeAsset(host, isStopped, path, undefined, position, length)
    }
    // 原生下载异步完成后再读文件，保留调用时解析的字节范围。
    const bounds = (readAssetBytes || readRemoteAssetBytes) && range !== undefined ? { position, length } : undefined
    return readRemote<ArrayBuffer | string>(
      path,
      local => readAssetBytes ? readAssetBytes(local, bounds) : readNativeAsset(host, isStopped, local, undefined, position, length),
      readAssetBytes !== undefined,
      readRemoteAssetBytes && (url => readRemoteAssetBytes(url, bounds)),
    )
  }, validateBytes)

  return {
    loadJson,
    loadBytes,
    loadText,
    dispose() {
      requests?.forEach(cancel => cancel())
      requests?.clear()
      requests = undefined
      localTextReads?.clear()
      remoteTextReads?.clear()
      localTextReads = remoteTextReads = undefined
    },
  }
}
