import type { Expression, JSXElement, Node } from 'oxc-parser'
import type { VueJsxTransformOptions } from './vueJsxTransform'
import { isHTMLTag, isOn, isSVGTag, toHandlerKey } from '@vue/shared'
import MagicString from 'magic-string'
import { parseSync } from 'oxc-parser'
import { ScopeTracker, walk } from 'oxc-walker'
import { isBuiltinComponent } from '../../auto-import-components/builtin'
import { WE_VU_MODULE_ID } from '../../constants'

const DIRECTIVE_ALIAS = /^v(If|Text|Slots|Show|Html|Model)(?=$|_)/
const HELPER_NAME = /^(?:_[a-z]|\$event$)/i

function isNativeTag(name: string) {
  return name === 'slot' || isBuiltinComponent(name) || isHTMLTag(name) || isSVGTag(name)
}

// 只放行原生标签和至多一个简单属性（含扁平对象或数组）。属性去重、嵌套语法仍由 Oxc 判断。
const SIMPLE_OPENING = /<([a-z][a-z0-9-]*)(?:\s+([a-zA-Z][a-zA-Z0-9-]*)(?:\s*=\s*(?:"[^"<>]*"|'[^'<>]*'|\{\s*(?:[\w.]+|\{[\w\s.,:'"-]*\}|\[[\w\s.,'"-]*\])\s*\}))?)?\s*\/?>/y

export function needsJsxAdapter(source: string) {
  // 标签名前的注释也以 </ 开头，不能按闭标签跳过。
  if (/[_$\\]|\.\.\.|<\/[/*]/.test(source)) {
    return true
  }
  for (let i = source.indexOf('<'); i !== -1; i = source.indexOf('<', i + 1)) {
    if (source[i + 1] === '/' || source[i + 1] === '>') {
      continue
    }
    SIMPLE_OPENING.lastIndex = i
    const match = SIMPLE_OPENING.exec(source)
    if (!match || !isNativeTag(match[1]!)) {
      return true
    }
    const prop = match[2]
    if (prop && (prop === 'on' || prop === 'nativeOn' || DIRECTIVE_ALIAS.test(prop) || (prop === 'v-model' && match[0].includes('[')))) {
      return true
    }
  }
  return false
}

export interface VueJsxInput {
  source: MagicString
  lang: 'jsx' | 'tsx'
  prefix: string
  protectedNames: Set<string>
  propNames: Map<string, string>
  spreadChild: boolean
  dynamicModel: boolean
}

function unwrap(value: Expression) {
  while (value.type === 'ParenthesizedExpression' || value.type === 'TSAsExpression' || value.type === 'TSSatisfiesExpression' || value.type === 'TSNonNullExpression') {
    value = value.expression
  }
  return value
}

function parseInput(source: string, filename: string) {
  const tsx = parseSync(filename, source, { lang: 'tsx', sourceType: 'module' })
  if (!tsx.errors.length) {
    return { program: tsx.program, lang: 'tsx' as const }
  }
  // 纯 JSX 支持未加括号的 <view/>.type 等语法。
  const jsx = parseSync(filename, source, { lang: 'jsx', sourceType: 'module' })
  if (jsx.errors.length) {
    throw new SyntaxError(`${filename}: ${tsx.errors[0]!.message}`)
  }
  return { program: jsx.program, lang: 'jsx' as const }
}

/** 仅将小程序的宿主约定归一化为上游支持的 JSX，不在这里生成 VNode。 */
export function prepareVueJsxInput(code: string, filename: string, options: VueJsxTransformOptions): VueJsxInput {
  const { program, lang } = parseInput(code, filename)
  let prefix = 'WevuJsx'
  while (code.includes(prefix)) {
    prefix += '$'
  }
  const source = new MagicString(code)
  const protectedNames = new Set<string>()
  const propNames = new Map<string, string>()
  const userName = (name: string) => HELPER_NAME.test(name) ? `${prefix}${name}` : name
  const scope = new ScopeTracker({ preserveExitedScopes: true })
  walk(program, { scopeTracker: scope })
  scope.freeze()
  const imports = new Set<string>()
  const components = new Map<string, string>()
  let spreadChild = false
  let dynamicModel = false
  const skipped = new Set<Node>()
  function helper(name: string) {
    imports.add(name)
    return `${prefix}${name}`
  }
  function tag(node: JSXElement, name: string) {
    let local = components.get(name)
    if (!local) {
      local = `${prefix}Tag${components.size}`
      components.set(name, local)
      helper(name === 'Fragment' ? 'Fragment' : 'resolveComponent')
    }
    const opening = node.openingElement.name
    skipped.add(opening)
    source.overwrite(opening.start, opening.end, local)
    const closing = node.closingElement?.name
    if (closing) {
      skipped.add(closing)
      source.overwrite(closing.start, closing.end, local)
    }
  }
  function slots(node: JSXElement, parent: Node | null) {
    if (!node.closingElement || node.openingElement.attributes.some(attr => attr.type === 'JSXAttribute' && (attr.name.name === 'v-slots' || attr.name.name === 'vSlots'))) {
      return
    }
    const children = node.children.filter(child => child.type !== 'JSXText' || child.value.trim())
    const assigned = parent?.type === 'AssignmentExpression' && parent.left.type === 'Identifier' ? parent.left.name : undefined
    const child = children[0]
    if (children.length === 1 && child?.type === 'JSXExpressionContainer' && child.expression.type !== 'JSXEmptyExpression') {
      const value = unwrap(child.expression)
      const forward = value.type === 'MemberExpression' && !value.computed && value.property.type === 'Identifier' && ['slots', '$slots'].includes(value.property.name)
      if (value.type === 'Identifier' || value.type === 'CallExpression' || forward) {
        const explicit = options.enableObjectSlots === false
        // 插槽对象和工厂调用只读取一次，普通变量在真正渲染插槽时再取值。
        const lazy = value.type === 'Identifier' && value.name !== assigned ? `, () => [${userName(value.name)}]` : ''
        source.overwrite(node.openingElement.end - 1, child.start + 1, explicit ? ' v-slots={{default: () => [' : ` v-slots={${helper('normalizeSlots')}(`)
        source.overwrite(child.end - 1, node.closingElement.start, explicit ? ']}}>' : `${lazy})}>`)
      }
    }
    else if (assigned) {
      // x = <Card>{x}...</Card> 的默认插槽必须保留赋值前的 x。
      let capture = false
      for (const item of children) {
        if (item.type === 'JSXExpressionContainer' && item.expression.type === 'Identifier' && item.expression.name === assigned) {
          skipped.add(item.expression)
          source.overwrite(item.expression.start, item.expression.end, `${prefix}Previous`)
          capture = true
        }
      }
      if (capture) {
        source.prependRight(node.start, `((${prefix}Previous) => `)
        source.appendLeft(node.end, `)(${userName(assigned)})`)
      }
    }
  }
  function attributes(node: JSXElement) {
    const seen = new Set<string>()
    for (const attr of node.openingElement.attributes) {
      if (attr.type === 'JSXSpreadAttribute') {
        seen.clear()
        continue
      }
      skipped.add(attr.name)
      if (attr.name.type === 'JSXNamespacedName' && attr.name.namespace.name === 'v-on') {
        source.overwrite(attr.name.start, attr.name.end, toHandlerKey(attr.name.name.name))
        continue
      }
      const keyNode = attr.name.type === 'JSXNamespacedName' ? attr.name.namespace : attr.name
      const key = keyNode.name.replace(DIRECTIVE_ALIAS, (_, directive: string) => `v-${directive.toLowerCase()}`)
      if (key !== keyNode.name) {
        source.overwrite(keyNode.start, keyNode.end, key)
      }
      if (attr.name.type === 'JSXNamespacedName') {
        continue
      }
      if ((key === 'on' || key === 'nativeOn') && options.transformOn !== false && attr.value?.type === 'JSXExpressionContainer') {
        source.overwrite(attr.name.start, attr.name.end, 'v-on')
        seen.clear()
        continue
      }
      if ((key === 'v-model' || key.startsWith('v-model_')) && attr.value?.type === 'JSXExpressionContainer' && attr.value.expression.type === 'ArrayExpression') {
        const [, arg, modifiers] = attr.value.expression.elements
        // 仅标记动态参数，避免修正上游后缀时误改用户写的 [key + 'modifiers']。
        if ((modifiers || key !== 'v-model') && arg && arg.type !== 'Literal' && arg.type !== 'ArrayExpression' && arg.type !== 'SpreadElement') {
          dynamicModel = true
          source.appendLeft(arg.start, `${prefix}ModelKey(`)
          source.prependRight(arg.end, ')')
        }
      }
      if (key.startsWith('v-')) {
        continue
      }
      if (key !== 'class' && key !== 'style' && !isOn(key) && options.mergeProps !== false && seen.has(key)) {
        source.remove(attr.start, attr.end)
        skipped.add(attr)
        continue
      }
      seen.add(key)
      // rc.8 也会把普通属性的下划线后缀解析成指令修饰符。
      if (key === '$event' || (key.includes('_') && !isOn(key))) {
        const local = `${prefix}Prop${propNames.size}`
        propNames.set(local, key)
        source.overwrite(keyNode.start, keyNode.end, local)
      }
    }
  }
  walk(program, {
    scopeTracker: scope,
    enter(node, parent) {
      if (skipped.has(node)) {
        this.skip()
        return
      }
      // vuejs/vue-jsx#94 发布前隔离用户的同名绑定；不要让生成的 $event 遮蔽模型目标。
      if ((node.type === 'Identifier' || node.type === 'JSXIdentifier') && HELPER_NAME.test(node.name)) {
        protectedNames.add(node.name)
        source.overwrite(node.start, node.end, userName(node.name))
      }
      if (node.type === 'JSXSpreadChild') {
        spreadChild = true
        source.overwrite(node.start, node.expression.start, `{${prefix}Spread(`)
        source.overwrite(node.expression.end, node.end, ') }')
      }
      if (node.type !== 'JSXElement') {
        return
      }
      const { name } = node.openingElement
      if (name.type === 'JSXNamespacedName') {
        throw new SyntaxError(`${filename}: JSX namespaced tags are not supported`)
      }
      if (name.type === 'JSXMemberExpression') {
        slots(node, parent)
      }
      else if (!isNativeTag(name.name)) {
        // 上游对小写名称采用字符串。Wevu 仍允许词法作用域中的小写组件和带连字符的外部组件。
        if (!scope.isDeclared(name.name)) {
          tag(node, name.name)
        }
        else if (/^[a-z]/.test(name.name)) {
          source.prependRight(name.start, `${prefix}Local.`)
          if (node.closingElement) {
            source.prependRight(node.closingElement.name.start, `${prefix}Local.`)
          }
        }
        slots(node, parent)
      }
      if (node.openingElement.attributes.length) {
        attributes(node)
      }
    },
  })
  if (imports.size || components.size) {
    let at = program.hashbang?.end ?? 0
    for (const statement of program.body) {
      if (statement.type !== 'ExpressionStatement' || statement.directive == null) {
        break
      }
      at = statement.end
    }
    const preamble = imports.size ? `import { ${[...imports].map(key => `${key} as ${prefix}${key}`).join(', ')} } from '${WE_VU_MODULE_ID}';\n` : ''
    const declarations = [...components].map(([name, local]) => {
      const value = name === 'Fragment' ? `${prefix}Fragment` : `${prefix}resolveComponent(${JSON.stringify(name)})`
      return `const ${local} = ${value};\n`
    })
    source.appendLeft(at, `${at ? '\n' : ''}${preamble}${declarations.join('')}`)
  }
  return { source, lang, prefix, protectedNames, propNames, spreadChild, dynamicModel }
}
