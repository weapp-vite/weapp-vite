import type { Options } from 'css-select'
import type { Selector } from 'css-what'
import type { SelectorQueryNode } from './selectorQueryTree'
import { compile, selectAll } from 'css-select'
import { AttributeAction, parse, SelectorType } from 'css-what'
import { getInspectionChildren, getInspectionParent } from './inspectionTree'

interface DomNodeLike {
  attribs?: Record<string, string>
  children?: DomNodeLike[]
  data?: string
  name?: string
  parent?: DomNodeLike | null
  type?: string
}

type SelectorAdapter<Node extends DomNodeLike> = NonNullable<Options<Node, Node>['adapter']>

function createAdapter<Node extends DomNodeLike>(
  getChildren: SelectorAdapter<Node>['getChildren'],
  getParent: SelectorAdapter<Node>['getParent'],
): SelectorAdapter<Node> {
  const adapter: SelectorAdapter<Node> = {
    isTag: (node): node is Node => node.type === 'tag',
    getAttributeValue: (node, name) => node.attribs?.[name],
    getChildren,
    getName: node => node.name ?? '',
    getParent,
    getSiblings: (node) => {
      const parent = getParent(node)
      return parent ? getChildren(parent) : [node]
    },
    getText: node => node.type === 'text' ? node.data ?? '' : getChildren(node).map(child => adapter.getText(child)).join(''),
    hasAttrib: (node, name) => Object.hasOwn(node.attribs ?? {}, name),
    removeSubsets: (nodes) => {
      const unique = new Set(nodes)
      return [...unique].filter((node) => {
        for (let parent = getParent(node); parent; parent = getParent(parent)) {
          if (unique.has(parent)) {
            return false
          }
        }
        return true
      })
    },
  }
  return adapter
}

const renderedAdapter = createAdapter<DomNodeLike>(node => node.children ?? [], node => node.parent ?? null)
const inspectionAdapter = createAdapter<DomNodeLike>(getInspectionChildren, getInspectionParent)
const selectorQueryAdapter = createAdapter<SelectorQueryNode>(node => node.children ?? [], node => node.parent ?? null)

function resolveComponentTags(selectors: Selector[][]): Selector[][] {
  return selectors.map(group => group.map((token): Selector => {
    if (token.type === SelectorType.Pseudo && Array.isArray(token.data)) {
      return { ...token, data: resolveComponentTags(token.data) }
    }
    if (token.type !== SelectorType.Tag || token.namespace !== null || token.name === 'page') {
      return token
    }
    const component: Selector = {
      type: SelectorType.Attribute,
      name: 'data-sim-component',
      action: token.name === 'component' ? AttributeAction.Exists : AttributeAction.Equals,
      value: token.name === 'component' ? '' : token.name,
      ignoreCase: false,
      namespace: null,
    }
    return token.name === 'component'
      ? component
      : { type: SelectorType.Pseudo, name: 'is', data: [[token], [component]] }
  }))
}

function queryWithAdapter(root: DomNodeLike, selector: string, adapter: SelectorAdapter<DomNodeLike>): DomNodeLike[] {
  const parsed = parse(selector)
  const query = resolveComponentTags(parsed)
  // page 是自动化协议的可查询根节点，普通组件查询仍只搜索后代。
  const includesPageRoot = root.type === 'tag' && root.name === 'page'
    && parsed.some(group => group.some(token => token.type === SelectorType.Tag && token.name === 'page'))
  return selectAll(query, includesPageRoot ? [root] : root, { adapter, cacheResults: false })
}

export function querySelectorAll(root: DomNodeLike, selector: string): DomNodeLike[] {
  return queryWithAdapter(root, selector, renderedAdapter)
}

export function queryInspectionSelectorAll(root: DomNodeLike, selector: string): DomNodeLike[] {
  return queryWithAdapter(root, selector, inspectionAdapter)
}

const SELECTOR_LEXEMES_RE = /\\[\s\S]|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[[\]()]|>{3,}|\|\|/g

function parseSelectorQuery(selector: string) {
  if (!selector.includes('>>>')) {
    return { groups: parse(selector), deep: false }
  }
  let attribute = false
  let parentheses = 0
  let column = false
  let deep = false
  // css-what 能校验组合符的位置。借用 css-select 不支持的列组合符，
  // 仅替换位于选择器层的 >>>，保留属性值、转义、注释和伪类参数。
  const normalized = selector.replace(SELECTOR_LEXEMES_RE, (lexeme) => {
    if (lexeme === '[') {
      attribute = true
    }
    else if (lexeme === ']') {
      attribute = false
    }
    else if (!attribute) {
      if (lexeme === '(') {
        parentheses++
      }
      else if (lexeme === ')') {
        parentheses--
      }
      else if (parentheses === 0 && lexeme === '>>>') {
        deep = true
        return '||'
      }
      else if (parentheses === 0 && lexeme === '||') {
        column = true
      }
    }
    return lexeme
  })
  if (deep && column) {
    throw new Error('Column combinators are not supported by SelectorQuery.')
  }
  return { groups: parse(normalized), deep }
}

function matchDeepAncestor(left: (node: SelectorQueryNode) => boolean) {
  // 每段只缓存本次查询内的祖先匹配，兄弟分支共用其父链的结果。
  const cache = new WeakMap<SelectorQueryNode, boolean>()
  return (node: SelectorQueryNode) => {
    const first = node.parent ?? node.shadowHost
    let ancestor = first
    let matched = false
    while (ancestor) {
      const cached = cache.get(ancestor)
      if (cached !== undefined) {
        matched = cached
        break
      }
      if (left(ancestor)) {
        matched = true
        cache.set(ancestor, true)
        break
      }
      ancestor = ancestor.parent ?? ancestor.shadowHost
    }
    for (let visited = first; visited && visited !== ancestor; visited = visited.parent ?? visited.shadowHost) {
      cache.set(visited, matched)
    }
    return matched
  }
}

function compileSelectorQueryGroup(group: Selector[], root: SelectorQueryNode, deep: boolean) {
  const options = { adapter: selectorQueryAdapter, cacheResults: false }
  let withinScope = (node: SelectorQueryNode) => node.scope === root.scope
  let start = 0
  if (deep) {
    for (let index = 0; index < group.length; index++) {
      if (group[index]!.type !== SelectorType.ColumnCombinator) {
        continue
      }
      if (index === start || index === group.length - 1) {
        throw new Error('SelectorQuery >>> requires a selector on both sides.')
      }
      const left = compile([group.slice(start, index)], { ...options, rootFunc: withinScope }, start === 0 ? root : undefined)
      withinScope = matchDeepAncestor(left)
      start = index + 1
    }
  }
  return compile([start ? group.slice(start) : group], { ...options, rootFunc: withinScope }, start === 0 ? root : undefined)
}

export function queryWxSelectorTree(root: SelectorQueryNode, selector: string, single: boolean) {
  const { groups, deep } = parseSelectorQuery(selector)
  if (!groups.length) {
    return []
  }
  const includeRoot = root.scope === root || (root.name === 'page'
    && groups.some(group => group.some(token => token.type === SelectorType.Tag && token.name === 'page')))
  const predicates = groups.map(group => compileSelectorQueryGroup(group, root, deep))
  const matches: SelectorQueryNode[] = []
  const visit = (node: SelectorQueryNode, include = true): boolean => {
    if (include && predicates.some(predicate => predicate(node))) {
      matches.push(node)
      if (single) {
        return true
      }
    }
    if (deep && node.templateRoot && visit(node.templateRoot)) {
      return true
    }
    for (const child of node.children ?? []) {
      if (visit(child)) {
        return true
      }
    }
    return false
  }
  visit(root, includeRoot)
  return matches
}
