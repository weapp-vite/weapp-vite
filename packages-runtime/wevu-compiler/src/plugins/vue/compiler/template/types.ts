import type { AstEngineName } from '@weapp-vite/ast'
import type { Expression } from '@weapp-vite/ast/babelTypes'
import type { WevuRuntimeCapabilityMetadata } from '../../../../runtimeCapabilities'
import type { WevuBindingManifestV1, WevuRuntimeBindingManifestMode } from '../../../../types/bindingManifest'
import type { CompilerDiagnostic, SourceSpan } from '../../../../types/diagnostics'
import type { BaseLibraryCompileContext, BaseLibraryHintState } from '../../../../utils/baseLibrary'
import type { EncodedSourceMapLike } from '../../../../utils/sourcemap'
import type { TemplateScriptModules } from '../../../../utils/templateScriptModules'
import type { MiniProgramPlatform } from './platform'

export type FunctionPropNameMatcher = string | RegExp

/**
 * 作用域插槽组件资源描述。
 */
export interface ScopedSlotComponentAsset {
  id: string
  componentName: string
  hostComponentName?: string
  slotKey: string
  template: string
  script: string
  scriptMap?: EncodedSourceMapLike | null
  bindingManifest: WevuBindingManifestV1
  componentGenerics?: Record<string, true>
  classStyleWxs?: boolean
  inlineExpressions?: InlineExpressionAsset[]
  templateRefs?: TemplateRefBinding[]
  layoutHosts?: LayoutHostBinding[]
  /** @internal */
  runtimeCapabilities?: WevuRuntimeCapabilityMetadata
}

/**
 * 内联表达式资源描述。
 */
export interface InlineExpressionIndexBindingAsset {
  key: string
  binding: string
}

/**
 * 内联表达式作用域恢复器描述。
 */
export interface InlineExpressionScopeResolverAsset {
  key: string
  expression: string
}

/**
 * 内联表达式生成函数的参数名。
 */
export interface InlineExpressionParameterNames {
  context: string
  scope: string
  event: string
}

/**
 * 内联表达式资源描述。
 */
export interface InlineExpressionAsset {
  id: string
  expression: string
  scopeKeys: string[]
  /** @internal */
  parameterNames: InlineExpressionParameterNames
  /** 编译器生成的 helper 局部名称，由脚本生成器绑定到对应运行时导入。@internal */
  runtimeHelpers?: { unref?: string }
  indexBindings?: InlineExpressionIndexBindingAsset[]
  scopeResolvers?: InlineExpressionScopeResolverAsset[]
}

/**
 * 模板编译结果。
 */
export interface TemplateCompileResult {
  code: string
  diagnostics: CompilerDiagnostic[]
  /** 原始模板 AST 的标签位置，供宿主诊断使用，不对应生成的 WXML。@internal */
  sourceTags?: Array<{ tag: string, resolvedTag: string, filename: string, loc?: SourceSpan, navigatorChildLoc?: SourceSpan }>
  bindingManifest: WevuBindingManifestV1
  scopedSlotComponents?: ScopedSlotComponentAsset[]
  slotFallbackWrapperComponent?: SlotFallbackWrapperComponentAsset
  componentGenerics?: Record<string, true>
  classStyleRuntime?: ClassStyleRuntime
  classStyleBindings?: ClassStyleBinding[]
  classStyleWxs?: boolean
  templateRefs?: TemplateRefBinding[]
  layoutHosts?: LayoutHostBinding[]
  inlineExpressions?: InlineExpressionAsset[]
  /** @internal */
  runtimeCapabilities?: WevuRuntimeCapabilityMetadata
  functionPropPaths?: string[]
  hasSlotOutlet?: boolean
}

/**
 * 模板转换上下文。
 */
export interface TransformContext {
  astEngine?: AstEngineName
  source: string
  rawScriptModules?: TemplateScriptModules
  filename: string
  diagnostics: CompilerDiagnostic[]
  bindingManifest: WevuBindingManifestV1
  runtimeBindingManifest: WevuRuntimeBindingManifestMode
  platform: MiniProgramPlatform
  /** Vue Teleport 映射配置，已在编译入口归一化为必填。 */
  teleport: ResolvedTeleportCompileOptions
  /** 基础库版本与提示去重上下文，各功能按主题复用。 */
  baseLibrary: BaseLibraryCompileContext
  isPage?: boolean
  /**
   * Vue `<script setup>` props 解构重命名映射，key 为模板中使用的本地别名，value 为原始 prop 名。
   */
  propsAliases?: Record<string, string>
  propsDerivedKeys?: string[]
  scriptSetupBindings?: Record<string, unknown>
  scriptSetupPropConflicts?: readonly string[]
  htmlTagToWxmlMap?: Record<string, string>
  htmlTagToWxmlTagClass: boolean
  scopedSlotsCompiler: ScopedSlotsCompilerMode
  scopedSlotsRequireProps: boolean
  nativeSlotContext: boolean
  nativeSlotContextTags?: ReadonlySet<string>
  slotSingleRootNoWrapper: boolean
  slotFallbackWrapper: ResolvedSlotFallbackWrapperConfig
  slotFallbackWrapperComponent?: SlotFallbackWrapperComponentAsset
  slotMultipleInstance: boolean
  scopedSlotComponents: ScopedSlotComponentAsset[]
  componentGenerics: Record<string, true>
  componentNameMap?: Record<string, string>
  miniProgramComponentTags?: Set<string>
  scopeStack: Array<Set<string>>
  slotPropStack: Array<Record<string, string>>
  rewriteScopedSlot: boolean
  hasSlotOutlet: boolean
  classStyleRuntime: ClassStyleRuntime
  objectLiteralBindMode: ObjectLiteralBindMode
  mustacheInterpolation: MustacheInterpolationMode
  formatWxml: boolean
  preserveComments: boolean
  classStyleBindings: ClassStyleBinding[]
  bindingConditions?: BindingCondition[]
  classStyleWxs: boolean
  classStyleWxsExtension?: string
  classStyleWxsSrc?: string
  forStack: ForParseResult[]
  nativeDeclarationStack: NativeDeclarationScope[]
  forIndexSeed: number
  templateRefs: TemplateRefBinding[]
  templateRefIndexSeed: number
  layoutHosts: LayoutHostBinding[]
  layoutHostIndexSeed: number
  inlineExpressions: InlineExpressionAsset[]
  inlineExpressionSeed: number
  functionPropPaths: Set<string>
  functionPropNames: FunctionPropNameMatcher[]
  templateSafeCallNames: Set<string>
  wevuComponentTags?: Set<string>
  scopeId?: string
  slottedScopeId?: string
  cssVars?: boolean
}

/** 当前原生模板内的声明地址；引用保留声明自身的循环深度。 */
export interface NativeDeclarationScope {
  site: string
  loopDepth: number
  keyExpression: string
}

/**
 * v-for 解析结果。
 */
export interface ForParseResult {
  /** 原生模板循环需要保留宿主的数字项值。 */
  nativeFor?: boolean
  /** 仅在数据源为数字时提供范围，其他类型沿用原始表达式。 */
  rangeBinding?: string
  /** 无法拆分为完整别名与列表的非法循环表达式诊断。 */
  error?: string
  listExp?: string
  rawListExp?: string
  listExpAst?: Expression
  /** 作用域插槽改用计算绑定后，仍需通过原表达式识别尚未就绪的 owner。 */
  scopedSlotSourceAst?: Expression
  /** 保留祖先循环原始项访问，供 key 投影计算遍历使用。 */
  rawListExpAst?: Expression
  projectedListExp?: string
  projectedListExpAst?: Expression
  item?: string
  itemAccess?: string
  index?: string
  key?: string
  itemAliases?: Record<string, string>
  /** 原生声明寻址使用实际 wx:key，不重新计算用户 key 表达式。 */
  effectiveNativeKey?: { kind: 'field', field: string } | { kind: 'self' } | { kind: 'position' }
  /** 源码循环别名与避开祖先及编译器内建标识符的原生别名。 */
  nativeAliases?: Record<string, string>
  /** 需要在逻辑层完整执行的原始循环项模式。 */
  itemPattern?: string
  /** 当前循环项模式是否需要投影，避免模板层近似执行。 */
  itemPatternRequiresProjection?: boolean
  /** 无法等价降级的循环项模式诊断。 */
  itemPatternError?: string
}

/**
 * 节点转换函数。
 */
export type TransformNode = (node: any, context: TransformContext) => string

/**
 * 不可映射 Teleport 时的诊断级别。
 */
export type TeleportUnsupportedMode = 'warn' | 'error'

/**
 * Vue Teleport 映射为 root-portal 的编译选项。
 */
export interface TeleportCompileOptions {
  /** 不可映射时的诊断级别，默认 `warn`。 */
  unsupported?: TeleportUnsupportedMode
  /** 是否启用 Teleport → root-portal 映射，默认 `true`。 */
  enabled?: boolean
}

/**
 * 归一化后的 Teleport 编译选项；`unsupported` 与 `enabled` 始终有值。
 */
export interface ResolvedTeleportCompileOptions {
  unsupported: TeleportUnsupportedMode
  enabled: boolean
}

/**
 * 模板编译选项。
 */
export interface TemplateCompileOptions {
  /** 表达式分析引擎，复杂语法继续使用 Babel。 */
  astEngine?: AstEngineName
  platform?: MiniProgramPlatform
  isPage?: boolean
  /** Vue Teleport 映射为小程序 root-portal 的编译配置。 */
  teleport?: TeleportCompileOptions
  /**
   * 项目配置的微信基础库版本，供编译器判断各功能的基础库门槛。
   * `latest` / `trial` 等无法静态判断的别名视为无法确认。
   */
  baseLibraryVersion?: string
  /** 跨文件共享的基础库提示状态，同一次构建中每个主题只提示一次。@internal */
  baseLibraryHintState?: BaseLibraryHintState
  /**
   * Vue `<script setup>` props 解构重命名映射，key 为模板中使用的本地别名，value 为原始 prop 名。
   */
  propsAliases?: Record<string, string>
  propsDerivedKeys?: string[]
  scriptSetupBindings?: Record<string, unknown>
  /** 可能与宿主属性同名的 setup 绑定，通过独立计算字段交付模板。 */
  scriptSetupPropConflicts?: readonly string[]
  htmlTagToWxml?: boolean | Record<string, string>
  htmlTagToWxmlTagClass?: boolean
  scopedSlotsCompiler?: ScopedSlotsCompilerMode
  scopedSlotsRequireProps?: boolean
  /** 显式启用微信原生普通插槽的声明上下文协议；默认关闭。 */
  nativeSlotContext?: boolean
  /** 上下文分析后需要声明协议的组件标签；未提供时保守保留全部 wevu 组件。@internal */
  nativeSlotContextTags?: ReadonlySet<string>
  slotSingleRootNoWrapper?: boolean
  slotFallbackWrapper?: SlotFallbackWrapperConfig
  slotFallbackWrapperStrategy?: SlotFallbackWrapperStrategy
  slotMultipleInstance?: boolean
  classStyleRuntime?: ClassStyleRuntime | 'auto'
  objectLiteralBindMode?: ObjectLiteralBindMode
  mustacheInterpolation?: MustacheInterpolationMode
  formatWxml?: boolean
  /**
   * 保留模板注释，供最终产物阶段统一处理；默认移除。
   */
  preserveComments?: boolean
  runtimeBindingManifest?: WevuRuntimeBindingManifestMode
  wxsExtension?: string
  classStyleWxsSrc?: string
  functionPropNames?: Iterable<FunctionPropNameMatcher>
  /**
   * 允许保留在小程序模板中的直接函数调用名。
   */
  templateSafeCallNames?: Iterable<string>
  wevuComponentTags?: Iterable<string>
  componentNameMap?: Record<string, string>
  miniProgramComponentTags?: Iterable<string>
  scopeId?: string
  slottedScopeId?: string
  cssVars?: boolean
}

/**
 * 作用域插槽编译模式。
 */
export type ScopedSlotsCompilerMode = 'auto' | 'augmented' | 'off'

/**
 * 命名插槽 fallback 容器默认策略。
 */
export type SlotFallbackWrapperStrategy = 'view' | 'virtual-host'

/**
 * 命名插槽 fallback 虚拟宿主组件资源描述。
 */
export interface SlotFallbackWrapperComponentAsset {
  tagName: string
  componentBase: string
  template: string
  script: string
  config: Record<string, any>
}

/**
 * 命名插槽 fallback 容器策略匹配器。
 */
export type SlotFallbackWrapperMatcher = string | RegExp | Array<string | RegExp>

/**
 * 命名插槽 fallback 容器规则。
 */
export interface SlotFallbackWrapperRule {
  component?: SlotFallbackWrapperMatcher
  componentName?: SlotFallbackWrapperMatcher
  slot?: SlotFallbackWrapperMatcher
  tag?: string
  attrs?: Record<string, string>
  singleRootNoWrapper?: boolean
}

/**
 * 命名插槽 fallback 容器配置。
 */
export type SlotFallbackWrapperConfig = string | {
  tag?: string
  attrs?: Record<string, string>
  singleRootNoWrapper?: boolean
  rules?: SlotFallbackWrapperRule[]
}

/**
 * 已解析的命名插槽 fallback 容器配置。
 */
export interface ResolvedSlotFallbackWrapperConfig {
  tag: string
  attrs?: Record<string, string>
  singleRootNoWrapper?: boolean
  rules: SlotFallbackWrapperRule[]
}

/**
 * 局部命名插槽 fallback 容器配置。
 */
export interface LocalSlotFallbackWrapperConfig {
  tag?: string
  staticClass?: string
  dynamicClassExp?: string
  staticStyle?: string
  dynamicStyleExp?: string
  singleRootNoWrapper?: boolean
}

/**
 * 命名插槽 fallback 容器解析上下文。
 */
export interface SlotFallbackWrapperResolveContext {
  component?: string
  componentName?: string
  slot?: string
  local?: LocalSlotFallbackWrapperConfig
}

/**
 * 已解析的命名插槽 fallback 容器策略。
 */
export interface ResolvedSlotFallbackWrapper {
  tag: string
  attrs?: Record<string, string>
  staticClass?: string
  dynamicClassExp?: string
  staticStyle?: string
  dynamicStyleExp?: string
  singleRootNoWrapper?: boolean
}

/**
 * class/style 运行时模式。
 */
export type ClassStyleRuntime = 'wxs' | 'js'

/**
 * 对象字面量 v-bind 产物模式。
 */
export type ObjectLiteralBindMode = 'runtime' | 'inline'

/**
 * Mustache 输出风格。
 */
export type MustacheInterpolationMode = 'compact' | 'spaced'

/**
 * 运行时绑定的条件分支及其循环作用域。
 */
export interface BindingCondition {
  expAst: Expression
  /** 键投影遍历原始项时使用的条件。 */
  rawExpAst?: Expression
  /** 条件必须在对应循环深度进入下一层列表之前求值。 */
  forDepth: number
}

/**
 * class/style 绑定信息。
 */
export interface ClassStyleBinding {
  name: string
  type: 'class' | 'style' | 'bind'
  exp: string
  expAst?: Expression
  errorFallback?: string
  forStack: ForParseResult[]
  conditions?: BindingCondition[]
}

/**
 * template ref 绑定信息。
 */
export interface TemplateRefBinding {
  selector: string
  inFor: boolean
  name?: string
  expAst?: Expression
  kind?: 'component' | 'element'
}

/**
 * layout 宿主绑定信息。
 */
export interface LayoutHostBinding {
  key: string
  refName?: string
  selector: string
  kind?: 'component'
}
