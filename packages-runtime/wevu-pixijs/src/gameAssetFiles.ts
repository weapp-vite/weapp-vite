import type { MiniGameAssetSource, ReadDownloadedGameAsset } from './gameAssetSource'
import type { MiniGameDownloadSignal } from './gameDownloads'
import { watchGameAbort } from './gameAbort'
import { isHttpsAssetUrl } from './gameAssetSource'
import { createGamePromiseObservers } from './gamePromiseObservers'

/** 自定义 UTF-8 文本和 JSON 素材的来源，可以使用虚拟路径或现有资源系统。 */
export type MiniGameReadAssetText = (path: string) => string | PromiseLike<string>

/** 只取消当前文件读取的等待，不中止已开始的底层读取。 */
export interface MiniGameAssetReadOptions {
  readonly signal?: MiniGameDownloadSignal
}

/** 读取并解析 JSON。传入解码器时，由调用方校验数据并决定结果类型。 */
export interface LoadMiniGameJson<Source extends MiniGameAssetSource = MiniGameAssetSource> {
  (source: Source, options?: MiniGameAssetReadOptions): Promise<unknown>
  <T>(source: Source, decode: (value: unknown) => T, options?: MiniGameAssetReadOptions): Promise<Awaited<T>>
}

/** 按字节读取文件区间；省略时从文件首字节读到末尾。 */
export interface MiniGameAssetByteRange {
  readonly position?: number
  readonly length?: number
}

/** 读取二进制素材时，可独立设置字节范围和取消信号。 */
export interface MiniGameAssetBytesOptions extends MiniGameAssetByteRange, MiniGameAssetReadOptions {}

/** 自定义二进制素材来源；由调用方选择文件、内存缓存或其他读法。 */
export type MiniGameReadAssetBytes = (path: string, range?: MiniGameAssetByteRange) => ArrayBuffer | PromiseLike<ArrayBuffer>

/** 读取二进制素材，可传本地路径或 HTTPS 地址，不解码返回的 ArrayBuffer。 */
export type LoadMiniGameBytes = (source: MiniGameAssetSource, options?: MiniGameAssetBytesOptions) => Promise<ArrayBuffer>

interface NativeReadOptions {
  filePath: string
  encoding?: 'utf8'
  position?: number
  length?: number
  success: (result: { data: string | ArrayBuffer }) => void
  fail: (error: unknown) => void
}

/** Canvas 场景和小游戏共用的原生 UTF-8 文件读取能力。 */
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
  owner: 'game' | 'scene' = 'game',
): Promise<string | ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const getFiles = host.getFileSystemManager
    if (isStopped()) {
      reject(new Error(`${owner === 'scene' ? 'Scene released' : 'Game stopped'} before reading asset: ${path}`))
      return
    }
    const files = getFiles?.call(host)
    if (isStopped()) {
      reject(new Error(`${owner === 'scene' ? 'Scene released' : 'Game stopped'} before reading asset: ${path}`))
      return
    }
    if (!files) {
      reject(new Error(owner === 'scene'
        ? `Scene host cannot read text assets; supply readAssetText: ${path}`
        : `Mini-game host does not provide getFileSystemManager: ${path}`))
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
      reject(new Error(`${owner === 'scene' ? 'Scene released' : 'Game stopped'} before reading asset: ${path}`))
      return
    }
    readFile.call(files, request)
  })
}

function validateText(data: unknown, path: string, owner: 'game' | 'scene'): string {
  if (typeof data !== 'string') {
    throw new TypeError(`Expected UTF-8 text for ${owner} asset: ${path}`)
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
  readDownloadedAsset: ReadDownloadedGameAsset | undefined,
  { readAssetText, readAssetBytes, readRemoteAssetText, readRemoteAssetBytes, owner = 'game' }: {
    readAssetText?: MiniGameReadAssetText
    readAssetBytes?: MiniGameReadAssetBytes
    readRemoteAssetText?: MiniGameReadAssetText
    readRemoteAssetBytes?: MiniGameReadAssetBytes
    owner?: 'game' | 'scene'
  },
) {
  let requests: Set<() => void> | undefined
  let localTextReads: Map<string, Promise<string | ArrayBuffer>> | undefined
  let remoteTextReads: Map<string, Promise<string | ArrayBuffer>> | undefined
  let observe: ReturnType<typeof createGamePromiseObservers> | undefined
  const sceneReleased = owner === 'scene' ? isStopped : undefined
  const stopped = owner === 'scene' ? 'the scene is released' : 'the game stops'
  const ended = owner === 'scene' ? 'Scene released' : 'Game stopped'
  const canceled = owner === 'scene' ? 'Scene' : 'Mini-game'

  function readAsset<S, T>(
    kind: 'JSON' | 'bytes' | 'text',
    input: MiniGameAssetSource,
    acquire: (path: string, remote: boolean, inactive: () => boolean) => S | PromiseLike<S>,
    decode: (source: S, path: string) => T,
    signal?: MiniGameDownloadSignal,
    awaitDecode = false,
  ): Promise<T> {
    const remote = typeof input !== 'string'
    if (remote && owner === 'scene') {
      return Promise.reject(new TypeError('Scene JSON source must be a string'))
    }
    const path = remote ? input?.url : input
    if (typeof path !== 'string') {
      return Promise.reject(new TypeError('Remote game assets require an absolute HTTPS URL'))
    }
    if (isStopped()) {
      return Promise.reject(new Error(`Cannot load ${kind} after ${stopped}: ${path}`))
    }
    const pending = requests ??= new Set()
    return new Promise((resolve, reject) => {
      let detachRead: (() => void) | undefined
      let detachSignal: (() => void) | undefined
      let cancel: () => void
      const inactive = () => !pending.has(cancel)
      function finish() {
        if (!pending.delete(cancel)) {
          return false
        }
        detachRead?.()
        detachRead = undefined
        detachSignal?.()
        detachSignal = undefined
        return true
      }
      function fail(error: unknown) {
        if (finish()) {
          reject(error)
        }
      }
      function succeed(value: T) {
        if (finish()) {
          if (sceneReleased?.()) {
            reject(new Error(`${ended} before loading ${kind}: ${path}`))
          }
          else {
            resolve(value)
          }
        }
      }
      function listen<R>(task: R | PromiseLike<R>, receive: (value: Awaited<R>) => void) {
        const detach = (observe ??= createGamePromiseObservers()).subscribe(Promise.resolve(task), receive, fail)
        if (inactive()) {
          detach()
        }
        else {
          detachRead = detach
        }
      }
      function consume(data: Awaited<S>) {
        if (sceneReleased?.()) {
          cancel()
          return
        }
        try {
          const decoded = decode(data, path)
          if (awaitDecode) {
            listen(decoded, succeed)
          }
          else {
            succeed(decoded)
          }
        }
        catch (error) {
          fail(error)
        }
      }
      cancel = () => fail(new Error(`${ended} before loading ${kind}: ${path}`))
      pending.add(cancel)
      try {
        if (signal) {
          const detach = watchGameAbort(signal, fail, `${canceled} ${kind} loading canceled: ${path}`)
          if (inactive()) {
            detach?.()
            return
          }
          detachSignal = detach
        }
        if (sceneReleased?.()) {
          cancel()
          return
        }
        listen(acquire(path, remote, inactive), consume)
      }
      catch (error) {
        fail(error)
      }
    })
  }

  function readUtf8(path: string, inactive = isStopped) {
    return readAssetText ? readAssetText(path) : readNativeAsset(host, inactive, path, 'utf8', undefined, undefined, owner)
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
    if (!readDownloadedAsset) {
      throw new Error(`No download transport for game asset: ${url}`)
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
    const forget = () => {
      if (reads.get(path) === shared) {
        reads.delete(path)
      }
    }
    void shared.then(forget, forget)
    function readDownloadedText(file: string) {
      function noReaders() {
        // 下载完成后再检查共享订阅，而不是检查启动下载的调用是否已取消。
        if (observe?.hasSubscribers(shared)) {
          return false
        }
        forget()
        return true
      }
      if (noReaders()) {
        throw new Error(`Game file read no longer has a caller: ${path}`)
      }
      return readUtf8(file, noReaders)
    }
    try {
      const data = remote
        ? readRemote<string | ArrayBuffer>(path, readDownloadedText, readAssetText !== undefined, readRemoteAssetText)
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

  function readTextAsset<T>(kind: 'JSON' | 'text', source: MiniGameAssetSource, decode: (text: string) => T, options?: MiniGameAssetReadOptions, awaitDecode = false): Promise<T> {
    return readAsset(
      kind,
      source,
      acquireText,
      (data, path) => decode(validateText(data, path, owner)),
      options?.signal,
      awaitDecode,
    )
  }

  function loadText(source: MiniGameAssetSource, options?: MiniGameAssetReadOptions): Promise<string> {
    return readTextAsset('text', source, text => text.replace(/^\uFEFF+/, ''), options)
  }

  function loadJson(source: MiniGameAssetSource, options?: MiniGameAssetReadOptions): Promise<unknown>
  function loadJson<T>(source: MiniGameAssetSource, decode: (value: unknown) => T, options?: MiniGameAssetReadOptions): Promise<Awaited<T>>
  function loadJson(source: MiniGameAssetSource, decodeOrOptions?: ((value: unknown) => unknown) | MiniGameAssetReadOptions, options?: MiniGameAssetReadOptions): Promise<unknown> {
    const decode = typeof decodeOrOptions === 'function' ? decodeOrOptions : undefined
    return readTextAsset('JSON', source, (text) => {
      const value: unknown = JSON.parse(text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text)
      return decode ? decode(value) : value
    }, typeof decodeOrOptions === 'function' ? options : decodeOrOptions, decode !== undefined)
  }

  const loadBytes: LoadMiniGameBytes = (source, options) => {
    const signal = options?.signal
    return readAsset('bytes', source, (path, remote, inactive) => {
      const position = options?.position
      const length = options?.length
      if (position !== undefined && (!Number.isSafeInteger(position) || position < 0)) {
        throw new RangeError('Game asset byte position must be a non-negative safe integer')
      }
      if (length !== undefined && (!Number.isSafeInteger(length) || length <= 0)) {
        throw new RangeError('Game asset byte length must be a positive safe integer')
      }
      function assertActive() {
        if (inactive()) {
          throw new Error(`Game file read no longer has a caller: ${path}`)
        }
      }
      const readLocal = (file: string, range?: MiniGameAssetByteRange) => readAssetBytes
        ? readAssetBytes(file, range)
        : readNativeAsset(host, inactive, file, undefined, position, length)
      assertActive()
      // 跨过下载等待时保留已校验的范围；不向已有的自定义读取器传信号。
      const customReader = remote ? readAssetBytes || readRemoteAssetBytes : signal && readAssetBytes
      const bounds = customReader && (position !== undefined || length !== undefined || (!signal && options !== undefined))
        ? { position, length }
        : undefined
      if (!remote) {
        return readLocal(path, signal ? bounds : options)
      }
      return readRemote<ArrayBuffer | string>(
        path,
        (local) => {
          assertActive()
          return readLocal(local, bounds)
        },
        readAssetBytes !== undefined,
        readRemoteAssetBytes && (url => readRemoteAssetBytes(url, bounds)),
      )
    }, validateBytes, signal)
  }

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
