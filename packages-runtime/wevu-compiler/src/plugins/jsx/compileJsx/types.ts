import type { Expression, File, FunctionDeclaration, JSXElement, JSXFragment } from '@weapp-vite/ast/babelTypes'
import type { WevuBindingManifestV1 } from '../../../types/bindingManifest'
import type { CompilerDiagnostic } from '../../../types/diagnostics'
import type { BaseLibraryCompileContext } from '../../../utils/baseLibrary'
import type { ClassStyleBinding, ForParseResult, InlineExpressionAsset, ResolvedTeleportCompileOptions, TemplateCompileOptions } from '../../vue/compiler/template/types'

export interface JsxModuleExport {
  expression: Expression | JSXElement | JSXFragment
  params: string[]
  factory: boolean
}

export interface JsxModuleResolver {
  getDependencies: () => string[]
  resolveExport: (filename: string, localName: string) => JsxModuleExport | undefined
  resolveImport: (filename: string, source: string, importedName: string, members?: string[]) => JsxModuleExport | undefined
  prepare?: (expression: Expression, context: JsxCompileContext) => Promise<void>
}

export interface JsxDynamicIslandMetadata {
  id: string
  expression: string
  reason: 'closure' | 'dynamic-component' | 'dynamic-spread' | 'spread-child' | 'unsupported-import' | 'unsupported-call'
  captures: string[]
  maxDepth?: number
}

export type JsxDynamicIslandReason = JsxDynamicIslandMetadata['reason']

/** 只在本轮编译内持有 AST；公开元数据和 HMR 签名不包含节点或位置信息。 */
export interface JsxIslandPlan {
  root: Expression
  script: Expression
  metadata: JsxDynamicIslandMetadata
}

export interface JsxCompileContext {
  platform: NonNullable<TemplateCompileOptions['platform']>
  mustacheInterpolation: NonNullable<TemplateCompileOptions['mustacheInterpolation']>
  formatWxml: boolean
  warnings: string[]
  warningDiagnostics: Map<number, CompilerDiagnostic>
  bindingManifest: WevuBindingManifestV1
  inlineExpressions: InlineExpressionAsset[]
  classStyleBindings: ClassStyleBinding[]
  forStack: ForParseResult[]
  interpolationCache: WeakMap<Expression, string>
  inlineExpressionSeed: number
  scopeStack: string[]
  setupRefBindings?: Set<string>
  setupRender?: boolean
  jsxModule?: File
  localComponents?: Set<string>
  /** setup() 内声明的局部 const / function 绑定，供动态岛检查局部函数式组件。 */
  setupLocalBindings?: Map<string, Expression | FunctionDeclaration>
  islandPlans?: JsxIslandPlan[]
  hostComponents?: Map<string, string>
  bindingScopeStack: Array<{
    locals: string[]
    sourceExpression: string
    sourceLocals: string[]
  }>
  filename?: string
  moduleResolver?: JsxModuleResolver
  importedBindings?: Map<string, { source: string, importedName: string }>
  resolvingExports?: Set<string>
  dynamicIslands?: JsxDynamicIslandMetadata[]
  dynamicIslandSeed?: number
  dynamicIslandMode?: 'auto' | 'static' | 'dynamic'
  /** 已归一化的 Teleport 编译配置，与模板编译上下文共用同一结构。 */
  teleport: ResolvedTeleportCompileOptions
  /** 基础库版本与提示去重上下文，各功能按主题复用。 */
  baseLibrary: BaseLibraryCompileContext
}

export interface JsxImportedComponent {
  localName: string
  importSource: string
  importedName?: string
  kind: 'default' | 'named'
}

export interface JsxAutoComponentContext {
  templateTags: Set<string>
  importedComponents: JsxImportedComponent[]
}
