import type { NativeCompilerScriptAnalysis } from '@weapp-vite/ast'
import type { TSInterfaceBody, TSType } from '@weapp-vite/ast/babelTypes'
import * as t from '@weapp-vite/ast/babelTypes'
import { parseJsLike } from '../../../../utils/babel'

const RESERVED_SCRIPT_SETUP_PROPS = new Set(['id', 'class', 'slot'])
const RESERVED_PROPS_WARNING = 'defineProps 中声明 id/class/slot 可能无法在小程序 properties 中正确取值，请改用其他 prop 名称。'

type PropsTypeNode = TSInterfaceBody | TSType
interface SourcePosition {
  line: number
  column: number
}

interface ReservedPropsWarningContext {
  filename?: string
  scriptSetupStart?: SourcePosition
}

interface ReservedPropsWarningResult {
  location?: SourcePosition
}

function getStaticKeyName(key: t.Expression | t.PrivateName) {
  if (t.isIdentifier(key)) {
    return key.name
  }
  if (t.isStringLiteral(key)) {
    return key.value
  }
  return undefined
}

function getTypePropertyName(key: t.Expression | t.PrivateName | t.TSEntityName) {
  if (t.isIdentifier(key)) {
    return key.name
  }
  if (t.isStringLiteral(key)) {
    return key.value
  }
  return undefined
}

function isReservedScriptSetupProp(name: string | undefined) {
  return name != null && RESERVED_SCRIPT_SETUP_PROPS.has(name)
}

function runtimePropsContainReservedName(node: t.Node | null | undefined): boolean {
  if (t.isObjectExpression(node)) {
    return node.properties.some(prop => t.isObjectProperty(prop) && !prop.computed && isReservedScriptSetupProp(getStaticKeyName(prop.key)))
  }
  if (t.isArrayExpression(node)) {
    return node.elements.some(element => t.isStringLiteral(element) && isReservedScriptSetupProp(element.value))
  }
  return false
}

function typePropsContainReservedName(typeNode: PropsTypeNode | null | undefined, scope: Map<string, PropsTypeNode>, seen = new Set<string>()): boolean {
  if (!typeNode) {
    return false
  }
  if (t.isTSTypeLiteral(typeNode)) {
    return typeNode.members.some((member) => {
      return t.isTSPropertySignature(member) && !member.computed && isReservedScriptSetupProp(getTypePropertyName(member.key))
    })
  }
  if (t.isTSInterfaceBody(typeNode)) {
    return typeNode.body.some((member) => {
      return t.isTSPropertySignature(member) && !member.computed && isReservedScriptSetupProp(getTypePropertyName(member.key))
    })
  }
  if (t.isTSIntersectionType(typeNode)) {
    return typeNode.types.some(item => typePropsContainReservedName(item, scope, seen))
  }
  if (t.isTSTypeReference(typeNode) && t.isIdentifier(typeNode.typeName)) {
    const typeName = typeNode.typeName.name
    if (seen.has(typeName)) {
      return false
    }
    const resolved = scope.get(typeName)
    if (!resolved) {
      return false
    }
    seen.add(typeName)
    return typePropsContainReservedName(resolved, scope, seen)
  }
  return false
}

function getDefinePropsLocation(node: t.CallExpression): SourcePosition | undefined {
  const start = node.loc?.start
  if (!start) {
    return undefined
  }
  return {
    line: start.line,
    column: start.column,
  }
}

function resolveSourceLocation(location: SourcePosition | undefined, scriptSetupStart: SourcePosition | undefined) {
  if (!location) {
    return undefined
  }
  if (!scriptSetupStart) {
    return location
  }
  return {
    line: scriptSetupStart.line + location.line - 1,
    column: location.line === 1
      ? scriptSetupStart.column + location.column
      : location.column,
  }
}

function createReservedPropsWarning(location: SourcePosition | undefined, filename: string | undefined) {
  if (!location || !filename) {
    return RESERVED_PROPS_WARNING
  }
  return `${filename}:${location.line}:${location.column + 1} ${RESERVED_PROPS_WARNING}`
}

function detectDefinePropsReservedName(scriptSetupCode: string): ReservedPropsWarningResult | undefined {
  if (!scriptSetupCode.includes('defineProps') && !scriptSetupCode.includes('\\u')) {
    return undefined
  }
  try {
    const calls: t.CallExpression[] = []
    const scope = new Map<string, PropsTypeNode>()
    t.traverseFast(parseJsLike(scriptSetupCode), (node) => {
      if (node.type === 'TSInterfaceDeclaration') {
        scope.set(node.id.name, node.body)
      }
      else if (node.type === 'TSTypeAliasDeclaration') {
        scope.set(node.id.name, node.typeAnnotation)
      }
      else if (node.type === 'CallExpression' && t.isIdentifier(node.callee, { name: 'defineProps' })) {
        calls.push(node)
      }
    })
    // 先收齐类型声明，保留对后置类型和循环引用的处理。
    for (const call of calls) {
      const params = (call as { typeParameters?: { params?: t.Node[] } }).typeParameters ?? call.typeArguments
      if (runtimePropsContainReservedName(call.arguments[0]) || typePropsContainReservedName(params?.params?.[0] as PropsTypeNode | undefined, scope)) {
        return { location: getDefinePropsLocation(call) }
      }
    }
  }
  catch {
    return undefined
  }
}

export function warnReservedScriptSetupProps(
  scriptSetupCode: string | undefined,
  warn: ((message: string) => void) | undefined,
  context: ReservedPropsWarningContext = {},
  diagnostic?: NativeCompilerScriptAnalysis['reservedPropsDiagnostic'],
) {
  if (!scriptSetupCode || !warn) {
    return
  }
  const offset = diagnostic?.warningOffset
  const lines = offset === undefined ? undefined : scriptSetupCode.slice(0, offset).split(/\r\n|[\r\n\u2028\u2029]/)
  const result = diagnostic
    ? lines && { location: { line: lines.length, column: lines.at(-1)!.length } }
    : detectDefinePropsReservedName(scriptSetupCode)
  if (!result) {
    return
  }
  const location = resolveSourceLocation(result.location, context.scriptSetupStart)
  warn?.(createReservedPropsWarning(location, context.filename))
}
