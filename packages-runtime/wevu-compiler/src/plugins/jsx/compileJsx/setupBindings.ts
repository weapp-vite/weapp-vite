import type { Expression, ObjectExpression } from '@weapp-vite/ast/babelTypes'
import type { JsxCompileContext } from './types'
import { getObjectPropertyByKey, unwrapTypeScriptExpression } from '@weapp-vite/ast'
import * as t from '@weapp-vite/ast/babelTypes'
import { unwrapTypeLikeExpression } from '../../vue/transform/scriptComponent'

const REF_FACTORIES = new Set(['ref', 'shallowRef', 'computed', 'customRef', 'toRef', 'useModel', 'useTemplateRef'])
const REF_OBJECT_FACTORIES = new Set(['toRefs', 'storeToRefs'])

export function resolveSetupFunction(component: ObjectExpression) {
  const setup = getObjectPropertyByKey(component, 'setup')
  if (t.isObjectMethod(setup)) {
    return setup
  }
  if (t.isObjectProperty(setup) && t.isExpression(setup.value)) {
    const value = unwrapTypeLikeExpression(setup.value)
    if (t.isFunctionExpression(value) || t.isArrowFunctionExpression(value)) {
      return value
    }
  }
  return undefined
}

export function functionReturn(body: t.BlockStatement | Expression) {
  if (!t.isBlockStatement(body)) {
    return { value: unwrapTypeLikeExpression(body) }
  }
  for (const statement of body.body) {
    if (t.isReturnStatement(statement) && statement.argument) {
      return { value: unwrapTypeLikeExpression(statement.argument), statement }
    }
  }
}

/** 分析和剥离必须选中同一个 setup 返回值，包括简写箭头与 TS 包装。 */
export function resolveSetupRender(component: ObjectExpression) {
  const setup = resolveSetupFunction(component)
  if (!setup) {
    return
  }
  const returned = functionReturn(setup.body)
  const closure = returned?.value
  if (!t.isArrowFunctionExpression(closure) && !t.isFunctionExpression(closure)) {
    return
  }
  const expression = functionReturn(closure.body)?.value
  if (expression) {
    return { setup, statement: returned?.statement, expression }
  }
}

type SetupFunction = t.ObjectMethod | t.ArrowFunctionExpression | t.FunctionExpression

export function collectSetupLocals(setup: SetupFunction) {
  const locals = new Set<string>()
  for (const parameter of setup.params) {
    Object.keys(t.getBindingIdentifiers(parameter)).forEach(name => locals.add(name))
  }
  if (t.isBlockStatement(setup.body)) {
    for (const statement of setup.body.body) {
      if (t.isVariableDeclaration(statement) || t.isFunctionDeclaration(statement) || t.isClassDeclaration(statement)) {
        Object.keys(t.getOuterBindingIdentifiers(statement)).forEach(name => locals.add(name))
      }
    }
  }
  return locals
}

export function collectSetupRefBindings(setup: SetupFunction, context: JsxCompileContext) {
  const refs = new Set<string>()
  if (!t.isBlockStatement(setup.body)) {
    return refs
  }
  const locals = collectSetupLocals(setup)
  function importedApi(expression: Expression) {
    if (t.isIdentifier(expression) && !locals.has(expression.name)) {
      const imported = context.importedBindings?.get(expression.name)
      return imported && ['wevu', 'vue'].includes(imported.source) ? imported.importedName : undefined
    }
    if (t.isMemberExpression(expression) && !expression.computed && t.isIdentifier(expression.object) && t.isIdentifier(expression.property) && !locals.has(expression.object.name)) {
      const imported = context.importedBindings?.get(expression.object.name)
      return imported?.importedName === '*' && ['wevu', 'vue'].includes(imported.source) ? expression.property.name : undefined
    }
    return undefined
  }
  function isRef(expression: Expression): boolean {
    const value = unwrapTypeScriptExpression(expression)
    if (t.isIdentifier(value)) {
      return refs.has(value.name)
    }
    if (!t.isCallExpression(value) || !t.isExpression(value.callee)) {
      return false
    }
    const api = importedApi(value.callee)
    if (api && REF_FACTORIES.has(api)) {
      return true
    }
    const first = value.arguments[0]
    return (api === 'readonly' || api === 'shallowReadonly') && t.isExpression(first) && isRef(first)
  }
  // 只有不可重新绑定的局部变量，才能静态保证其始终遵守 ref 解包契约。
  const declarations = setup.body.body.flatMap(statement => t.isVariableDeclaration(statement) && statement.kind === 'const' ? statement.declarations : [])
  for (const declaration of declarations) {
    if (!declaration.init) {
      continue
    }
    if (t.isIdentifier(declaration.id) && isRef(declaration.init)) {
      refs.add(declaration.id.name)
    }
    else if (t.isObjectPattern(declaration.id) && t.isCallExpression(declaration.init) && t.isExpression(declaration.init.callee)) {
      const api = importedApi(declaration.init.callee)
      if (api && REF_OBJECT_FACTORIES.has(api)) {
        for (const property of declaration.id.properties) {
          if (t.isObjectProperty(property) && t.isIdentifier(property.value)) {
            refs.add(property.value.name)
          }
        }
      }
    }
  }
  return refs
}
