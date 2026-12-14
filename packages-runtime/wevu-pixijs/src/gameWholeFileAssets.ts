import type { MiniGameOptions } from './game'

export interface WholeGameFileSystem {
  readFile: (options: {
    filePath: string
    encoding?: 'utf8'
    success: (result: { data: string | ArrayBuffer }) => void
    fail: (error: { errMsg: string }) => void
  }) => void
}

/** 将不提供原生区间读取的小游戏文件系统接入共享素材服务。 */
export function createWholeFileAssetReaders(
  getFiles: (() => WholeGameFileSystem) | undefined,
  platform: string,
): Pick<MiniGameOptions, 'readAssetText' | 'readAssetBytes'> {
  if (!getFiles) {
    return {}
  }
  const readFile = (path: string, encoding?: 'utf8') => new Promise<string | ArrayBuffer>((resolve, reject) => {
    getFiles().readFile({
      filePath: path.startsWith('./') ? path.slice(2) : path,
      ...(encoding && { encoding }),
      success: ({ data }) => resolve(data),
      fail: ({ errMsg }) => reject(new Error(`Could not read ${platform} game asset "${path}": ${errMsg}`)),
    })
  })
  return {
    async readAssetText(path) {
      const data = await readFile(path, 'utf8')
      if (typeof data !== 'string') {
        throw new TypeError(`Expected UTF-8 text for game asset: ${path}`)
      }
      return data
    },
    async readAssetBytes(path, range) {
      const data = await readFile(path)
      if (typeof data === 'string') {
        throw new TypeError(`Expected ArrayBuffer for game asset: ${path}`)
      }
      const position = range?.position ?? 0
      const length = range?.length
      return position || length !== undefined
        ? data.slice(position, length === undefined ? undefined : position + length)
        : data
    },
  }
}
