import type { SFCStyleBlock } from 'vue/compiler-sfc'
import type { AstEngineName } from '../../../../ast/types'
import type { WevuRuntimeCapabilityMetadata } from '../../../../runtimeCapabilities'
import type { WevuBindingManifestV1, WevuRuntimeBindingManifestMode } from '../../../../types/bindingManifest'
import type { ComponentStyleOptions } from '../../../../types/componentStyleOptions'
import type { CompilerDiagnostic } from '../../../../types/diagnostics'
import type { JsonConfig, JsonMergeContext, JsonMergeStrategy } from '../../../../types/json'
import type { CompilerAppShell, CompilerPageLayoutPlan } from '../../../../types/pageLayout'
import type { WevuDefaults } from '../../../../types/wevu'
import type { EncodedSourceMapLike } from '../../../../utils/sourcemap'
import type { ResolveSfcBlockSrcOptions } from '../../../utils/vueSfc'
import type { TemplateCompileOptions, TemplateCompileResult } from '../../compiler/template'
import type { NativeSlotContextAnalysisCache } from './nativeSlotContext/index'

export interface ResolvedUsingComponentInfo {
  from?: string
  resolvedId?: string
  sourceType?: 'wevu-sfc' | 'native'
}

export type ResolvedUsingComponentPath = string | ResolvedUsingComponentInfo

/**
 * Vue 单文件组件转换结果。
 */
export interface VueTransformResult {
  script?: string
  scriptMap?: EncodedSourceMapLike | null
  template?: string
  style?: string
  config?: string
  bindingManifest?: WevuBindingManifestV1
  diagnostics?: CompilerDiagnostic[]
  cssModules?: Record<string, Record<string, string>>
  scopedSlotComponents?: TemplateCompileResult['scopedSlotComponents']
  slotFallbackWrapperComponent?: TemplateCompileResult['slotFallbackWrapperComponent']
  componentGenerics?: TemplateCompileResult['componentGenerics']
  classStyleWxs?: boolean
  meta?: {
    /** 原始模板标签与源码位置，沿用编译诊断的内联及外部块归属。@internal */
    templateTags?: TemplateCompileResult['sourceTags']
    routeConfig?: JsonMergeContext['routeConfig']
    pageMeta?: JsonMergeContext['pageMeta']
    /** @internal */
    componentStyleOptions?: ComponentStyleOptions
    /** 已解析模板和计算绑定的注册签名；包含外部模板与静态 JSX 展开。@internal */
    templateRegistrationSignature?: string
    /** @internal */
    runtimeCapabilities?: WevuRuntimeCapabilityMetadata
    hasScriptSetup?: boolean
    hasSetupOption?: boolean
    jsonMacroHash?: string
    defineOptionsHash?: string
    sfcSrcDeps?: string[]
    /** 模板和脚本外部块的编译输入，变化时必须失效完整编译结果。@internal */
    sfcSrcCompilationDeps?: string[]
    /** 原生插槽上下文分析读取的源码依赖，变化时必须重新编译引用方。@internal */
    nativeSlotContextDeps?: string[]
    /** props 键集合分析读取的源码依赖，变化时必须重新编译引用方。@internal */
    propsAnalysisDeps?: string[]
    /** 已解析样式中的 CSS 变量表达式快照。@internal */
    cssVars?: string[]
    styleBlocks?: SFCStyleBlock[]
    /**
     * JSON-only HMR 重算所需的稳定编译输入。
     *
     * @internal
     */
    jsonConfigCache?: {
      autoImportTagsMap?: Record<string, string>
      autoUsingComponentsMap: Record<string, string>
    }
    jsxDynamicIslands?: Array<{
      id: string
      expression: string
      reason: 'closure' | 'dynamic-component' | 'dynamic-spread' | 'spread-child' | 'unsupported-import' | 'unsupported-call'
      captures: string[]
    }>
    /**
     * JSX 模板静态展开时读取的源码依赖。
     *
     * @internal
     */
    jsxDependencies?: string[]
  }
}

/**
 * 自动生成 usingComponents 选项。
 */
export interface AutoUsingComponentsOptions {
  enabled?: boolean
  resolveUsingComponentPath?: (
    importSource: string,
    importerFilename: string,
    info?: {
      localName: string
      importedName?: string
      kind: 'default' | 'named'
    },
  ) => Promise<ResolvedUsingComponentPath | undefined>
  warn?: (message: string) => void
}

/**
 * 自动导入模板标签组件选项。
 */
export interface AutoImportTagsOptions {
  enabled?: boolean
  resolveUsingComponent?: (
    tag: string,
    importerFilename: string,
  ) => Promise<({ name: string, from: string } & ResolvedUsingComponentInfo) | undefined>
  warn?: (message: string) => void
}

export interface VueSfcStaticComponentMeta {
  componentName?: string
  isMiniProgramComponent: boolean
}

/**
 * 编译 Vue SFC 的选项集合。
 */
export interface CompileVueFileOptions {
  /** 页面首次 setup 前选择渲染后端；默认 legacy，首版原生目标为 TT V2。 */
  renderer?: 'legacy' | 'auto' | 'native-dom'
  /**
   * 是否启用 setup 首帧渲染屏障；默认开启。
   * 关闭后退回静态初值直接渲染，依赖 setup 的组件属性可能在首帧传入空值。
   */
  setupInitialRenderBarrier?: boolean
  astEngine?: AstEngineName
  isPage?: boolean
  isApp?: boolean
  /**
   * 是否把组件注册交给上层逻辑入口，当前模块仅导出组件选项。
   */
  skipComponentTransform?: boolean
  /**
   * 是否压缩生成的 wevu 脚本输出。
   */
  minify?: boolean
  /**
   * 是否生成脚本 sourcemap。默认开启；构建工具可在未启用 sourcemap 时显式关闭以减少 codegen 成本。
   */
  sourceMap?: boolean
  /**
   * 是否根据绑定清单自动合并 setData.pick。
   */
  autoSetDataPick?: boolean
  /**
   * 在开发期保持 CSS 变量运行时依赖与导出形状稳定。
   *
   * @internal
   */
  stabilizeCssVarsRuntime?: boolean
  /**
   * 绑定清单中记录的源码文件名；默认使用当前编译文件名。
   */
  bindingManifestSourceFile?: string
  /**
   * 注入组件脚本的 Binding Manifest 精简级别；默认仅保留运行时必要字段。
   */
  runtimeBindingManifest?: WevuRuntimeBindingManifestMode
  /**
   * 构建工具预先解析的可序列化页面布局计划。
   */
  pageLayout?: CompilerPageLayoutPlan
  /**
   * 页面布局外层的应用外壳。
   */
  appShell?: CompilerAppShell
  warn?: (message: string) => void
  autoUsingComponents?: AutoUsingComponentsOptions
  autoImportTags?: AutoImportTagsOptions
  template?: TemplateCompileOptions
  style?: {
    /**
     * 保留 Vue deep 选择器，交由目标平台的最终 CSS 阶段处理。
     */
    preserveDeepSelectors?: boolean
    /**
     * 是否在当前阶段改写 scoped 选择器。预处理语言应由最终 CSS 管线完成隔离时可关闭。
     */
    transformScoped?: boolean
    /**
     * 按预处理语言传递的 Vite CSS 预处理选项。
     */
    preprocessOptions?: Record<string, Record<string, unknown>>
  }
  json?: {
    kind?: 'app' | 'page' | 'component'
    defaults?: JsonConfig['defaults']
    mergeStrategy?: JsonMergeStrategy
  }
  sfcSrc?: ResolveSfcBlockSrcOptions
  /** JSX/TSX 跨文件静态展开的同步源码读取；未提供时读取磁盘。 */
  jsx?: {
    readFile?: (filename: string) => string
    /** 宿主选定的真实源码路径；虚拟模块和运行时依赖不参与静态展开。 */
    resolveId?: (source: string, importer: string) => Promise<string | undefined>
    /** 仅在宿主明确识别为工具模块时关闭默认导出的组件入口转换。 */
    componentEntry?: boolean
  }
  wevuDefaults?: WevuDefaults
  /**
   * 缓存被当前 SFC 引用的 Vue 组件静态元信息，避免重复读取和解析同一组件。
   */
  componentMetaCache?: Map<string, Promise<VueSfcStaticComponentMeta>>
  /** 原生插槽上下文分析的单文件事实缓存，不缓存传递闭包。@internal */
  nativeSlotContextCache?: NativeSlotContextAnalysisCache
}
