import type {
  HeadlessTestingLogicalNode,
  HeadlessTestingPageHandle,
  HeadlessTestingPageSnapshot,
} from '@mpcore/simulator'
import type { RoleQueryOptions, TextMatcher, TextMatchOptions } from './helpers'
import { createMiniProgramTreeSnapshot } from '../snapshot/tree'
import {
  collectElements,
  createLabelLookup,
  findNodeById,
  implicitRole,
  isLabelable,
  matchesRoleOptions,
  matchesText,
} from './helpers'
import { MiniProgramNode } from './node'

export type { RoleQueryOptions, TextMatcher, TextMatchOptions } from './helpers'
export { defaultNormalizeText } from './helpers'

export interface FindByWaitOptions {
  timeout?: number
}

function resolveWaitTimeout(timeout?: number | FindByWaitOptions) {
  return typeof timeout === 'number' ? timeout : timeout?.timeout
}

function resolveFindArgs(optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
  return typeof optionsOrTimeout === 'number'
    ? { options: {}, timeout: optionsOrTimeout }
    : { options: optionsOrTimeout ?? {}, timeout: resolveWaitTimeout(timeout) }
}
export { MiniProgramNode } from './node'

export class MiniProgramScreen {
  private snapshotStore: { current: HeadlessTestingPageSnapshot }
  private readonly rootNodeId?: string

  constructor(
    private readonly page: HeadlessTestingPageHandle,
    snapshot: HeadlessTestingPageSnapshot,
    rootNodeId?: string,
  ) {
    this.snapshotStore = { current: snapshot }
    this.rootNodeId = rootNodeId
  }

  private get currentSnapshot() {
    return this.snapshotStore.current
  }

  private get root() {
    this.page.assertActive()
    if (!this.rootNodeId) {
      return this.currentSnapshot.root
    }
    const root = findNodeById(this.currentSnapshot.root, this.rootNodeId)
    if (!root) {
      throw new Error('The within() root is no longer present in the mini-program tree.')
    }
    return root
  }

  private allElements() {
    return collectElements(this.root)
      .filter(node => Boolean(node.nodeId))
  }

  private wrap(nodes: HeadlessTestingLogicalNode[]) {
    return nodes.map(node => new MiniProgramNode(this, node.nodeId!))
  }

  private requireOne(nodes: MiniProgramNode[], label: string) {
    if (nodes.length === 0) {
      throw new Error(`Unable to find ${label} in the mini-program tree.\n\n${this.currentSnapshot.wxml}`)
    }
    if (nodes.length > 1) {
      throw new Error(`Found multiple ${label} nodes in the mini-program tree.`)
    }
    return nodes[0]!
  }

  private queryAllByTextAttribute(name: string, matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.wrap(this.allElements().filter((node) => {
      const value = node.attrs[name]
      return value != null && matchesText(value, matcher, options)
    }))
  }

  private queryAllByLabelTextNodes(matcher: TextMatcher, options: TextMatchOptions = {}) {
    // label 关联与隐藏祖先按完整快照解析，候选节点仍限制在当前作用域内。
    // aria 名称对任意节点生效；label[for] 与嵌套 label 只关联可标注控件（与 Testing Library 一致）。
    const lookup = createLabelLookup(this.currentSnapshot.root)
    return this.wrap(this.allElements().filter((node) => {
      // aria 名称对任意节点生效（含 label 自身）；label[for] 与嵌套 label 只关联可标注控件。
      const aria = lookup.ariaLabelText(node)
      if (aria != null && matchesText(aria, matcher, options)) {
        return true
      }
      if (!isLabelable(node)) {
        return false
      }
      // label[for] 与嵌套 label 可同时关联同一控件；查询对任一关联文本匹配，与 Testing Library 一致。
      return lookup.labelAssociationTexts(node).some(text => matchesText(text, matcher, options))
    }))
  }

  private queryAllByDisplayValueNodes(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.wrap(this.allElements().filter((node) => {
      const value = node.attrs.value ?? (node.tag === 'textarea' ? node.text.trim() : undefined)
      return value != null && matchesText(value, matcher, options)
    }))
  }

  private queryAllByRoleNodes(role: string, options: RoleQueryOptions, resolveLabelName: boolean) {
    const lookup = createLabelLookup(this.currentSnapshot.root)
    return this.wrap(this.allElements().filter((node) => {
      return implicitRole(node) === role && matchesRoleOptions(node, options, lookup, resolveLabelName)
    }))
  }

  private singleAttributeQuery(nodes: MiniProgramNode[], label: string) {
    if (nodes.length > 1) {
      throw new Error(`Found multiple ${label} nodes in the mini-program tree.`)
    }
    return nodes[0] ?? null
  }

  private requireAll(nodes: MiniProgramNode[], label: string) {
    if (nodes.length === 0) {
      throw new Error(`Unable to find ${label} in the mini-program tree.`)
    }
    return nodes
  }

  private async findOne(query: () => MiniProgramNode | null, label: string, timeout = 1_000) {
    const deadline = Date.now() + timeout
    while (true) {
      const node = query()
      if (node) {
        return node
      }
      if (Date.now() >= deadline) {
        throw new Error(`Timed out waiting for ${label} in the mini-program tree.`)
      }
      await new Promise(resolve => setTimeout(resolve, 10))
      await this.refresh()
    }
  }

  private async findAll(query: () => MiniProgramNode[], label: string, timeout = 1_000) {
    const deadline = Date.now() + timeout
    while (true) {
      const nodes = query()
      if (nodes.length > 0) {
        return nodes
      }
      if (Date.now() >= deadline) {
        throw new Error(`Timed out waiting for ${label} in the mini-program tree.`)
      }
      await new Promise(resolve => setTimeout(resolve, 10))
      await this.refresh()
    }
  }

  hasNode(nodeId: string) {
    this.page.assertActive()
    return Boolean(findNodeById(this.currentSnapshot.root, nodeId))
  }

  resolveNode(nodeId: string) {
    this.page.assertActive()
    const node = findNodeById(this.currentSnapshot.root, nodeId)
    if (!node) {
      throw new Error('The mini-program node is no longer present in the rendered tree.')
    }
    return node
  }

  /**
   * 本包交互解析专用入口：返回目标节点在完整逻辑树中的祖先（不含自身），
   * 供冒泡事件判断祖先绑定；`within()` 作用域不裁剪祖先。
   * @internal
   */
  ancestorElements(nodeId: string): HeadlessTestingLogicalNode[] {
    this.page.assertActive()
    const ancestors: HeadlessTestingLogicalNode[] = []
    const visit = (node: HeadlessTestingLogicalNode): boolean => {
      if (node.nodeId === nodeId) {
        return true
      }
      for (const child of node.children) {
        if (visit(child)) {
          if (child.type === 'element' && child.nodeId !== nodeId) {
            ancestors.unshift(child)
          }
          return true
        }
      }
      return false
    }
    visit(this.currentSnapshot.root)
    return ancestors
  }

  async refresh() {
    this.snapshotStore.current = await this.page.snapshot()
  }

  within(node: MiniProgramNode) {
    this.resolveNode(node.nodeId)
    const screen = new MiniProgramScreen(this.page, this.currentSnapshot, node.nodeId)
    screen.snapshotStore = this.snapshotStore
    return screen
  }

  /** 返回用于断言的稳定语义树，不包含页面数据与内部节点身份。 */
  snapshot() {
    return createMiniProgramTreeSnapshot(this.root)
  }

  queryAllByText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    const matches = this.allElements().filter((node) => {
      if (!matchesText(node.text.trim(), matcher, options)) {
        return false
      }
      return !node.children.some(child => child.type === 'element' && matchesText(child.text.trim(), matcher, options))
    })
    return this.wrap(matches)
  }

  queryByText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    const matches = this.queryAllByText(matcher, options)
    if (matches.length > 1) {
      throw new Error(`Found multiple text ${String(matcher)} nodes in the mini-program tree.`)
    }
    return matches[0] ?? null
  }

  getAllByText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    const matches = this.queryAllByText(matcher, options)
    if (matches.length === 0) {
      throw new Error(`Unable to find text ${String(matcher)} in the mini-program tree.`)
    }
    return matches
  }

  getByText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.requireOne(this.queryAllByText(matcher, options), `text ${String(matcher)}`)
  }

  findByText(matcher: TextMatcher, optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
    const args = resolveFindArgs(optionsOrTimeout, timeout)
    return this.findOne(() => this.queryByText(matcher, args.options), `text ${String(matcher)}`, args.timeout)
  }

  findAllByText(matcher: TextMatcher, optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
    const args = resolveFindArgs(optionsOrTimeout, timeout)
    return this.findAll(() => this.queryAllByText(matcher, args.options), `text ${String(matcher)}`, args.timeout)
  }

  queryAllByLabelText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.queryAllByLabelTextNodes(matcher, options)
  }

  queryByLabelText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    const matches = this.queryAllByLabelTextNodes(matcher, options)
    if (matches.length > 1) {
      throw new Error(`Found multiple label text ${String(matcher)} nodes in the mini-program tree.`)
    }
    return matches[0] ?? null
  }

  getAllByLabelText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    const matches = this.queryAllByLabelTextNodes(matcher, options)
    if (matches.length === 0) {
      throw new Error(`Unable to find label text ${String(matcher)} in the mini-program tree.`)
    }
    return matches
  }

  getByLabelText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.requireOne(this.queryAllByLabelTextNodes(matcher, options), `label text ${String(matcher)}`)
  }

  findByLabelText(matcher: TextMatcher, optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
    const args = resolveFindArgs(optionsOrTimeout, timeout)
    return this.findOne(() => this.queryByLabelText(matcher, args.options), `label text ${String(matcher)}`, args.timeout)
  }

  findAllByLabelText(matcher: TextMatcher, optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
    const args = resolveFindArgs(optionsOrTimeout, timeout)
    return this.findAll(() => this.queryAllByLabelTextNodes(matcher, args.options), `label text ${String(matcher)}`, args.timeout)
  }

  queryAllByPlaceholderText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.queryAllByTextAttribute('placeholder', matcher, options)
  }

  queryByPlaceholderText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.singleAttributeQuery(this.queryAllByTextAttribute('placeholder', matcher, options), `placeholder text ${String(matcher)}`)
  }

  getAllByPlaceholderText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.requireAll(this.queryAllByTextAttribute('placeholder', matcher, options), `placeholder text ${String(matcher)}`)
  }

  getByPlaceholderText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.requireOne(this.queryAllByTextAttribute('placeholder', matcher, options), `placeholder text ${String(matcher)}`)
  }

  findByPlaceholderText(matcher: TextMatcher, optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
    const args = resolveFindArgs(optionsOrTimeout, timeout)
    return this.findOne(() => this.queryByPlaceholderText(matcher, args.options), `placeholder text ${String(matcher)}`, args.timeout)
  }

  findAllByPlaceholderText(matcher: TextMatcher, optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
    const args = resolveFindArgs(optionsOrTimeout, timeout)
    return this.findAll(() => this.queryAllByPlaceholderText(matcher, args.options), `placeholder text ${String(matcher)}`, args.timeout)
  }

  queryAllByAltText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.queryAllByTextAttribute('alt', matcher, options)
  }

  queryByAltText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.singleAttributeQuery(this.queryAllByTextAttribute('alt', matcher, options), `alt text ${String(matcher)}`)
  }

  getAllByAltText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.requireAll(this.queryAllByTextAttribute('alt', matcher, options), `alt text ${String(matcher)}`)
  }

  getByAltText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.requireOne(this.queryAllByTextAttribute('alt', matcher, options), `alt text ${String(matcher)}`)
  }

  findByAltText(matcher: TextMatcher, optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
    const args = resolveFindArgs(optionsOrTimeout, timeout)
    return this.findOne(() => this.queryByAltText(matcher, args.options), `alt text ${String(matcher)}`, args.timeout)
  }

  findAllByAltText(matcher: TextMatcher, optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
    const args = resolveFindArgs(optionsOrTimeout, timeout)
    return this.findAll(() => this.queryAllByAltText(matcher, args.options), `alt text ${String(matcher)}`, args.timeout)
  }

  queryAllByTitle(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.queryAllByTextAttribute('title', matcher, options)
  }

  queryByTitle(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.singleAttributeQuery(this.queryAllByTextAttribute('title', matcher, options), `title ${String(matcher)}`)
  }

  getAllByTitle(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.requireAll(this.queryAllByTextAttribute('title', matcher, options), `title ${String(matcher)}`)
  }

  getByTitle(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.requireOne(this.queryAllByTextAttribute('title', matcher, options), `title ${String(matcher)}`)
  }

  findByTitle(matcher: TextMatcher, optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
    const args = resolveFindArgs(optionsOrTimeout, timeout)
    return this.findOne(() => this.queryByTitle(matcher, args.options), `title ${String(matcher)}`, args.timeout)
  }

  findAllByTitle(matcher: TextMatcher, optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
    const args = resolveFindArgs(optionsOrTimeout, timeout)
    return this.findAll(() => this.queryAllByTitle(matcher, args.options), `title ${String(matcher)}`, args.timeout)
  }

  queryAllByDisplayValue(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.queryAllByDisplayValueNodes(matcher, options)
  }

  queryByDisplayValue(matcher: TextMatcher, options: TextMatchOptions = {}) {
    const matches = this.queryAllByDisplayValueNodes(matcher, options)
    if (matches.length > 1) {
      throw new Error(`Found multiple display value ${String(matcher)} nodes in the mini-program tree.`)
    }
    return matches[0] ?? null
  }

  getAllByDisplayValue(matcher: TextMatcher, options: TextMatchOptions = {}) {
    const matches = this.queryAllByDisplayValueNodes(matcher, options)
    if (matches.length === 0) {
      throw new Error(`Unable to find display value ${String(matcher)} in the mini-program tree.`)
    }
    return matches
  }

  getByDisplayValue(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.requireOne(this.queryAllByDisplayValueNodes(matcher, options), `display value ${String(matcher)}`)
  }

  findByDisplayValue(matcher: TextMatcher, optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
    const args = resolveFindArgs(optionsOrTimeout, timeout)
    return this.findOne(() => this.queryByDisplayValue(matcher, args.options), `display value ${String(matcher)}`, args.timeout)
  }

  findAllByDisplayValue(matcher: TextMatcher, optionsOrTimeout?: TextMatchOptions | number, timeout?: number | FindByWaitOptions) {
    const args = resolveFindArgs(optionsOrTimeout, timeout)
    return this.findAll(() => this.queryAllByDisplayValueNodes(matcher, args.options), `display value ${String(matcher)}`, args.timeout)
  }

  queryAllByRole(role: string, options: RoleQueryOptions = {}) {
    return this.queryAllByRoleNodes(role, options, false)
  }

  /**
   * 本包 locator 专用入口：role 的 name 按完整 accessible name（含 label 关联与 `aria-labelledby`）解析。
   * @internal
   */
  queryAllByRoleWithAccessibleName(role: string, options: RoleQueryOptions = {}) {
    return this.queryAllByRoleNodes(role, options, true)
  }

  queryByRole(role: string, options: RoleQueryOptions = {}) {
    const matches = this.queryAllByRole(role, options)
    if (matches.length > 1) {
      throw new Error(`Found multiple role ${role} nodes in the mini-program tree.`)
    }
    return matches[0] ?? null
  }

  getAllByRole(role: string, options: RoleQueryOptions = {}) {
    const matches = this.queryAllByRole(role, options)
    if (matches.length === 0) {
      throw new Error(`Unable to find role ${role} in the mini-program tree.`)
    }
    return matches
  }

  getByRole(role: string, options: RoleQueryOptions = {}) {
    return this.requireOne(this.queryAllByRole(role, options), `role ${role}`)
  }

  findByRole(role: string, options: RoleQueryOptions = {}, timeout?: number | FindByWaitOptions) {
    return this.findOne(() => this.queryByRole(role, options), `role ${role}`, resolveWaitTimeout(timeout))
  }

  findAllByRole(role: string, options: RoleQueryOptions = {}, timeout?: number | FindByWaitOptions) {
    return this.findAll(() => this.queryAllByRole(role, options), `role ${role}`, resolveWaitTimeout(timeout))
  }

  queryAllByTestId(testId: TextMatcher) {
    return this.queryAllByAttribute('data-testid', testId)
  }

  queryByTestId(testId: TextMatcher) {
    return this.queryByAttribute('data-testid', testId)
  }

  getAllByTestId(testId: TextMatcher) {
    return this.getAllByAttribute('data-testid', testId)
  }

  getByTestId(testId: TextMatcher) {
    return this.getByAttribute('data-testid', testId)
  }

  findByTestId(testId: TextMatcher, timeout?: number | FindByWaitOptions) {
    return this.findOne(() => this.queryByTestId(testId), `test id ${testId}`, resolveWaitTimeout(timeout))
  }

  findAllByTestId(testId: TextMatcher, timeout?: number | FindByWaitOptions) {
    return this.findAll(() => this.queryAllByTestId(testId), `test id ${testId}`, resolveWaitTimeout(timeout))
  }

  queryAllByAttribute(name: string, value?: TextMatcher) {
    return this.wrap(this.allElements().filter((node) => {
      const attribute = node.attrs[name]
      return attribute != null && (value == null || matchesText(attribute, value))
    }))
  }

  queryByAttribute(name: string, value?: TextMatcher) {
    const matches = this.queryAllByAttribute(name, value)
    if (matches.length > 1) {
      throw new Error(`Found multiple attribute ${name} nodes in the mini-program tree.`)
    }
    return matches[0] ?? null
  }

  getAllByAttribute(name: string, value?: TextMatcher) {
    const matches = this.queryAllByAttribute(name, value)
    if (matches.length === 0) {
      throw new Error(`Unable to find attribute ${name} in the mini-program tree.`)
    }
    return matches
  }

  getByAttribute(name: string, value?: TextMatcher) {
    return this.requireOne(this.queryAllByAttribute(name, value), `attribute ${name}`)
  }

  findByAttribute(name: string, value?: TextMatcher, timeout?: number | FindByWaitOptions) {
    return this.findOne(() => this.queryByAttribute(name, value), `attribute ${name}`, resolveWaitTimeout(timeout))
  }

  findAllByAttribute(name: string, value?: TextMatcher, timeout?: number | FindByWaitOptions) {
    return this.findAll(() => this.queryAllByAttribute(name, value), `attribute ${name}`, resolveWaitTimeout(timeout))
  }

  async $(selector: string) {
    return await this.page.$(selector)
  }

  async $$(selector: string) {
    return await this.page.$$(selector)
  }
}
