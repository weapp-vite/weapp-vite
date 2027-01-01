import type { Identifier, JSXIdentifier, Node } from '@weapp-vite/ast/babelTypes'
import type { CompilerDiagnostic, CompilerDiagnosticCode, CompilerDiagnosticSeverity } from '../../../types/diagnostics'
import type { JsxCompileContext } from './types'
import { CompilerDiagnosticError } from '../../../types/diagnostics'

/** 保留兼容的字符串告警，同时携带可供构建入口消费的结构化诊断。 */
export function addJsxDiagnostic(
  context: JsxCompileContext,
  node: Node,
  code: CompilerDiagnosticCode,
  message: string,
  severity: CompilerDiagnosticSeverity = 'warning',
) {
  // 展开导入的 JSX 工厂时，克隆节点只保留 loc 中的偏移。
  const start = node.start ?? node.loc?.start.index
  const end = node.end ?? node.loc?.end.index
  context.warningDiagnostics.set(context.warnings.length, {
    code,
    severity,
    message,
    filename: node.loc?.filename ?? context.filename ?? '',
    source: 'jsx',
    loc: node.loc && start != null && end != null
      ? {
          start: { offset: start, line: node.loc.start.line, column: node.loc.start.column + 1 },
          end: { offset: end, line: node.loc.end.line, column: node.loc.end.column + 1 },
        }
      : undefined,
  })
  context.warnings.push(message)
}

/** 旧版 Babel 的多模型指令没有对应的 Vue JSX 语义。 */
export function warnUnsupportedJsxModels(context: JsxCompileContext, name: JSXIdentifier) {
  // 同一导出可能被多次展开，按原始属性的位置去重，而不是按消息去重。
  if (name.loc && name.loc.filename !== context.filename) {
    for (const diagnostic of context.warningDiagnostics.values()) {
      if (diagnostic.filename === name.loc.filename && diagnostic.loc?.start.offset === name.loc.start.index) {
        return
      }
    }
  }
  addJsxDiagnostic(context, name, 'WV1003', '不支持 JSX v-models，请为每个绑定分别使用具名 v-model，例如 v-model:foo={foo} v-model:bar={bar}。')
}

/**
 * 当动态岛中的函数式组件仍使用旧版 `(props, slots)` 签名直接访问插槽属性时发出 `WV1003` 迁移告警。
 */
export function warnLegacyFunctionalComponentSlots(
  context: JsxCompileContext,
  param: Identifier,
  paramName: string,
  propertyName: string,
  componentName?: string,
) {
  const filename = param.loc?.filename ?? context.filename ?? ''
  const offset = param.start ?? param.loc?.start.index
  if (offset != null) {
    for (const diagnostic of context.warningDiagnostics.values()) {
      if (diagnostic.code === 'WV1003' && diagnostic.filename === filename && diagnostic.loc?.start.offset === offset) {
        return
      }
    }
  }
  const access = /^[A-Z_$][\w$]*$/i.test(propertyName)
    ? `.${propertyName}`
    : `[${JSON.stringify(propertyName)}]`
  const label = componentName ? `函数式组件 ${componentName}` : '函数式组件'
  addJsxDiagnostic(
    context,
    param,
    'WV1003',
    `${label} 疑似使用了旧版 (props, ${paramName}) 签名直接访问插槽（${paramName}${access}），Vue 3 函数式组件第二个参数为 SetupContext，请迁移为 (props, { slots }) => ... 并通过 slots${access} 访问。`,
  )
}

export function createJsxDiagnostics(
  warnings: string[],
  filename: string,
  metadata?: ReadonlyMap<number, CompilerDiagnostic>,
): CompilerDiagnostic[] {
  return warnings.map((warning, index) => {
    const message = warning.startsWith('[JSX 编译]') ? warning : `[JSX 编译] ${warning}`
    return {
      code: 'WV1003',
      severity: 'warning',
      filename,
      source: 'jsx',
      ...metadata?.get(index),
      message,
    }
  })
}

export function reportJsxDiagnostics(diagnostics: CompilerDiagnostic[] | undefined, warn?: (message: string) => void) {
  for (const diagnostic of diagnostics ?? []) {
    warn?.(diagnostic.message)
    if (diagnostic.severity === 'error') {
      throw new CompilerDiagnosticError(diagnostic)
    }
  }
}
