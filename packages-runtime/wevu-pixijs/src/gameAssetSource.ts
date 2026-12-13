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

export function remoteGameAssetUrl(source: Exclude<MiniGameAssetSource, string>): string {
  const url = source?.url
  if (typeof url !== 'string' || !isHttpsAssetUrl(url)) {
    throw new TypeError('Remote game assets require an absolute HTTPS URL')
  }
  return url
}

export function isGameAssetCandidateList(source: MiniGameAssetSource | readonly MiniGameAssetSource[]): source is readonly MiniGameAssetSource[] {
  return Array.isArray(source)
}

type GameAssetCandidateKind = 'image' | 'font' | 'sprite atlas'
type AssetOwner = 'game' | 'scene'

export function collectGameAssetCandidates(sources: readonly MiniGameAssetSource[], kind: GameAssetCandidateKind, owner: AssetOwner = 'game') {
  if (sources.length === 0) {
    throw new TypeError(`${owner === 'scene' ? 'Scene' : 'Game'} ${kind} candidates must not be empty`)
  }
  const candidates = new Set<MiniGameAssetSource>()
  let remoteUrls: Set<string> | undefined
  for (const source of sources) {
    if (owner === 'scene' && (typeof source !== 'string' || source.length === 0)) {
      throw new TypeError(`Scene ${kind} candidates must be non-empty strings`)
    }
    if (typeof source === 'string') {
      if (source.length === 0) {
        throw new TypeError(`Game ${kind} candidates must be non-empty strings or HTTPS sources`)
      }
      candidates.add(source)
    }
    else {
      const url = remoteGameAssetUrl(source)
      const urls = remoteUrls ??= new Set()
      if (!urls.has(url)) {
        urls.add(url)
        candidates.add({ url })
      }
    }
  }
  return candidates
}

export function failedGameAssetCandidates(kind: GameAssetCandidateKind, candidates: Set<MiniGameAssetSource>, failures: unknown[] | undefined, owner: AssetOwner = 'game'): Error {
  const paths = Array.from(candidates, source => typeof source === 'string' ? source : source.url)
  return Object.assign(new Error(`Failed to load all ${owner} ${kind} candidates: ${paths.join(', ')}`), { cause: failures })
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
