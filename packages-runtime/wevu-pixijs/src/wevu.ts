import type { GraphicsPageOptions } from './page'
import { onHide, onReady, onResize, onShow, onUnload } from 'wevu'
import { createGraphicsPage } from './page'

const pageHooks = { onReady, onShow, onHide, onUnload, onResize }

/** 在 Wevu 页面的同步 setup 中使用画布场景，无需手动注册页面生命周期。 */
export function useGraphicsPage(options?: GraphicsPageOptions): ReturnType<typeof createGraphicsPage> {
  return createGraphicsPage(pageHooks, options)
}
