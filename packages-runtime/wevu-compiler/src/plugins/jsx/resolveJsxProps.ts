import type { Scope } from '@weapp-vite/ast/babelTraverse'
import type { CallExpression, File, ObjectExpression, TSTypeParameterInstantiation } from '@weapp-vite/ast/babelTypes'
import type MagicString from 'magic-string'
import type { SimpleTypeResolveContext } from 'vue/compiler-sfc'
import { babelParse, extractRuntimeProps, generateCodeFrame } from 'vue/compiler-sfc'
import { traverse } from '../../utils/babel'
import { resolveWarnHandler } from '../../utils/warn'

const VUE_MODULE = /^@?vue(?:\/|$)/

function isDefineComponent(name: string, scope: Scope) {
  const binding = scope.getBinding(name)?.path
  if (!binding) {
    return name === 'defineComponent'
  }
  return binding.isImportSpecifier() && binding.node.importKind !== 'type'
    && binding.node.imported.type === 'Identifier' && binding.node.imported.name === 'defineComponent'
    && binding.parentPath.isImportDeclaration() && binding.parentPath.node.importKind !== 'type'
    && VUE_MODULE.test(binding.parentPath.node.source.value)
}

function hasExplicitProps(options: ObjectExpression) {
  return options.properties.some((prop) => {
    if (prop.type === 'SpreadElement') {
      return false
    }
    return prop.key.type === 'StringLiteral'
      ? prop.key.value === 'props'
      : !prop.computed && prop.key.type === 'Identifier' && prop.key.name === 'props'
  })
}

// compiler-sfc 的解析器使用 Babel 7 的 typeParameters；不能用工作区的 Babel 8 AST 解析泛型和接口继承。
type VueCall = CallExpression & { typeParameters?: TSTypeParameterInstantiation }

export function resolveJsxProps(source: string, filename: string, output: MagicString): void {
  const ast = babelParse(source, {
    sourceType: 'module',
    sourceFilename: filename,
    plugins: ['typescript', 'jsx'],
  }) as unknown as File

  function diagnostic(...[message, node, scope]: Parameters<SimpleTypeResolveContext['error']>) {
    const offset = scope?.offset ?? 0
    return `[JSX 编译] ${message}\n\n${scope?.filename ?? filename}\n${generateCodeFrame(scope?.source ?? source, node.start! + offset, node.end! + offset)}`
  }

  let programScope: Scope
  let defaultsHelper: string | undefined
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
    getString: node => output.slice(node.start!, node.end!),
    helper(name) {
      if (!defaultsHelper) {
        defaultsHelper = programScope.generateUid(name)
        const hashbang = ast.program.interpreter
        output.appendLeft(hashbang ? hashbang.end! + 1 : 0, `import { ${name} as ${defaultsHelper} } from 'vue';\n`)
      }
      return defaultsHelper
    },
    warn(...args) {
      resolveWarnHandler()(diagnostic(...args))
    },
    error(...args) {
      throw new Error(diagnostic(...args))
    },
  }

  traverse(ast, {
    Program(path) {
      programScope = path.scope
    },
    CallExpression(path) {
      const call: VueCall = path.node
      const [setup, options] = call.arguments
      if ((setup?.type !== 'ArrowFunctionExpression' && setup?.type !== 'FunctionExpression')
        || call.callee.type !== 'Identifier' || !isDefineComponent(call.callee.name, path.scope)) {
        return
      }
      const param = setup.params[0]
      const props = param?.type === 'AssignmentPattern' ? param.left : param
      if (!props || options?.type === 'SpreadElement' || options?.type === 'ArgumentPlaceholder') {
        return
      }
      if (options?.type === 'ObjectExpression' && hasExplicitProps(options)) {
        return
      }
      const annotation = 'typeAnnotation' in props && props.typeAnnotation
      ctx.propsTypeDecl = call.typeParameters?.params[0] ?? (annotation && annotation.type === 'TSTypeAnnotation' ? annotation.typeAnnotation : undefined)
      if (!ctx.propsTypeDecl) {
        return
      }
      ctx.propsRuntimeDefaults = param.type === 'AssignmentPattern' ? param.right : undefined
      const runtime = extractRuntimeProps(ctx)
      if (!runtime) {
        return
      }
      if (!options) {
        output.appendLeft(call.end! - 1, `${call.extra?.trailingComma == null ? ',' : ''} { props: ${runtime} }`)
      }
      else if (options.type === 'ObjectExpression') {
        output.appendLeft(options.start! + 1, ` props: ${runtime},`)
      }
      else {
        output.appendLeft(options.start!, `{ props: ${runtime}, ...(`)
        output.appendLeft(options.end!, ') }')
      }
    },
  })
}
