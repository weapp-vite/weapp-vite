import type { AssetBundleOptions, LoadAssetBundle } from './assetBundles'
import type { createGameSubpackages, MiniGameSubpackageOptions } from './gameSubpackages'
import { createAssetBundles } from './assetBundles'

export interface MiniGameBundleOptions extends AssetBundleOptions {
  /** 支持分包的小游戏先加载此包；H5、App WebView 和抖音旧整包直接读取素材。 */
  subpackage?: string
  /** 只报告宿主提供的分包下载进度，素材是否就绪以 Promise 为准。 */
  onPackageProgress?: MiniGameSubpackageOptions['onProgress']
}

/** 按键加载一组素材；可先等待分包，再并行执行素材加载器。 */
export type LoadMiniGameBundle = LoadAssetBundle<MiniGameBundleOptions>

export function createGameBundles(
  { loadSubpackage }: Pick<ReturnType<typeof createGameSubpackages>, 'loadSubpackage'>,
  isStopped: () => boolean,
  usesNativeSubpackages: boolean,
) {
  return createAssetBundles<MiniGameBundleOptions>(isStopped, 'game', (options, prepare) => {
    const subpackage = options.subpackage
    if (subpackage === undefined) {
      return
    }
    if (!usesNativeSubpackages) {
      if (!subpackage) {
        throw new TypeError('Mini-game subpackage name or root must not be empty')
      }
      return
    }
    const onProgress = options.onPackageProgress
    return prepare(signal => loadSubpackage(subpackage, onProgress || signal ? { onProgress, signal } : undefined))
  })
}
