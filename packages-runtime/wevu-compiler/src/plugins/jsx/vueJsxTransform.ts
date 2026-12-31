import type { EncodedSourceMapLike } from '../../utils/sourcemap'
import type { VueJsxInput } from './vueJsxInput'
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'
import { transform } from '@vue-jsx/compiler'
import MagicString from 'magic-string'
import { parseSync } from 'oxc-parser'
import { walk } from 'oxc-walker'
import { WE_VU_MODULE_ID } from '../../constants'
import { composeSourceMaps } from '../../utils/sourcemap'
import { resolveJsxProps } from './resolveJsxProps'
import { needsJsxAdapter, prepareVueJsxInput } from './vueJsxInput'

export interface VueJsxTransformOptions {
  enableObjectSlots?: boolean
  mergeProps?: boolean
  resolveType?: boolean
  transformOn?: boolean
  warn?: (message: string) => void
}

/** Wevu 没有 Vue DOM 的渲染上下文。只解包编译器生成的 withCtx，保留用户自己的导入和调用。 */
function adaptOutput(code: string, filename: string, input: VueJsxInput, map: EncodedSourceMapLike | null) {
  const { prefix, protectedNames, propNames, spreadChild, dynamicModel } = input
  if (!protectedNames.size && !propNames.size && !spreadChild && !dynamicModel && !code.includes('_withCtx') && !code.includes(`${prefix}Local.`)) {
    return { code, map }
  }
  const { program, errors } = parseSync(filename, code, { lang: 'ts', sourceType: 'module' })
  if (errors.length) {
    throw new SyntaxError(`${filename}: ${errors[0]!.message}`)
  }
  const output = new MagicString(code)
  let unwrapContext = false
  for (const node of program.body) {
    if (node.type !== 'ImportDeclaration' || node.source.value !== 'vue') {
      continue
    }
    const imports = node.specifiers
    const index = imports.findIndex(spec => spec.type === 'ImportSpecifier' && spec.imported.type === 'Identifier' && spec.imported.name === 'withCtx' && spec.local.name === '_withCtx')
    if (index !== -1) {
      unwrapContext = true
      if (imports.length === 1) {
        output.remove(node.start, node.end)
      }
      else if (index > 0) {
        output.remove(imports[index - 1]!.end, imports[index]!.end)
      }
      else {
        output.remove(imports[0]!.start, imports[1]!.start)
      }
    }
  }
  const arrays = spreadChild ? new Set<number>() : undefined
  walk(program, {
    enter(node, parent) {
      if (arrays && parent?.type === 'ArrayExpression' && node.type === 'CallExpression') {
        arrays.add(node.start)
      }
      if (node.type === 'MemberExpression' && node.object.type === 'Identifier' && node.object.name === `${prefix}Local`) {
        output.remove(node.start, node.property.start)
      }
      if (propNames.size && (node.type === 'Identifier' || node.type === 'Literal')) {
        const key = node.type === 'Identifier' ? node.name : node.value
        const original = typeof key === 'string' && propNames.get(key)
        if (original) {
          output.overwrite(node.start, node.end, JSON.stringify(original))
          return
        }
      }
      if (node.type === 'Identifier' && protectedNames.size) {
        // rc.8 的 helper 和模型参数使用固定名称。仅恢复标识符，不能改写字符串、注释或属性值。
        if (node.name.startsWith(prefix) && protectedNames.has(node.name.slice(prefix.length))) {
          output.overwrite(node.start, node.end, node.name.slice(prefix.length))
        }
        else if (protectedNames.has(node.name) && node.name !== '_withCtx') {
          output.overwrite(node.start, node.end, `${prefix}Generated${node.name}`)
        }
      }
      if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier') {
        return
      }
      if (unwrapContext && node.callee.name === '_withCtx') {
        output.remove(node.callee.start, node.callee.end)
      }
      // rc.8 将动态模型修饰符输出为 key + 'modifiers'，与 Vue 的 keyModifiers 协议不符。
      if (dynamicModel && node.callee.name === `${prefix}ModelKey`) {
        output.remove(node.callee.start, node.callee.end)
        if (parent?.type === 'BinaryExpression' && parent.operator === '+' && parent.left === node
          && parent.right.type === 'Literal' && parent.right.value === 'modifiers') {
          output.overwrite(parent.right.start, parent.right.end, '"Modifiers"')
        }
      }
      // vuejs/vue-jsx#93 发布前，把显式标记的 spread 还原到上游生成的子节点数组中。
      if (spreadChild && node.callee.name === `${prefix}Spread`) {
        if (parent?.type !== 'CallExpression' || !arrays?.has(parent.start) || parent.callee.type !== 'Identifier' || parent.callee.name !== '_normalizeVNode') {
          throw new SyntaxError(`${filename}: 无法展开 JSX 子节点`)
        }
        output.overwrite(parent.start, node.callee.end, '...')
        output.remove(node.end, parent.end)
      }
    },
  })
  const outputMap = map && output.generateMap({ source: filename, includeContent: true, hires: true })
  return { code: output.toString(), map: composeSourceMaps(outputMap, map) }
}

function compileVdom(source: string, filename: string, sourceMaps: boolean, options: VueJsxTransformOptions) {
  // rc.8 不能接收 .vue 或虚拟 ID。小程序也没有 DOM block tree 和组件渲染缓存。
  const compilerOptions = {
    filename: 'script.tsx',
    sourceMap: sourceMaps,
    runtimeModuleName: WE_VU_MODULE_ID,
    mergeProps: options.mergeProps ?? true,
    optimize: false,
  }
  if (!needsJsxAdapter(source)) {
    const result = transform(source, compilerOptions)
    // 直接调用、成员访问等表达式可能只符合 JSX 语法。解析失败交回完整路径判定语言和诊断。
    if (!result.errors.length && !result.code.includes('_withCtx')) {
      return { result, code: source }
    }
  }
  const input = prepareVueJsxInput(source, filename, options)
  const code = input.source.toString()
  compilerOptions.filename = `script.${input.lang}`
  return { result: transform(code, compilerOptions), code, input }
}

/** 静态模板已由 Wevu 提取；剩余 JSX 统一由 vue-jsx 的 VDOM 后端生成。 */
export function transformVueJsxScript(source: string, filename: string, sourceMaps = true, options: VueJsxTransformOptions = {}) {
  let propsMap: EncodedSourceMapLike | null = null
  if (options.resolveType) {
    const typed = new MagicString(source)
    resolveJsxProps(source, filename, typed)
    if (typed.hasChanged()) {
      if (sourceMaps) {
        propsMap = typed.generateMap({ hires: true, source: filename, includeContent: true })
      }
      source = typed.toString()
    }
  }
  if (!source.includes('<')) {
    return { code: source, map: sourceMaps ? propsMap ?? new MagicString(source).generateMap({ hires: true, source: filename, includeContent: true }) : null }
  }
  const { input, code, result } = compileVdom(source, filename, sourceMaps, options)
  const inputMap = input && code !== source && (sourceMaps || result.errors.length || result.warnings.length)
    ? input.source.generateMap({ hires: true, includeContent: true, source: filename })
    : null
  const originalMap = composeSourceMaps(inputMap, propsMap)
  if (result.errors.length || result.warnings.length) {
    const trace = originalMap && new TraceMap(JSON.stringify(originalMap))
    const format = ({ message, loc }: typeof result.errors[number]) => {
      const position = trace && originalPositionFor(trace, loc)
      return `${filename}:${position?.line ?? loc.line}:${(position?.column ?? loc.column) + 1} ${message}`
    }
    for (const warning of result.warnings) {
      options.warn?.(format(warning))
    }
    for (const error of result.errors) {
      // rc.8 未暴露错误码。仅 Vue DOM 的 VModelArgOnElement 与小程序规则不同：
      // 编译器仍生成了完整的参数和更新器，Wevu 的 withDirectives 可直接消费。
      if (error.message === 'v-model argument is not supported on plain elements.') {
        options.warn?.(format({ ...error, message: '原生控件的具名 v-model 按 Wevu 的 value 和事件规则绑定，不适用于 Vue DOM。' }))
        continue
      }
      throw new SyntaxError(format(error))
    }
  }
  const map: EncodedSourceMapLike | null = result.map ? JSON.parse(result.map) : null
  if (map) {
    map.sources = [filename]
  }
  const adapted = input ? adaptOutput(result.code, filename, input, map) : { code: result.code, map }
  return { code: adapted.code, map: sourceMaps ? composeSourceMaps(adapted.map, originalMap) : null }
}
