import type { File } from '@weapp-vite/ast/babelTypes'
import type { CompileVueFileOptions } from '../../vue/transform/compileVueFile/types'
import type { IslandSources } from './moduleResolver'
import type { JsxAutoComponentContext, JsxCompileContext, JsxImportedComponent } from './types'
import { removeExtensionDeep } from '@weapp-core/shared'
import * as t from '@weapp-vite/ast/babelTypes'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse as babelParse } from '../../../utils/babel'
import { createBaseLibraryCompileContext } from '../../../utils/baseLibrary'
import { hyphenate } from '../../../utils/text'
import { createBindingManifest } from '../../vue/compiler/template/bindingManifest'
import { formatWxml } from '../../vue/compiler/template/format'
import { getMiniProgramTemplatePlatform } from '../../vue/compiler/template/platforms'
import * as analysis from './analysis'
import { addJsxDiagnostic, warnUnsupportedJsxModels } from './diagnostics'
import { normalizeCaptureBindings } from './directives'
import { normalizeJsxEntry } from './functionalEntry'
import { renderIslandTemplates } from './islandTemplate'
import { createJsxModuleResolver } from './moduleResolver'
import { compileRenderableExpression } from './render'

export function createJsxCompileContext(options?: CompileVueFileOptions): JsxCompileContext {
  return {
    platform: options?.template?.platform ?? getMiniProgramTemplatePlatform(),
    mustacheInterpolation: options?.template?.mustacheInterpolation ?? 'compact',
    formatWxml: options?.template?.formatWxml ?? false,
    warnings: [],
    warningDiagnostics: new Map(),
    bindingManifest: createBindingManifest(options?.bindingManifestSourceFile ?? ''),
    inlineExpressions: [],
    classStyleBindings: [],
    forStack: [],
    interpolationCache: new WeakMap(),
    inlineExpressionSeed: 0,
    scopeStack: [],
    bindingScopeStack: [],
    moduleResolver: undefined,
    importedBindings: new Map(),
    resolvingExports: new Set(),
    dynamicIslands: [],
    dynamicIslandSeed: 0,
    dynamicIslandMode: 'auto',
    baseLibrary: createBaseLibraryCompileContext({
      version: options?.template?.baseLibraryVersion,
      hintState: options?.template?.baseLibraryHintState,
    }),
    teleport: {
      enabled: options?.template?.teleport?.enabled ?? true,
      unsupported: options?.template?.teleport?.unsupported === 'error' ? 'error' : 'warn',
    },
  }
}

function collectImportedBindings(ast: File, context: JsxCompileContext) {
  for (const statement of ast.program.body) {
    if (!t.isImportDeclaration(statement) || statement.importKind === 'type') {
      continue
    }
    const source = statement.source.value
    for (const specifier of statement.specifiers) {
      if (t.isImportSpecifier(specifier) && specifier.importKind !== 'type' && t.isIdentifier(specifier.local)) {
        const importedName = t.isIdentifier(specifier.imported) ? specifier.imported.name : specifier.imported.value
        context.importedBindings?.set(specifier.local.name, { source, importedName })
      }
      else if (t.isImportDefaultSpecifier(specifier) && t.isIdentifier(specifier.local)) {
        context.importedBindings?.set(specifier.local.name, { source, importedName: 'default' })
      }
      else if (t.isImportNamespaceSpecifier(specifier) && t.isIdentifier(specifier.local)) {
        context.importedBindings?.set(specifier.local.name, { source, importedName: '*' })
      }
    }
  }
}

function prepareJsxTemplate(source: string, filename: string, options?: CompileVueFileOptions, parsed?: File) {
  const ast = parsed ?? babelParse(source, {
    ...BABEL_TS_MODULE_PARSER_OPTIONS,
    sourceFilename: filename,
  }) as File
  const context = createJsxCompileContext(options)
  context.filename = filename
  context.bindingManifest.sourceFile = options?.bindingManifestSourceFile ?? filename
  const moduleResolver = createJsxModuleResolver(context.warnings, options?.jsx?.readFile, options?.jsx?.resolveId, 'compilation')
  context.moduleResolver = moduleResolver
  collectImportedBindings(ast, context)
  if (source.includes('withModifiers')) {
    normalizeCaptureBindings(ast)
  }

  // 在模板提取前检查整份脚本，覆盖独立导出的 JSX 和动态岛内部的属性。
  if (source.includes('v-models')) {
    t.traverseFast(ast, (node) => {
      if (t.isJSXAttribute(node) && t.isJSXIdentifier(node.name, { name: 'v-models' })) {
        warnUnsupportedJsxModels(context, node.name)
      }
    })
  }
  if (options?.jsx?.componentEntry !== false) {
    normalizeJsxEntry(ast, source, filename)
  }
  context.jsxModule = ast
  for (const statement of ast.program.body) {
    const declaration = t.isExportNamedDeclaration(statement) ? statement.declaration : statement
    if (t.isFunctionDeclaration(declaration) && declaration.id) {
      (context.localComponents ??= new Set()).add(declaration.id.name)
    }
    else if (t.isVariableDeclaration(declaration)) {
      for (const item of declaration.declarations) {
        if (t.isIdentifier(item.id) && (t.isFunction(item.init) || t.isCallExpression(item.init) || t.isObjectExpression(item.init))) {
          (context.localComponents ??= new Set()).add(item.id.name)
        }
      }
    }
  }
  return { ast, context, moduleResolver }
}

export function compileJsxTemplate(source: string, filename: string, options?: CompileVueFileOptions) {
  const { ast, context, moduleResolver } = prepareJsxTemplate(source, filename, options)
  const { renderExpression } = analysis.analyzeJsxAst(ast, context)
  if (!renderExpression) {
    context.warnings = context.warnings.map(message => (
      message === '未识别到默认导出组件。'
        ? `未在 ${filename} 中识别到默认导出组件。`
        : message
    ))
    return {
      template: undefined,
      warnings: context.warnings,
      warningDiagnostics: context.warningDiagnostics,
      bindingManifest: context.bindingManifest,
      inlineExpressions: context.inlineExpressions,
      classStyleBindings: context.classStyleBindings,
      dynamicIslands: context.dynamicIslands,
    }
  }

  let template = compileRenderableExpression(renderExpression, context)
  if (context.dynamicIslands?.length) {
    const sources = options?.jsx?.resolveId ? undefined : moduleResolver.islandSources(context)
    template += renderIslandTemplates(context, sources)
  }
  return {
    template: context.formatWxml ? formatWxml(template) : template,
    warnings: context.warnings,
    warningDiagnostics: context.warningDiagnostics,
    bindingManifest: context.bindingManifest,
    inlineExpressions: context.inlineExpressions,
    classStyleBindings: context.classStyleBindings,
    dynamicIslands: context.dynamicIslands,
  }
}

export function collectJsxAutoComponents(source: string, filename: string, options?: CompileVueFileOptions) {
  const context = createJsxCompileContext(options)
  return analysis.collectJsxAutoComponentContext(source, filename, context, {
    astEngine: options?.astEngine,
    warn: options?.warn,
  })
}

async function resolveHostTarget(importer: string, component: JsxImportedComponent, options?: CompileVueFileOptions) {
  const { localName, importSource, importedName, kind } = component
  const resolved = await options?.autoUsingComponents?.resolveUsingComponentPath?.(importSource, importer, { localName, importedName, kind })
  return (typeof resolved === 'string' ? resolved : resolved?.from)
    || (importSource.startsWith('/') ? removeExtensionDeep(importSource) : undefined)
}

/** 工具模块中的相对路径归属于工厂文件，但 usingComponents 必须登记在实际输出模板的页面。 */
async function registerIslandHosts(context: JsxCompileContext, sources: IslandSources, registrations: Record<string, string>, options?: CompileVueFileOptions) {
  for (const { importer, source, node } of sources.components.values()) {
    const name = hyphenate(node.name)
    const target = await resolveHostTarget(importer, { localName: node.name, importSource: source, importedName: 'default', kind: 'default' }, options)
    if (!target) {
      addJsxDiagnostic(context, node, 'WV1003', `无法解析 ${source} 的宿主路径，请在 usingComponents 中显式注册 ${name}。`)
    }
    else if (Object.hasOwn(registrations, name) && registrations[name] !== target) {
      addJsxDiagnostic(context, node, 'WV1003', `宿主标签 ${name} 已注册为 ${registrations[name]}，请为 ${source} 使用不同的导入别名。`)
    }
    else {
      registrations[name] = target
    }
  }
}

/** 先完成物理组件解析，让静态标签、动态 VNode 与 JSON 共用同一份注册名。 */
async function resolveJsxHosts(context: JsxCompileContext, components: JsxAutoComponentContext, options?: CompileVueFileOptions) {
  const registrations: Record<string, string> = {}
  const resolve = options?.autoUsingComponents?.resolveUsingComponentPath
  if (!resolve) {
    return registrations
  }
  for (const component of components.importedComponents) {
    const { localName } = component
    if (!components.templateTags.has(localName)) {
      continue
    }
    const target = await resolveHostTarget(context.filename!, component, options)
    if (target) {
      const name = hyphenate(localName)
      ;(context.hostComponents ??= new Map()).set(localName, name)
      registrations[name] = target
    }
  }
  return registrations
}

/**
 * 单次解析同时编译模板和收集自动组件上下文，避免重复 babelParse 和 traverse。
 */
export async function compileJsxTemplateAndCollectComponents(source: string, filename: string, options?: CompileVueFileOptions, parsed?: File) {
  const { ast, context, moduleResolver } = prepareJsxTemplate(source, filename, options, parsed)
  const scriptWarningCount = context.warnings.length
  const { renderExpression, autoComponentContext } = analysis.analyzeJsxAst(ast, context)
  const registrations = await resolveJsxHosts(context, autoComponentContext, options)

  let template: string | undefined
  if (renderExpression) {
    if (moduleResolver.prepare && context.importedBindings?.size) {
      await moduleResolver.prepare(renderExpression, context)
    }
    template = compileRenderableExpression(renderExpression, context)
    if (context.dynamicIslands?.length) {
      const sources = moduleResolver.islandSources(context)
      if (sources?.prepare) {
        await sources.prepare()
      }
      if (sources?.components.size) {
        await registerIslandHosts(context, sources, registrations, options)
      }
      template += renderIslandTemplates(context, sources)
    }
    if (context.formatWxml) {
      template = formatWxml(template)
    }
  }
  else {
    context.warnings = context.warnings.map(message => (
      message === '未识别到默认导出组件。'
        ? `未在 ${filename} 中识别到默认导出组件。`
        : message
    ))
  }

  return {
    ast,
    template,
    scriptWarningCount,
    warnings: context.warnings,
    warningDiagnostics: context.warningDiagnostics,
    bindingManifest: context.bindingManifest,
    inlineExpressions: context.inlineExpressions,
    classStyleBindings: context.classStyleBindings,
    autoComponentContext,
    registrations,
    islandPlans: context.islandPlans,
    dynamicIslands: context.dynamicIslands,
    dependencies: moduleResolver.getDependencies(),
  }
}
