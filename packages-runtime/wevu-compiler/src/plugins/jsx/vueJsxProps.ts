import type { Expression, JSXAttribute, JSXOpeningElement, Span } from 'oxc-parser'
import type { VueJsxTransformOptions } from './vueJsxTransform'
import { isOn, PatchFlags } from '@vue/shared'
import { decodeHTMLStrict } from 'entities'

/** 字符串是生成的语法，区间引用源文件中需要保留的表达式。 */
export type JsxCode = string | Span | JsxCode[]
export interface JsxEmitContext {
  filename: string
  eventParam: string
  slotParam: string
  options: VueJsxTransformOptions
  helper: (name: string) => string
}

function attributeValue(attr: JSXAttribute): Expression | undefined {
  const value = attr.value
  if (value?.type === 'JSXExpressionContainer') {
    return value.expression.type === 'JSXEmptyExpression' ? undefined : value.expression
  }
  return value ?? undefined
}

function modelHelper(opening: JSXOpeningElement) {
  if (opening.name.type === 'JSXIdentifier' && opening.name.name === 'select') {
    return 'vModelSelect'
  }
  const type = opening.attributes.find((attr): attr is JSXAttribute => attr.type === 'JSXAttribute' && attr.name.type === 'JSXIdentifier' && attr.name.name === 'type')
  const value = type && attributeValue(type)
  if (value?.type === 'Literal') {
    if (value.value === 'checkbox') {
      return 'vModelCheckbox'
    }
    if (value.value === 'radio') {
      return 'vModelRadio'
    }
  }
  return 'vModelText'
}

function modelBindings(name: string, expression: Expression, component: boolean, filename: string) {
  const multiple = name === 'v-models'
  if (multiple && (!component || expression.type !== 'ArrayExpression')) {
    throw new SyntaxError(`${filename}: v-models requires an array of component bindings`)
  }
  const [key, ...suffixes] = name.split('_')
  const argument = key!.split(':')[1]
  const entries = multiple && expression.type === 'ArrayExpression' ? expression.elements : [expression]
  return entries.map((entry) => {
    if (multiple && entry?.type !== 'ArrayExpression') {
      throw new SyntaxError(`${filename}: v-models requires an array of tuples`)
    }
    const [input, second, third] = entry?.type === 'ArrayExpression' ? entry.elements : [entry]
    let target = input
    while (target?.type === 'TSAsExpression' || target?.type === 'TSNonNullExpression' || target?.type === 'ParenthesizedExpression' || target?.type === 'TSSatisfiesExpression') {
      target = target.expression
    }
    if (!target || (target.type !== 'Identifier' && target.type !== 'MemberExpression')) {
      throw new SyntaxError(`${filename}: ${name} requires an assignable expression`)
    }
    const arg = second?.type === 'ArrayExpression' ? undefined : second
    const modifiers = second?.type === 'ArrayExpression' ? second : third
    const keys = new Set(suffixes)
    if (modifiers?.type === 'ArrayExpression') {
      for (const item of modifiers.elements) {
        if (item?.type === 'Literal' && typeof item.value === 'string') {
          keys.add(item.value)
        }
      }
    }
    const modifierCode = keys.size ? `{ ${[...keys].map(key => `${JSON.stringify(key)}: true`).join(', ')} }` : ''
    const prop = argument ?? (arg?.type === 'Literal' && typeof arg.value === 'string' ? arg.value : 'modelValue')
    const dynamic = arg && arg.type !== 'Literal' && arg.type !== 'SpreadElement' ? arg : undefined
    return { target, prop, dynamic, modifierCode }
  })
}

/** 生成 Wevu 支持的 Vue VNode 属性、模型更新回调及指令，保持 spread 的求值顺序。 */
export function compileJsxProps(opening: JSXOpeningElement | undefined, component: boolean, ctx: JsxEmitContext) {
  const directives: JsxCode[] = []
  const groups: JsxCode[] = []
  const fields: JsxCode[] = []
  const positions = new Map<string, number>()
  const dynamic = new Set<string>()
  let flags = 0
  let needsPatch = false
  let condition: JsxCode | undefined
  let slots: JsxCode | undefined
  let text: Expression | string | undefined
  function flush() {
    if (fields.length) {
      groups.push(['{ ', ...fields, ' }'])
      fields.length = 0
      positions.clear()
    }
  }
  function field(key: string | JsxCode[], value: JsxCode) {
    const previous = typeof key === 'string' ? positions.get(key) : undefined
    if (previous !== undefined && ctx.options.mergeProps !== false) {
      if (key === 'class' || key === 'style' || (typeof key === 'string' && isOn(key))) {
        const prior = fields[previous]!
        if (Array.isArray(prior) && prior[0] === '[') {
          prior.splice(-1, 0, ', ', value)
        }
        else {
          fields[previous] = ['[', prior, ', ', value, ']']
        }
      }
      return
    }
    if (fields.length) {
      fields.push(', ')
    }
    fields.push(typeof key === 'string' ? key === '__proto__' ? '["__proto__"]' : JSON.stringify(key) : key, ': ')
    if (typeof key === 'string') {
      positions.set(key, fields.length)
    }
    fields.push(value)
  }
  function spread(value: JsxCode) {
    flags = PatchFlags.FULL_PROPS
    if (ctx.options.mergeProps === false) {
      if (fields.length) {
        fields.push(', ')
      }
      fields.push('...', value)
    }
    else {
      flush()
      groups.push(value)
    }
  }
  function directive(helper: string, value: JsxCode, argument?: JsxCode, modifiers?: string) {
    if (directives.length) {
      directives.push(', ')
    }
    directives.push(`[${ctx.helper(helper)}, `, value)
    if (argument || modifiers) {
      directives.push(', ', argument ?? 'void 0')
    }
    directives.push(modifiers ? `, ${modifiers}]` : ']')
  }
  for (const attr of opening?.attributes ?? []) {
    if (attr.type === 'JSXSpreadAttribute') {
      spread(attr.argument)
      continue
    }
    const raw = attr.name.type === 'JSXIdentifier' ? attr.name.name : `${attr.name.namespace.name}:${attr.name.name.name}`
    const name = raw.replace(/^v(If|Text|Slots|Show|Html|Models?)(?=$|:|_)/, (_, directive: string) => `v-${directive.toLowerCase()}`)
    const expression = attributeValue(attr)
    const value = attr.value?.type === 'Literal' ? JSON.stringify(decodeHTMLStrict(attr.value.value)) : expression ?? 'true'
    if (name === 'v-if') {
      condition = value
    }
    else if (name === 'v-text') {
      text = value
    }
    else if (name === 'v-slots') {
      slots = value
    }
    else if (name === 'v-show') {
      directive('vShow', value)
    }
    else if (name === 'v-html') {
      field('innerHTML', value)
      dynamic.add('innerHTML')
    }
    else if (name === 'v-models' || /^v-model(?:$|:|_)/.test(name)) {
      if (!expression || attr.value?.type !== 'JSXExpressionContainer') {
        throw new SyntaxError(`${ctx.filename}: ${name} requires a JSX expression`)
      }
      for (const model of modelBindings(name, expression, component, ctx.filename)) {
        const { target, prop, dynamic: key, modifierCode } = model
        if (component) {
          field(key ? ['[', key, ']'] : prop, target)
          if (modifierCode) {
            field(key ? ['[(', key, ') + "Modifiers"]'] : `${prop === 'modelValue' ? 'model' : prop}Modifiers`, modifierCode)
          }
          dynamic.add(prop)
        }
        else {
          directive(modelHelper(opening!), target, key ?? (prop === 'modelValue' ? undefined : JSON.stringify(prop)), modifierCode)
        }
        const update = `onUpdate:${prop}`
        field(key ? ['["onUpdate:" + (', key, ')]'] : update, [`(${ctx.eventParam}) => `, target, ` = ${ctx.eventParam}`])
        if (key) {
          flags = PatchFlags.FULL_PROPS
        }
        dynamic.add(update)
      }
    }
    else if ((name === 'on' || name === 'nativeOn') && ctx.options.transformOn !== false) {
      spread([`${ctx.helper('transformOn')}(`, value, ')'])
    }
    else if (!name.startsWith('v-')) {
      field(name, value)
      if (name === 'ref') {
        needsPatch = true
      }
      else if (name !== 'key' && expression && expression.type !== 'Literal') {
        if (!component && name === 'class') {
          flags |= PatchFlags.CLASS
        }
        else if (!component && name === 'style') {
          flags |= PatchFlags.STYLE
        }
        else {
          dynamic.add(name)
          if (!component && isOn(name) && name.toLowerCase() !== 'onclick' && name !== 'onUpdate:modelValue') {
            flags |= PatchFlags.NEED_HYDRATION
          }
        }
      }
    }
  }
  flush()
  let props: JsxCode = groups[0] ?? 'null'
  if (groups.length > 1) {
    props = [`${ctx.helper('mergeProps')}(`, groups[0]!]
    for (let i = 1; i < groups.length; i++) {
      props.push(', ', groups[i]!)
    }
    props.push(')')
  }
  if (flags & PatchFlags.FULL_PROPS) {
    flags = PatchFlags.FULL_PROPS
    dynamic.clear()
  }
  else if (dynamic.size) {
    flags |= PatchFlags.PROPS
  }
  if (!flags && (needsPatch || directives.length)) {
    flags = PatchFlags.NEED_PATCH
  }
  const patch = ctx.options.optimize === false || !flags ? '' : `, ${flags}${dynamic.size ? `, ${JSON.stringify([...dynamic])}` : ''}`
  return { props, directives, condition, text, slots, flags: patch }
}
