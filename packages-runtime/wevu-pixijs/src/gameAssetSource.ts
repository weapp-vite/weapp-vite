import type { DownloadMiniGameAsset } from './gameDownloads'

/** 字符串沿用宿主的素材路径；对象显式加载远程 HTTPS 素材。 */
export type MiniGameAssetSource = string | Readonly<{ url: string }>

export function isHttpsAssetUrl(url: string): boolean {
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

export type ReadDownloadedGameAsset = <T>(url: string, readLocal: (path: string) => T | PromiseLike<T>) => Promise<T>

/** 将宿主的临时路径交给素材读取器，不在停止后开始读取。 */
export function createDownloadedGameAssetReader(download: DownloadMiniGameAsset, isStopped: () => boolean): ReadDownloadedGameAsset {
  return async (url, readLocal) => {
    const path = await download(url)
    if (isStopped()) {
      throw new Error(`Game stopped before reading asset: ${url}`)
    }
    return readLocal(path)
  }
}
