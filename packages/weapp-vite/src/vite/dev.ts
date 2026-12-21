import type { InlineConfig, PluginOption } from 'vite'
import type { WeappBuildSession } from './session'
import { WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY } from '@weapp-core/constants'
import { createDevModuleGraphPlugin } from '../moduleGraph/devProvider'
import { notifyDevModuleGraphHost } from '../moduleGraph/host'
import { createPackageImportsQueryPlugin } from '../plugins/packageImports'
import { getHmrRuntimeSession } from '../runtime/hmrRuntimeSession'
import { createDevWatchIgnored, resolvePollingWatchOptions } from '../runtime/watch/options'

/** 宿主仅提供依赖图和服务生命周期；小程序快照沿用原生构建落盘。 */
export function prepareDevHostConfig(session: WeappBuildSession, merged: InlineConfig, user: InlineConfig): { plugins: PluginOption[], config: InlineConfig } {
  const ctx = session.context
  const { projectConfigOutput } = getHmrRuntimeSession(ctx)
  const mergedWatch = merged.server?.watch
  const userWatch = user.server?.watch
  const requestedWatch = userWatch !== undefined ? userWatch : mergedWatch
  const watch = requestedWatch === null
    ? null
    : {
        ...(mergedWatch && typeof mergedWatch === 'object' ? mergedWatch : {}),
        ...(userWatch && typeof userWatch === 'object' ? userWatch : {}),
        ...resolvePollingWatchOptions(ctx.configService),
      }
  if (session.statefulController) {
    const { plugins: _plugins, configFile: _configFile, ...normalized } = merged
    return {
      plugins: [...session.statefulController.plugins, ...(merged.plugins ?? [])],
      config: {
        ...normalized,
        logLevel: user.logLevel,
        customLogger: user.customLogger,
        appType: 'custom',
        define: {
          ...merged.define,
          App: `globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)}].App`,
          Page: `globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)}].Page`,
        },
        optimizeDeps: { noDiscovery: true, include: [], entries: [] },
        experimental: { ...merged.experimental, bundledDev: true },
        server: {
          ...merged.server,
          ...user.server,
          // bundledDev 已隔离源码 HMR；保留宿主对配置与环境文件的原生重启。
          hmr: user.server?.hmr,
          watch: watch && {
            ...watch,
            ignored: createDevWatchIgnored(ctx.configService.cwd, ctx.configService.outDir, watch.ignored, [], ctx.configService, projectConfigOutput),
          },
        },
        build: { ...merged.build, watch: undefined, write: false },
      } satisfies InlineConfig,
    }
  }
  return {
    plugins: [createDevModuleGraphPlugin(ctx, merged, change => notifyDevModuleGraphHost(ctx, change)), createPackageImportsQueryPlugin()],
    config: {
      root: ctx.configService.cwd,
      appType: 'custom',
      resolve: merged.resolve,
      define: merged.define,
      // 上一代 bundled-dev 配置不能在原生重启合并时重新启用 stateful 引擎。
      experimental: { ...merged.experimental, bundledDev: false },
      optimizeDeps: { noDiscovery: true, include: [], entries: [] },
      server: {
        watch: watch && {
          ...watch,
          ignored: createDevWatchIgnored(ctx.configService.cwd, ctx.configService.outDir, watch.ignored, [], ctx.configService, projectConfigOutput),
        },
      },
      // classic 回退仍须沿用原生输出配置，例如 weapp.jsFormat=esm。
      // 只关闭 bundler 自带 watch，原生文件发布由宿主生命周期负责。
      build: { ...merged.build, watch: undefined, write: true },
    } satisfies InlineConfig,
  }
}
