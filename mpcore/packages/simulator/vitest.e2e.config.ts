import path from 'node:path'
import process from 'node:process'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { createFormattingFiles } from '../../../e2e/utils/formattingProject'
import { createNativeTopologyFiles } from './test/helpers/nativeTopology'
import { createProductionMountFiles } from './test/helpers/productionMount'
import { createPropsProjectionFiles } from './test/helpers/propsProjection'
import { createRouterBootstrapFiles } from './test/helpers/routerBootstrap'
import { createRuntimePruningFiles } from './test/helpers/runtimePruning'
import { createRuntimePublicFactoryFiles } from './test/helpers/runtimePublicFactory'
import { createRuntimeValueSnapshotFiles } from './test/helpers/runtimeValueSnapshot'
import { createSetDataPhaseFiles } from './test/helpers/setDataPhases'
import { createSqliteWasmFiles } from './test/helpers/sqliteWasmFiles'
import { createStatefulAppBootstrapFiles } from './test/helpers/statefulAppBootstrap'
import { createStatefulBatchDeliveryFiles } from './test/helpers/statefulBatchDelivery'
import { createStatefulNativeComponentFiles } from './test/helpers/statefulNativeComponent'
import { createStatefulNativeEntryReplayFiles } from './test/helpers/statefulNativeEntryReplay'
import { createStatefulNativePageFiles } from './test/helpers/statefulNativePage'
import { createStatefulStoreBindingFiles } from './test/helpers/statefulStoreBindings'
import { createStatefulVueComponentFiles } from './test/helpers/statefulVueComponent'
import { createStoreDefinitionReloadFiles } from './test/helpers/storeDefinitionReload'
import { createStoreHmrFiles } from './test/helpers/storeHmr'
import { createStoreLifecycleFiles } from './test/helpers/storeLifecycle'
import { createWebCryptoFiles } from './test/helpers/webCrypto'

const simulatorRoot = import.meta.dirname
const demoWebRoot = path.resolve(simulatorRoot, '../../demos/web')
const mpcoreRoot = path.resolve(simulatorRoot, '../..')

export default defineConfig({
  root: demoWebRoot,
  tsconfig: path.resolve(demoWebRoot, 'tsconfig.json'),
  optimizeDeps: {
    include: [
      '@shikijs/engine-javascript',
      '@shikijs/langs/css',
      '@shikijs/langs/html',
      '@shikijs/langs/javascript',
      '@shikijs/langs/json',
      '@shikijs/langs/xml',
      '@shikijs/themes/github-dark-default',
      '@shikijs/themes/github-light-default',
      'shiki/core',
      'tailwind-merge',
      'tailwind-variants',
    ],
    rolldownOptions: {
      // 依赖扫描使用 Rolldown 的独立配置，避免扫描无关应用的 solution references。
      tsconfig: false,
    },
  },
  plugins: [vue(), tailwindcss(), {
    name: 'stateful-native-component-fixture',
    resolveId(id) {
      if (id === 'virtual:web-crypto-fixture') {
        return `\0${id}`
      }
      if (id === 'virtual:sqlite-wasm-fixture') {
        return `\0${id}`
      }
      if (id === 'virtual:formatting-semantics-fixture') {
        return `\0${id}`
      }
      if (id === 'virtual:stateful-native-entry-replay-fixture') {
        return `\0${id}`
      }
      if (id === 'virtual:production-mount-fixture') {
        return `\0${id}`
      }
      if (id === 'virtual:props-projection-fixture') {
        return `\0${id}`
      }
      if (id === 'virtual:merge-models-projection-fixture') {
        return `\0${id}`
      }
      if (id === 'virtual:native-topology-fixture') {
        return `\0${id}`
      }
      if (id === 'virtual:stateful-batch-delivery-fixture') {
        return `\0${id}`
      }
      if (id === 'virtual:runtime-pruning-fixture') {
        return `\0${id}`
      }
      if (id === 'virtual:store-definition-reload-fixture') {
        return `\0${id}`
      }
      if (id === 'virtual:store-hmr-fixture' || id === 'virtual:stateful-store-binding-fixture' || id === 'virtual:runtime-value-snapshot-fixture' || id === 'virtual:set-data-phases-fixture') {
        return `\0${id}`
      }
      if (id === 'virtual:store-lifecycle-fixture' || id === 'virtual:stateful-native-component-fixture' || id === 'virtual:stateful-vue-component-fixture' || id === 'virtual:stateful-native-page-fixture' || id === 'virtual:stateful-app-bootstrap-fixture' || id === 'virtual:router-bootstrap-fixture') {
        return `\0${id}`
      }
    },
    async load(id) {
      if (id === '\0virtual:web-crypto-fixture') {
        return `export default ${JSON.stringify(await createWebCryptoFiles())}`
      }
      if (id === '\0virtual:sqlite-wasm-fixture') {
        const files = (await createSqliteWasmFiles()).map(([file, content]) => [file, typeof content === 'string' ? content : [...new Uint8Array(content)]])
        return `export default ${JSON.stringify(files)}`
      }
      if (id === '\0virtual:formatting-semantics-fixture') {
        return `export default ${JSON.stringify(await createFormattingFiles())}`
      }
      if (id === '\0virtual:stateful-native-entry-replay-fixture') {
        return `export default ${JSON.stringify(await createStatefulNativeEntryReplayFiles())}`
      }
      if (id === '\0virtual:production-mount-fixture') {
        return `export default ${JSON.stringify(await createProductionMountFiles())}`
      }
      if (id === '\0virtual:props-projection-fixture') {
        return `export default ${JSON.stringify(await createPropsProjectionFiles())}`
      }
      if (id === '\0virtual:merge-models-projection-fixture') {
        return `export default ${JSON.stringify(await createPropsProjectionFiles(undefined, 1295))}`
      }
      if (id === '\0virtual:native-topology-fixture') {
        return `export default ${JSON.stringify(createNativeTopologyFiles())}`
      }
      if (id === '\0virtual:stateful-batch-delivery-fixture') {
        return `export default ${JSON.stringify(createStatefulBatchDeliveryFiles())}`
      }
      if (id === '\0virtual:runtime-pruning-fixture') {
        const [pruned, publicFactory] = await Promise.all([createRuntimePruningFiles(), createRuntimePublicFactoryFiles()])
        return `export default ${JSON.stringify(pruned)}; export const publicFactorySources = ${JSON.stringify(publicFactory)}`
      }
      if (id === '\0virtual:store-definition-reload-fixture') {
        return `export default ${JSON.stringify(await createStoreDefinitionReloadFiles())}`
      }
      if (id === '\0virtual:set-data-phases-fixture') {
        return `export default ${JSON.stringify(await createSetDataPhaseFiles())}`
      }
      if (id === '\0virtual:runtime-value-snapshot-fixture') {
        return `export default ${JSON.stringify(await createRuntimeValueSnapshotFiles())}`
      }
      if (id === '\0virtual:stateful-store-binding-fixture') {
        return `export default ${JSON.stringify(await createStatefulStoreBindingFiles())}`
      }
      if (id === '\0virtual:store-hmr-fixture') {
        return `export default ${JSON.stringify(await createStoreHmrFiles())}`
      }
      if (id === '\0virtual:store-lifecycle-fixture') {
        return `export default ${JSON.stringify(await createStoreLifecycleFiles())}`
      }
      if (id === '\0virtual:router-bootstrap-fixture') {
        return `export default ${JSON.stringify(await createRouterBootstrapFiles())}`
      }
      if (id === '\0virtual:stateful-app-bootstrap-fixture') {
        return `export default ${JSON.stringify(await createStatefulAppBootstrapFiles())}`
      }
      if (id === '\0virtual:stateful-native-component-fixture') {
        return `export default ${JSON.stringify(createStatefulNativeComponentFiles())}`
      }
      if (id === '\0virtual:stateful-native-page-fixture') {
        return `export default ${JSON.stringify(createStatefulNativePageFiles())}`
      }
      if (id === '\0virtual:stateful-vue-component-fixture') {
        return `export default ${JSON.stringify(await createStatefulVueComponentFiles())}`
      }
    },
  }],
  server: {
    fs: {
      allow: [
        mpcoreRoot,
        path.resolve(simulatorRoot, '../../../e2e/utils/formattingContract.ts'),
        path.resolve(simulatorRoot, '../../../e2e/utils/requestClientsRealWebSocketProbe.ts'),
        path.resolve(simulatorRoot, '../../../e2e-apps/github-issues/src/pages/css-nested-vars'),
        path.resolve(simulatorRoot, '../../../e2e-apps/github-issues/fixtures/issue-1235/src'),
        path.resolve(simulatorRoot, '../../../e2e-apps/github-issues/fixtures/selector-query-boundary/src'),
        path.resolve(simulatorRoot, '../../../e2e-apps/github-issues/fixtures/native-scroll-offset-units/src'),
        path.resolve(simulatorRoot, '../../../e2e-apps/github-issues/fixtures/navigation-event-channel/src'),
      ],
    },
    warmup: {
      clientFiles: [path.resolve(simulatorRoot, './e2e/statefulVueComponent.e2e.test.ts')],
    },
  },
  test: {
    attachmentsDir: path.resolve(simulatorRoot, '../../../docs/reports/simulator-browser'),
    include: [path.resolve(simulatorRoot, './e2e/**/*.e2e.test.ts').replaceAll('\\', '/')],
    testTimeout: 180_000,
    hookTimeout: 180_000,
    globals: true,
    fileParallelism: false,
    browser: {
      enabled: true,
      provider: playwright({
        launchOptions: process.env.WEAPP_VITE_WEB_E2E_CHANNEL
          ? { channel: process.env.WEAPP_VITE_WEB_E2E_CHANNEL }
          : undefined,
      }),
      headless: true,
      instances: [
        {
          browser: 'chromium',
        },
      ],
    },
  },
})
