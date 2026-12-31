import type { Scope } from '@weapp-vite/ast/babelTraverse'
import type { SimpleTypeResolveContext } from 'vue/compiler-sfc'
import type { EncodedSourceMapLike } from '../../utils/sourcemap'
import type { WarnHandler } from '../../utils/warn'
import { unwrapTypeScriptExpression } from '@weapp-vite/ast'
import * as t from '@weapp-vite/ast/babelTypes'
import MagicString from 'magic-string'
import { babelParse, extractRuntimeEmits, extractRuntimeProps, generateCodeFrame } from 'vue/compiler-sfc'
import { isWevuRuntimeModuleId } from '../../constants'
import { traverse } from '../../utils/babel'
import { resolveWarnHandler } from '../../utils/warn'

const VUE_MODULE = /^@?vue(?:\/|$)/

type Setup = t.ArrowFunctionExpression | t.FunctionExpression | t.FunctionDeclaration
// compiler-sfc 使用 Babel 7 的 typeParameters；不能用工作区的 Babel 8 AST 解析泛型和接口继承。
type VueGeneric = (t.CallExpression | t.TSTypeReference) & { typeParameters?: t.TSTypeParameterInstantiation }

function isVueBinding(node: t.Node, imported: 'defineComponent' | 'SetupContext', scope: Scope) {
  const namespace = t.isMemberExpression(node) && !node.computed && t.isIdentifier(node.property, { name: imported })
    ? node.object
    : t.isTSQualifiedName(node) && node.right.name === imported ? node.left : undefined
  const local = namespace ?? node
  if (!t.isIdentifier(local)) {
    return false
  }
  const binding = scope.getBinding(local.name)?.path
  if (!binding) {
    return !namespace && (local.name === imported || (imported === 'defineComponent' && local.name === '_defineComponent'))
  }
  if (!binding.parentPath?.isImportDeclaration()) {
    return false
  }
  const declaration = binding.parentPath.node
  if ((!isWevuRuntimeModuleId(declaration.source.value) && !VUE_MODULE.test(declaration.source.value))
    || (imported === 'defineComponent' && declaration.importKind === 'type')) {
    return false
  }
  return namespace
    ? binding.isImportNamespaceSpecifier()
    : binding.isImportSpecifier()
      && (imported === 'SetupContext' || binding.node.importKind !== 'type')
      && t.isIdentifier(binding.node.imported, { name: imported })
}

function hasOption(options: t.ObjectExpression | undefined, name: string) {
  return options?.properties.some(prop => prop.type !== 'SpreadElement'
    && (t.isStringLiteral(prop.key, { value: name }) || (!prop.computed && t.isIdentifier(prop.key, { name }))))
}

function resolveSetup(expression: t.Expression, scope: Scope): Setup | undefined {
  let setup = unwrapTypeScriptExpression(expression)
  if (t.isIdentifier(setup)) {
    const binding = scope.getBinding(setup.name)
    if (!binding?.constant) {
      return
    }
    const declaration = binding.path.node
    if (t.isFunctionDeclaration(declaration)) {
      return declaration
    }
    if (!t.isVariableDeclarator(declaration) || !declaration.init) {
      return
    }
    setup = unwrapTypeScriptExpression(declaration.init)
  }
  return t.isFunctionExpression(setup) || t.isArrowFunctionExpression(setup) ? setup : undefined
}

function annotation(param: Setup['params'][number] | undefined) {
  const value = t.isAssignmentPattern(param) ? param.left : param
  const type = value && 'typeAnnotation' in value && value.typeAnnotation
  return type && type.type === 'TSTypeAnnotation' ? type.typeAnnotation : undefined
}

function setupEmits(setup: Setup, scope: Scope) {
  const context = annotation(setup.params[1])
  if (t.isTSTypeReference(context) && isVueBinding(context.typeName, 'SetupContext', scope)) {
    return (context as VueGeneric).typeParameters?.params[0]
  }
}

function destructuredDefaults(param: Setup['params'][number] | undefined) {
  const bindings: SimpleTypeResolveContext['propsDestructuredBindings'] = Object.create(null)
  const props = t.isAssignmentPattern(param) ? param.left : param
  if (t.isObjectPattern(props)) {
    for (const property of props.properties) {
      if (!t.isObjectProperty(property) || !t.isAssignmentPattern(property.value) || !t.isIdentifier(property.value.left)) {
        continue
      }
      const key = t.isStringLiteral(property.key) ? property.key.value : !property.computed && t.isIdentifier(property.key) ? property.key.name : undefined
      if (key != null) {
        bindings[key] = { local: property.value.left.name, default: property.value.right }
      }
    }
  }
  return bindings
}

class JsxTypeResolutionError extends Error {}

function resolveTypes(source: string, filename: string, output: MagicString | t.File, warn?: WarnHandler, setupStart?: number) {
  const ast = babelParse(source, {
    sourceType: 'module',
    sourceFilename: filename,
    plugins: ['typescript', 'jsx'],
  }) as unknown as t.File

  function diagnostic(...[message, node, scope]: Parameters<SimpleTypeResolveContext['error']>) {
    const offset = scope?.offset ?? 0
    return `[JSX 编译] ${message}\n\n${scope?.filename ?? filename}\n${generateCodeFrame(scope?.source ?? source, node.start! + offset, node.end! + offset)}`
  }

  const ctx: SimpleTypeResolveContext = {
    source,
    filename,
    ast: ast.program.body,
    options: {},
    isCE: false,
    propsTypeDecl: undefined,
    propsRuntimeDefaults: undefined,
    propsDestructuredBindings: {},
    emitsTypeDecl: undefined,
    getString: node => source.slice(node.start!, node.end!),
    helper(name) {
      if (name !== 'mergeDefaults') {
        throw new Error(`不支持的 JSX 类型辅助函数：${name}`)
      }
      // extractRuntimeProps 为动态默认值生成合并调用。这里只合并已声明的属性，
      // 不引入小程序中不存在的 Vue DOM 运行时，也不重复求值默认值表达式。
      return '((props, defaults) => { for (const key of Object.keys(props)) { if (Object.prototype.hasOwnProperty.call(defaults, key)) props[key].default = defaults[key] } return props })'
    },
    warn(...args) {
      resolveWarnHandler(warn)(diagnostic(...args))
    },
    error(...args) {
      throw new JsxTypeResolutionError(diagnostic(...args))
    },
  }

  // 自动推导不能让原本可擦除的外部类型阻断编译。仅降级 compiler-sfc 的类型诊断，语法和转换错误照常抛出。
  function infer<T>(extract: (ctx: SimpleTypeResolveContext) => T) {
    try {
      return extract(ctx)
    }
    catch (error) {
      if (!warn || !(error instanceof JsxTypeResolutionError)) {
        throw error
      }
      warn(error.message)
    }
  }

  function runtimeOptions(setup: Setup, scope: Scope, call?: VueGeneric, options?: t.ObjectExpression) {
    const generics = call?.typeParameters?.params
    const props = setup.params[0]
    const fields: string[] = []
    ctx.propsTypeDecl = generics?.[0] ?? annotation(props)
    if (ctx.propsTypeDecl && !hasOption(options, 'props')) {
      ctx.propsRuntimeDefaults = t.isAssignmentPattern(props) ? props.right : undefined
      ctx.propsDestructuredBindings = destructuredDefaults(props)
      const runtime = infer(extractRuntimeProps)
      if (runtime) {
        fields.push(`props: ${runtime}`)
      }
    }
    ctx.emitsTypeDecl = generics?.[1] ?? setupEmits(setup, scope)
    if (ctx.emitsTypeDecl && !hasOption(options, 'emits')) {
      const events = infer(extractRuntimeEmits)
      if (events?.size) {
        fields.push(`emits: ${JSON.stringify([...events])}`)
      }
    }
    return fields.join(', ')
  }

  if (!(output instanceof MagicString)) {
    let options: string | undefined
    traverse(ast, {
      Function(path) {
        const setup = path.node
        if (setup.start === setupStart && (t.isFunctionDeclaration(setup) || t.isArrowFunctionExpression(setup) || t.isFunctionExpression(setup))) {
          const fields = runtimeOptions(setup, path.scope)
          if (fields) {
            options = `{ ${fields} }`
          }
          path.stop()
        }
      },
    })
    return options
  }

  traverse(ast, {
    CallExpression(path) {
      const call = path.node
      const [argument, options] = call.arguments
      if (!t.isExpression(argument) || (options && !t.isExpression(options)) || !isVueBinding(call.callee, 'defineComponent', path.scope)) {
        return
      }
      const setup = resolveSetup(argument, path.scope)
      if (!setup) {
        return
      }
      const object = options && unwrapTypeScriptExpression(options)
      const literal = t.isObjectExpression(object) ? object : undefined
      const fields = runtimeOptions(setup, path.scope, call, literal)
      if (!fields) {
        return
      }
      if (!options) {
        output.appendLeft(call.end! - 1, `${call.extra?.trailingComma == null ? ',' : ''} { ${fields} }`)
      }
      else if (literal) {
        output.appendLeft(literal.start! + 1, ` ${fields},`)
      }
      else {
        output.appendLeft(options.start!, `{ ${fields}, ...(`)
        output.appendLeft(options.end!, ') }')
      }
    },
  })
}

/** 显式启用 resolveType 时保留带源码位置的严格类型诊断。 */
export function resolveJsxProps(source: string, filename: string, output: MagicString) {
  resolveTypes(source, filename, output)
}

// 只排除不可能是函数入口的文本。SFC 编译器生成的 as _defineComponent 由实际调用点判断；
// 其它导入别名、注释、括号和泛型仍需交给 compiler-sfc 做作用域和类型分析。
const COMPONENT_SIGNATURE_HINT = /\b_?defineComponent\b\s*(?:[</)]|\((?!\s*\{)|as\b(?!\s+_defineComponent\s*[,}]))/

/** 在入口提取前补全 setup 函数组件选项；没有改动时无需组合映射。 */
export function resolveJsxEntryTypes(source: string, filename: string, sourceMaps: boolean, warn?: WarnHandler): { code: string, map: EncodedSourceMapLike | null } {
  if (source.includes('defineComponent') && (source.includes('\\') || COMPONENT_SIGNATURE_HINT.test(source))
    && ((source.includes(':') && /=>|\bfunction\b/.test(source)) || />\s*[(/]/.test(source))) {
    const output = new MagicString(source)
    resolveTypes(source, filename, output, resolveWarnHandler(warn))
    if (output.hasChanged()) {
      return { code: output.toString(), map: sourceMaps ? output.generateMap({ hires: true, source: filename, includeContent: true }) : null }
    }
  }
  return { code: source, map: null }
}

/** 普通函数的导出形态由入口分析器判定，按原始位置复用同一套 props 和 emits 推导。 */
export function resolveJsxFunctionOptions(source: string, filename: string, setupStart: number, output: t.File) {
  return resolveTypes(source, filename, output, resolveWarnHandler(), setupStart)
}
