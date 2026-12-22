import type { WebPluginCustomRoutes, WebPluginRoutingConfig } from '@weapp-vite/web/plugin'
import type { Root } from 'postcss'
import type { ModuleNode, Plugin, UserConfig, ViteDevServer } from 'vite'
import { weappWebPlugin } from '@weapp-vite/web/plugin'
import postcss from 'postcss'
import { expectAssignable, expectError, expectType } from 'tsd'

const plugin = weappWebPlugin()
expectAssignable<Plugin>(weappWebPlugin({ wxss: { pxPerRpx: 0.25, designWidth: 375, rpxVar: '--custom-rpx' } }))
expectAssignable<Plugin>(weappWebPlugin({
  runtime: {
    routing: {
      mode: 'history',
      base: '/mini',
      customRoutes: {
        'pages/index/index': '/',
        'pages/detail/index': ['/detail', '/d'],
      },
      redirects: {
        '/old-detail': '/detail',
      },
    },
  },
}))
const dynamicCustomRoutes: WebPluginCustomRoutes = pages => Object.fromEntries(pages.map(id => [id, `/${id}`]))
const dynamicRoutingConfig: WebPluginRoutingConfig = {
  mode: 'hash',
  customRoutes: dynamicCustomRoutes,
  redirects: { '/legacy': '/' },
}
expectAssignable<Plugin>(weappWebPlugin({ runtime: { routing: dynamicRoutingConfig } }))
expectError(weappWebPlugin({ runtime: { routing: { customRoutes: { 'pages/index/index': 123 } } } }))
expectError(weappWebPlugin({ runtime: { routing: { redirects: { '/old': 123 } } } }))
expectError(weappWebPlugin({ wxss: { pxPerRpx: '0.25' } }))
expectError(weappWebPlugin({ wxss: { rpxVar: 1 } }))
const processor = postcss([])
function transform(root: Root) {
  root.walkDecls(() => {})
}
const config: UserConfig = {
  css: {
    postcss: {
      plugins: [processor, transform, { postcss: processor }, { postcssPlugin: 'existing' }],
    },
  },
}

expectAssignable<Plugin>(plugin)
expectAssignable<UserConfig | void>(plugin.config!.call({}, config))
expectError(plugin.config!.call({}, { css: { postcss: { plugins: [{ unsupported: true }] } } }))

declare const server: ViteDevServer
expectType<void>(plugin.configureServer!(server))

type PluginServer = Parameters<NonNullable<typeof plugin.configureServer>>[0]
declare const pluginServer: PluginServer
declare const module: ModuleNode
const graph = pluginServer.moduleGraph!
expectType<ModuleNode | undefined>(graph.getModuleById('entry'))
expectType<Set<ModuleNode> | undefined>(graph.getModulesByFile('entry.js'))
expectType<void>(graph.invalidateModule(module))
expectError(graph.invalidateModule({}))
