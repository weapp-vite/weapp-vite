import type { VueTransformResult } from 'wevu/compiler'
import type { NavigationBarConfig } from '../compiler/wxml'
import type { WxssTransformOptions } from '../css/wxss'
import type { WebCustomRouteValue, WebRoutingConfig } from '../runtime/polyfill/routeRuntime/history'
import type { WebResourceHintsConfig, WebSeoConfig } from '../runtime/seo'
import type { WebTabBarConfig } from '../shared/tabBar'
import type { TemplateInputOptions } from '../shared/templateInput'

export type WebPluginCustomRoutes
  = | Record<string, WebCustomRouteValue>
    | ((pages: readonly string[]) => Record<string, WebCustomRouteValue>)

export type WebPluginRoutingConfig = Omit<WebRoutingConfig, 'customRoutes'> & {
  /** 页面 pageId 到自定义短路径或别名数组的映射，支持构建期按页面列表动态生成。 */
  customRoutes?: WebPluginCustomRoutes
}

export interface WeappWebPluginOptions {
  /** 原生模板输入规则覆盖；默认按文件后缀选择，Vue SFC 生成模板固定使用 XML。 */
  templateInput?: TemplateInputOptions
  wxss?: WxssTransformOptions
  /**
   * 小程序项目的源代码根目录，默认 `<root>/src`。
   */
  srcDir?: string
  /**
   * Web 运行时的表单行为配置。
   */
  form?: {
    /**
     * 为 true 时阻止浏览器默认的表单提交，默认 true。
     */
    preventDefault?: boolean
  }
  /**
   * Web 运行时执行策略。
   */
  runtime?: {
    /**
     * 表达式与 WXS 执行模式：
     * - compat: 保持当前行为（默认）
     * - safe: 忽略解析/执行异常并告警
     * - strict: 解析/执行异常直接抛错
     */
    executionMode?: 'compat' | 'safe' | 'strict'
    /**
     * 运行时告警策略：
     * - warn: 使用 console.warn 输出（默认）
     * - error: 使用 console.error 输出
     * - off: 关闭告警输出
     *
     * dedupe 为 true 时同 key 告警仅输出一次（默认）。
     */
    warnings?: {
      level?: 'off' | 'warn' | 'error'
      dedupe?: boolean
    }
    /**
     * Web 页面视口表现。默认使用小程序设备容器，宽屏下居中显示。
     */
    viewport?: {
      mode?: 'mini-program' | 'responsive'
      maxWidth?: number
      desktopBreakpoint?: number
    }
    /** Web 路由与浏览器地址栏同步策略。 */
    routing?: WebPluginRoutingConfig
    /** 页面切换时同步浏览器 Head 的 SEO 配置。 */
    seo?: WebSeoConfig
    /** 首屏或关键资源的浏览器 Resource Hints。 */
    resourceHints?: WebResourceHintsConfig
  }
  /**
   * weapp-vite runtime provider 注入的内部绑定。
   *
   * @internal
   */
  __runtimeProvider?: {
    moduleId: string
    hmrAcceptCode?: string
  }
  /** @internal */
  __uniApp?: {
    include: string[]
  }
  /** @internal */
  __autoImportResolvers?: WebComponentResolver[]
  /**
   * 复用宿主的静态重导出解析，不在 Web 端另建一套包入口解析规则。
   * @internal
   */
  __resolveComponentExport?: (file: string, name: string, resolveId: ResolveWebModuleId) => Promise<string | undefined>
  /** @internal */
  __resolveAppConfig?: (appConfigPath: string) => Promise<Record<string, unknown> | undefined>
}

export type WebStylePreprocessOptions = Record<string, Record<string, unknown>>

export interface WebResolvedComponent {
  name: string
  from: string
  resolvedId?: string
  sourceType?: 'wevu-sfc' | 'native'
}

export type WebComponentResolver = {
  components?: Record<string, string>
  resolve?: (componentName: string, baseName: string) => WebResolvedComponent | void
} | ((componentName: string, baseName: string) => WebResolvedComponent | void)

export interface ModuleMeta {
  kind: 'app' | 'page' | 'component'
  id: string
  scriptPath: string
  templatePath?: string
  stylePath?: string
  navigationBar?: NavigationBarConfig
  sourceType?: 'native' | 'vue-sfc'
  componentTags?: Record<string, string>
}

export interface PageEntry {
  script: string
  id: string
}

export interface LayoutEntry {
  script: string
  id: string
  name: string
  tag: string
  template?: string
  style?: string
}

export interface ComponentEntry {
  script: string
  id: string
  importId?: string
}

export interface ScanResult {
  app?: string
  pages: PageEntry[]
  components: ComponentEntry[]
  layouts: LayoutEntry[]
  tabBar?: WebTabBarConfig
}

export interface ScanState {
  resolveComponentExport?: WeappWebPluginOptions['__resolveComponentExport']
  moduleMeta: Map<string, ModuleMeta>
  pageNavigationMap: Map<string, NavigationBarConfig>
  templateComponentMap: Map<string, Record<string, string>>
  templatePathSet: Set<string>
  componentTagMap: Map<string, string>
  appNavigationDefaults: NavigationBarConfig
  appComponentTags: Record<string, string>
  sfcResults: Map<string, VueTransformResult>
  scanResult: ScanResult
}

export type WarnFn = (message: string) => void
export type ResolveWebModuleId = (source: string, importer?: string) => Promise<string | undefined>
export type ResolveWebAutoImportTag = (tag: string, importer: string) => Promise<WebResolvedComponent | undefined>
