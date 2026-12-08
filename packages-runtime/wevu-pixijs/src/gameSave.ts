/** 小型本地存档的同步存储接口。 */
export interface MiniGameStorage {
  get: (key: string) => unknown
  set: (key: string, value: unknown) => void
  remove: (key: string) => void
}

export interface MiniGameSave<T> {
  /** 不存在、无法解码或读取失败时返回 undefined。 */
  read: () => T | undefined
  /** 成功写入后返回 true。 */
  write: (value: T) => boolean
  /** 只删除当前存档；成功后返回 true。 */
  remove: () => boolean
}

export interface MiniGameSaveOptions<T> {
  /** 解析已存数据；可识别旧格式并返回新格式，无法识别时返回 undefined。 */
  decode: (value: unknown) => T | undefined
  /** 将值转换为宿主可存储的数据；省略时直接保存原值。 */
  encode?: (value: T) => unknown
  /** 读写失败时接收原始错误与操作。省略时记录警告。 */
  onError?: (error: unknown, operation: 'read' | 'write' | 'remove') => void
}

export type CreateMiniGameSave = <T>(key: string, options: MiniGameSaveOptions<T>) => MiniGameSave<T>

interface NativeStorageHost {
  getStorageSync?: MiniGameStorage['get']
  setStorageSync?: MiniGameStorage['set']
  removeStorageSync?: MiniGameStorage['remove']
}

export function resolveNativeStorage(host: NativeStorageHost): MiniGameStorage | undefined {
  if (host.getStorageSync && host.setStorageSync && host.removeStorageSync) {
    return {
      get: host.getStorageSync.bind(host),
      set: host.setStorageSync.bind(host),
      remove: host.removeStorageSync.bind(host),
    }
  }
}

export function stringifySaveValue(value: unknown): string {
  const json = JSON.stringify(value)
  if (json === undefined) {
    throw new TypeError('Mini-game save did not encode to a JSON value')
  }
  return json
}

const nativeSavePrefix = 'wevu:save:v1:'

function getNativeSaveKey(key: string): string {
  if (key.startsWith(nativeSavePrefix)) {
    throw new TypeError(`Mini-game save keys must not start with ${nativeSavePrefix}`)
  }
  return nativeSavePrefix + key
}

export function createNativeJsonStorage(
  get: MiniGameStorage['get'],
  set: (key: string, json: string) => void,
  remove: MiniGameStorage['remove'],
): MiniGameStorage {
  return {
    get(key) {
      // 只有保留键内的值由适配器编码；旧键内容始终由玩法解释。
      const json = get(getNativeSaveKey(key))
      if (json === undefined || json === null || json === '') {
        return get(key)
      }
      if (typeof json !== 'string') {
        throw new TypeError(`Expected a JSON string for mini-game save: ${key}`)
      }
      return JSON.parse(json)
    },
    set: (key, value) => set(getNativeSaveKey(key), stringifySaveValue(value)),
    remove(key) {
      const storedKey = getNativeSaveKey(key)
      // 先删除旧值，避免删除新版后又读到旧存档。
      remove(key)
      remove(storedKey)
    },
  }
}

export function createGameSaveFactory(getStorage: () => MiniGameStorage | undefined): CreateMiniGameSave {
  return (key, { decode, encode, onError }) => {
    if (!key) {
      throw new TypeError('Mini-game save key must not be empty')
    }

    function run<R>(action: 'read' | 'write' | 'remove', operation: (source: MiniGameStorage) => R, fallback: R): R {
      try {
        const storage = getStorage()
        if (!storage) {
          throw new Error('Mini-game host does not provide synchronous storage')
        }
        return operation(storage)
      }
      catch (error) {
        if (onError) {
          onError(error, action)
        }
        else {
          // eslint-disable-next-line no-console
          console.warn(`Could not ${action} mini-game save: ${key}`, error)
        }
        return fallback
      }
    }

    return {
      read: () => run('read', source => decode(source.get(key)), undefined),
      write: value => run('write', (source) => {
        source.set(key, encode ? encode(value) : value)
        return true
      }, false),
      remove: () => run('remove', (source) => {
        source.remove(key)
        return true
      }, false),
    }
  }
}
