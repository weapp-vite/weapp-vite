import type { OutputBundle } from 'rolldown'
import type { Plugin } from 'vite'
import type { CorePluginState } from '../../helpers'
import { captureNativeEntryAssetOwners } from '../../../utils/nativeEntryAssetOwners'
import { filterPluginBundleOutputs } from '../../helpers'
import { capturePreConsumerOutputFileNames } from './preConsumerOutputs'

/**
 * 原生入口资产所有权供后续消费插件（如 Vue 模板发射）读取，必须先于它们建立；
 * 本代所有权记录的是裁剪前的输出图，与核心产物收尾所处的 hook 阶段无关。
 */
export function createNativeEntryAssetOwnersPlugin(state: CorePluginState): Plugin {
  const { ctx } = state
  const isPluginBuild = state.buildTarget === 'plugin'
  return {
    name: 'weapp-vite:entry-asset-owners',
    enforce: 'pre',
    generateBundle(this: any, options: any, bundle: any) {
      ctx.moduleGraphService?.bindBuildContext(state, this)
      ctx.moduleGraphService?.bindPluginContext(state, this)
      capturePreConsumerOutputFileNames(state, bundle as OutputBundle)
      const nativeAssetBundle = isPluginBuild ? { ...bundle } as OutputBundle : bundle as OutputBundle
      if (isPluginBuild) {
        filterPluginBundleOutputs(nativeAssetBundle, ctx.configService)
      }
      captureNativeEntryAssetOwners(ctx, this.environment, options, nativeAssetBundle)
    },
  }
}
