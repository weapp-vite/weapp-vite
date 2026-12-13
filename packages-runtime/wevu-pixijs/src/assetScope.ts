import type { MiniGameDownloadSignal } from './gameDownloads'

/** 组合加载器可以订阅资源作用域，无须调用方转接信号。 */
export const assetScopeSignal = Symbol('wevu.assetScopeSignal')

export interface AssetScope {
  readonly [assetScopeSignal]?: MiniGameDownloadSignal
}
