import type { HeadlessTestingLogicalNode } from '@mpcore/simulator'

export type TextMatcher = string | RegExp

export interface TextMatchOptions {
  exact?: boolean
  normalizer?: (text: string) => string
}

export interface RoleQueryOptions extends TextMatchOptions {
  name?: TextMatcher
  checked?: boolean
  selected?: boolean
  disabled?: boolean
  expanded?: boolean
  pressed?: boolean
  level?: number
  /**
   * Testing Library 风格的隐藏节点选项：`true` 包含隐藏节点，`false` 排除。
   * 与 `includeHidden` 同义，二者同时出现时 `includeHidden` 优先。
   * 省略时：`screen.*` 保持原有包含行为，locator 默认排除。
   */
  hidden?: boolean
  /**
   * Playwright / Vitest browser 风格的隐藏节点选项，语义与 `hidden` 相同：
   * 传 `false` 时排除节点自身或祖先带显式 `hidden` / `aria-hidden` 的节点。
   * 省略时：`screen.*` 保持原有包含行为，locator 默认传 `false`。
   */
  includeHidden?: boolean
}

export interface LabelLookup {
  /** `aria-labelledby` 或 `aria-label` 提供的名称，任意节点可用。 */
  ariaLabelText: (node: HeadlessTestingLogicalNode) => string | undefined
  /** `label[for]` 或嵌套 `<label>` 的关联文本，仅对可标注控件生效；用于 accessible name 时取优先级最高的一项。 */
  labelAssociationText: (node: HeadlessTestingLogicalNode) => string | undefined
  /** 全部 label 关联文本；查询按任一匹配，与 Testing Library 一致。 */
  labelAssociationTexts: (node: HeadlessTestingLogicalNode) => string[]
  labelText: (node: HeadlessTestingLogicalNode) => string | undefined
  isHidden?: (node: HeadlessTestingLogicalNode) => boolean
}

/** 与 Testing Library / Vitest browser 一致的文本归一化：合并连续空白并去除首尾空白。 */
export function defaultNormalizeText(value: string) {
  return value.replace(/\s+/gu, ' ').trim()
}

export function matchesText(value: string, matcher: TextMatcher, options: TextMatchOptions = {}) {
  const normalized = options.normalizer ? options.normalizer(value) : value
  if (typeof matcher === 'string') {
    return options.exact === false
      ? normalized.toLowerCase().includes(matcher.toLowerCase())
      : normalized === matcher
  }
  matcher.lastIndex = 0
  return matcher.test(normalized)
}

/** 可通过 `label[for]` 或嵌套 `<label>` 关联的控件；`input[type=hidden]` 与 HTML 一致不可标注。 */
const LABELABLE_TAGS = new Set(['button', 'checkbox', 'input', 'picker', 'radio', 'slider', 'switch', 'textarea'])

export function isLabelable(node: HeadlessTestingLogicalNode) {
  return node.tag != null && LABELABLE_TAGS.has(node.tag) && node.attrs.type !== 'hidden'
}

export function implicitRole(node: HeadlessTestingLogicalNode) {
  const explicit = node.attrs.role ?? node.attrs['aria-role']
  if (explicit) {
    return explicit
  }
  if (node.tag === 'button') {
    return 'button'
  }
  if (node.tag === 'textarea') {
    return 'textbox'
  }
  if (node.tag === 'input') {
    const type = node.attrs.type ?? 'text'
    if (type === 'checkbox') {
      return 'checkbox'
    }
    if (type === 'radio') {
      return 'radio'
    }
    return 'textbox'
  }
  if (node.tag === 'image') {
    return 'img'
  }
  return undefined
}

export function collectElements(root: HeadlessTestingLogicalNode, result: HeadlessTestingLogicalNode[] = []) {
  if (root.type === 'element') {
    result.push(root)
  }
  root.children.forEach(child => collectElements(child, result))
  return result
}

export function findNodeById(root: HeadlessTestingLogicalNode, nodeId: string): HeadlessTestingLogicalNode | undefined {
  if (root.nodeId === nodeId) {
    return root
  }
  for (const child of root.children) {
    const match = findNodeById(child, nodeId)
    if (match) {
      return match
    }
  }
  return undefined
}

function readBooleanAttribute(node: HeadlessTestingLogicalNode, names: string[]) {
  return names.some((name) => {
    const value = node.attrs[name]
    if (value == null) {
      return false
    }
    return !['false', '0', 'off', 'no'].includes(value.toLowerCase())
  })
}

function isExplicitlyHidden(node: HeadlessTestingLogicalNode) {
  return readBooleanAttribute(node, ['aria-hidden', 'hidden'])
}

function buildLabelLookup(root: HeadlessTestingLogicalNode): LabelLookup {
  const elements = collectElements(root)
  const nodesById = new Map<string, HeadlessTestingLogicalNode[]>()
  const parents = new Map<HeadlessTestingLogicalNode, HeadlessTestingLogicalNode>()
  const labelsByFor = new Map<string, HeadlessTestingLogicalNode[]>()

  for (const node of elements) {
    if (node.attrs.id) {
      const nodes = nodesById.get(node.attrs.id)
      if (nodes) {
        nodes.push(node)
      }
      else {
        nodesById.set(node.attrs.id, [node])
      }
    }
    for (const child of node.children) {
      if (child.type === 'element') {
        parents.set(child, node)
      }
    }
    if (node.tag === 'label' && node.attrs.for) {
      const labels = labelsByFor.get(node.attrs.for)
      if (labels) {
        labels.push(node)
      }
      else {
        labelsByFor.set(node.attrs.for, [node])
      }
    }
  }

  // HTML/Testing Library 语义：无 for 的 label 只关联第一个可标注后代，其余后代不被隐式标注。
  const nestedLabelTargets = new Map<HeadlessTestingLogicalNode, HeadlessTestingLogicalNode>()
  function firstLabelableDescendant(node: HeadlessTestingLogicalNode): HeadlessTestingLogicalNode | undefined {
    for (const child of node.children) {
      if (child.type !== 'element') {
        continue
      }
      if (isLabelable(child)) {
        return child
      }
      const nested = firstLabelableDescendant(child)
      if (nested) {
        return nested
      }
    }
    return undefined
  }
  for (const node of elements) {
    if (node.tag !== 'label' || node.attrs.for) {
      continue
    }
    const first = firstLabelableDescendant(node)
    if (first) {
      nestedLabelTargets.set(node, first)
    }
  }

  function commonAncestorDepth(node: HeadlessTestingLogicalNode, candidate: HeadlessTestingLogicalNode) {
    const ancestors = new Map<HeadlessTestingLogicalNode, number>()
    let current: HeadlessTestingLogicalNode | undefined = node
    let depth = 0
    while (current) {
      ancestors.set(current, depth++)
      current = parents.get(current)
    }
    let walker: HeadlessTestingLogicalNode | undefined = candidate
    while (walker) {
      const sharedDepth = ancestors.get(walker)
      if (sharedDepth !== undefined) {
        return sharedDepth
      }
      walker = parents.get(walker)
    }
    return -1
  }

  /** 重复 id 在小程序组件内合法；若同名节点相互隔离，选与目标共享最近祖先的候选。 */
  function nearest(node: HeadlessTestingLogicalNode, candidates: HeadlessTestingLogicalNode[]) {
    let best: HeadlessTestingLogicalNode | undefined
    let bestDepth = Number.POSITIVE_INFINITY
    for (const candidate of candidates) {
      const depth = commonAncestorDepth(node, candidate)
      if (depth <= bestDepth) {
        best = candidate
        bestDepth = depth
      }
    }
    return best
  }

  function labelAssociationTexts(node: HeadlessTestingLogicalNode) {
    const texts: string[] = []
    const add = (value: string) => {
      const text = value.trim()
      if (text && !texts.includes(text)) {
        texts.push(text)
      }
    }
    const id = node.attrs.id
    const labels = id ? labelsByFor.get(id) : undefined
    const explicitLabel = labels ? nearest(node, labels) : undefined
    if (explicitLabel) {
      add(explicitLabel.text)
    }
    // 嵌套 label 只关联其第一个可标注后代；带 for 的 label 只关联 for 指向的控件，不隐式标注嵌套控件。
    let parent = parents.get(node)
    while (parent) {
      if (parent.tag === 'label') {
        if (parent.attrs.for) {
          if (parent.attrs.for === id) {
            add(parent.text)
          }
        }
        else if (nestedLabelTargets.get(parent) === node) {
          add(parent.text)
        }
      }
      parent = parents.get(parent)
    }
    return texts
  }

  function ariaLabelText(node: HeadlessTestingLogicalNode) {
    const labelledBy = node.attrs['aria-labelledby']
    if (labelledBy) {
      const text = labelledBy
        .split(/\s+/u)
        .map((id) => {
          const candidates = nodesById.get(id)
          return candidates ? nearest(node, candidates)?.text.trim() : undefined
        })
        .filter(Boolean)
        .join(' ')
      if (text) {
        return text
      }
    }
    if (node.attrs['aria-label']) {
      return node.attrs['aria-label']
    }
    return undefined
  }

  // HTML 与 Testing Library 的可访问名称只对可标注控件应用 label 关联。
  function labelAssociationText(node: HeadlessTestingLogicalNode) {
    return isLabelable(node) ? labelAssociationTexts(node)[0] : undefined
  }

  return {
    ariaLabelText,
    labelAssociationTexts,
    labelAssociationText,
    labelText(node) {
      return ariaLabelText(node) ?? labelAssociationText(node)
    },
    isHidden(node) {
      let current: HeadlessTestingLogicalNode | undefined = node
      while (current) {
        if (isExplicitlyHidden(current)) {
          return true
        }
        current = parents.get(current)
      }
      return false
    },
  }
}

/**
 * 快照树不可变：每次刷新都生成新的 root 对象，因此可以按对象身份缓存 label 映射；
 * 若将来改为原地更新快照，必须同步失效该缓存。
 */
const labelLookupCache = new WeakMap<HeadlessTestingLogicalNode, LabelLookup>()

export function createLabelLookup(root: HeadlessTestingLogicalNode): LabelLookup {
  const cached = labelLookupCache.get(root)
  if (cached) {
    return cached
  }
  const lookup = buildLabelLookup(root)
  labelLookupCache.set(root, lookup)
  return lookup
}

export function accessibleName(node: HeadlessTestingLogicalNode, lookup?: LabelLookup) {
  return lookup?.labelText(node)
    ?? node.attrs['aria-label']
    ?? node.attrs.placeholder
    ?? node.attrs.alt
    ?? node.text.trim()
}

function readLevel(node: HeadlessTestingLogicalNode) {
  const explicit = node.attrs['aria-level'] ?? node.attrs.level
  if (explicit) {
    const level = Number(explicit)
    if (Number.isFinite(level)) {
      return level
    }
  }
  const heading = /^h([1-6])$/u.exec(node.tag ?? '')
  return heading ? Number(heading[1]) : undefined
}

export function matchesRoleOptions(
  node: HeadlessTestingLogicalNode,
  options: RoleQueryOptions,
  lookup?: LabelLookup,
  resolveLabelName = false,
) {
  const name = resolveLabelName ? accessibleName(node, lookup) : accessibleName(node)
  if (options.name != null && !matchesText(name, options.name, options)) {
    return false
  }
  if (options.checked !== undefined && readBooleanAttribute(node, ['aria-checked', 'checked']) !== options.checked) {
    return false
  }
  if (options.selected !== undefined && readBooleanAttribute(node, ['aria-selected', 'selected']) !== options.selected) {
    return false
  }
  if (options.disabled !== undefined && readBooleanAttribute(node, ['aria-disabled', 'disabled']) !== options.disabled) {
    return false
  }
  if (options.expanded !== undefined && readBooleanAttribute(node, ['aria-expanded', 'expanded']) !== options.expanded) {
    return false
  }
  if (options.pressed !== undefined && readBooleanAttribute(node, ['aria-pressed', 'pressed']) !== options.pressed) {
    return false
  }
  if (options.level !== undefined && readLevel(node) !== options.level) {
    return false
  }
  const hidden = isExplicitlyHidden(node)
  const includeHidden = options.includeHidden ?? options.hidden
  if (includeHidden === false && (lookup?.isHidden?.(node) ?? hidden)) {
    return false
  }
  return true
}
