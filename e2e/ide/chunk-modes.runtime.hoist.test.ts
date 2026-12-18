import type { RuntimeMatrixCase } from './chunk-modes.runtime.shared'
import { chunkMatrixCases, markers, runtimeBaseRoutes, selectIdeRuntimeChunkMatrixCases } from '../chunk-modes.matrix'
import { createChunkModesRuntimeSuite, withBaseRoutes } from './chunk-modes.runtime.shared'

const hoistCases = selectIdeRuntimeChunkMatrixCases(chunkMatrixCases)
  .filter(item => item.strategy === 'hoist')

const lazyMainVendorRegression: RuntimeMatrixCase = {
  id: 'hoist-common-none-preserve',
  env: {
    WEAPP_CHUNK_STRATEGY: 'hoist',
    WEAPP_CHUNK_MODE: 'common',
    WEAPP_CHUNK_OVERRIDE: 'none',
    WEAPP_CHUNK_DYNAMIC: 'preserve',
  },
  routes: [
    runtimeBaseRoutes[0]!,
    {
      route: '/packageA/pages/lazy-vendor',
      readyText: 'chunk modes lazy vendor',
      expectedTokens: [`vendor:${markers.vendor}`],
    },
    {
      route: '/packageA/pages/direct-vendor',
      readyText: 'chunk modes direct vendor',
      expectedTokens: [markers.vendor],
    },
  ],
}

createChunkModesRuntimeSuite(
  'e2e app: chunk-modes runtime hoist matrix',
  [...withBaseRoutes(hoistCases), lazyMainVendorRegression],
)
