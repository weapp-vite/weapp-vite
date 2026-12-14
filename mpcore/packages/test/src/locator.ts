import type { HeadlessTestingNodeHandle, HeadlessTestingPageHandle } from '@mpcore/simulator'
import type { MiniProgramScreen, RoleQueryOptions, TextMatcher, TextMatchOptions } from './screen'
import { findMiniProgramNodeHandle, resolveMiniProgramInteractionTarget } from './interactions'
import { MiniProgramNode } from './screen'
import { defaultNormalizeText } from './screen/helpers'

export type MiniProgramLocatorWaitState = 'attached' | 'detached'

export interface MiniProgramLocatorWaitForOptions {
  state?: MiniProgramLocatorWaitState
  timeout?: number
}

export interface MiniProgramLocatorFindOptions {
  timeout?: number
  /** 多重命中时是否报错，默认 `true`；传 `false` 时返回第一个命中，与 Vitest browser 的 `findElement` 一致。 */
  strict?: boolean
}

export interface MiniProgramLocatorQueries {
  getByAltText: (matcher: TextMatcher, options?: TextMatchOptions) => MiniProgramLocator
  getByAttribute: (name: string, value?: TextMatcher) => MiniProgramLocator
  getByDisplayValue: (matcher: TextMatcher, options?: TextMatchOptions) => MiniProgramLocator
  /** Playwright 风格别名：与 `getByLabelText` 同参同行为，错误信息按别名名报告。 */
  getByLabel: (matcher: TextMatcher, options?: TextMatchOptions) => MiniProgramLocator
  getByLabelText: (matcher: TextMatcher, options?: TextMatchOptions) => MiniProgramLocator
  /** Playwright / Vitest browser 风格别名：与 `getByPlaceholderText` 同参同行为，错误信息按别名名报告。 */
  getByPlaceholder: (matcher: TextMatcher, options?: TextMatchOptions) => MiniProgramLocator
  getByPlaceholderText: (matcher: TextMatcher, options?: TextMatchOptions) => MiniProgramLocator
  getByRole: (role: string, options?: RoleQueryOptions) => MiniProgramLocator
  getBySelector: (selector: string) => MiniProgramLocator
  getByTestId: (testId: TextMatcher) => MiniProgramLocator
  getByText: (matcher: TextMatcher, options?: TextMatchOptions) => MiniProgramLocator
  getByTitle: (matcher: TextMatcher, options?: TextMatchOptions) => MiniProgramLocator
}

export interface MiniProgramLocatorContext {
  page: HeadlessTestingPageHandle
  screen: MiniProgramScreen
  settle: () => Promise<void>
}

type MiniProgramLocatorSpec
  = | { kind: 'altText', matcher: TextMatcher, options: TextMatchOptions }
    | { kind: 'attribute', name: string, value?: TextMatcher }
    | { kind: 'displayValue', matcher: TextMatcher, options: TextMatchOptions }
    | { kind: 'labelText', matcher: TextMatcher, options: TextMatchOptions, alias?: 'getByLabel' }
    | { kind: 'placeholderText', matcher: TextMatcher, options: TextMatchOptions, alias?: 'getByPlaceholder' }
    | { kind: 'role', options: RoleQueryOptions, role: string }
    | { kind: 'selector', selector: string }
    | { kind: 'testId', testId: TextMatcher }
    | { kind: 'text', matcher: TextMatcher, options: TextMatchOptions }
    | { kind: 'title', matcher: TextMatcher, options: TextMatchOptions }

type MiniProgramLocatorPosition = number | 'first' | 'last'

const DEFAULT_LOCATOR_TIMEOUT = 5_000
const LOCATOR_POLL_INTERVAL = 10
const CANDIDATE_LIMIT = 5
const TEXT_LIMIT = 60

function wait(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}

function withTextDefaults(options: TextMatchOptions = {}): TextMatchOptions {
  return options.normalizer ? options : { ...options, normalizer: defaultNormalizeText }
}

function withRoleDefaults(options: RoleQueryOptions = {}): RoleQueryOptions {
  const roleOptions: RoleQueryOptions = {
    ...options,
    includeHidden: options.includeHidden ?? options.hidden ?? false,
  }
  return withTextDefaults(roleOptions)
}

function formatMatcher(matcher: TextMatcher) {
  return typeof matcher === 'string' ? JSON.stringify(matcher) : String(matcher)
}

function formatQueryOptions(options: object) {
  const entries = Object.entries(options).filter(([, value]) => value !== undefined)
  if (entries.length === 0) {
    return ''
  }
  const body = entries.map(([name, value]) => {
    const rendered = typeof value === 'function'
      ? '[function]'
      : typeof value === 'string' ? JSON.stringify(value) : String(value)
    return `${name}: ${rendered}`
  }).join(', ')
  return `, { ${body} }`
}

function isClosedError(error: unknown) {
  return error instanceof Error && /closed|inactive/iu.test(error.message)
}

function formatCandidate(node: MiniProgramNode, index: number) {
  const attributes = Object.entries(node.attributes)
    .slice(0, 6)
    .map(([name, value]) => ` ${name}="${value}"`)
    .join('')
  const text = node.text().trim().replace(/\s+/gu, ' ')
  const excerpt = text.length > TEXT_LIMIT ? `${text.slice(0, TEXT_LIMIT)}…` : text
  return `${index + 1}. <${node.tagName}${attributes}>${excerpt ? ` ${JSON.stringify(excerpt)}` : ''}`
}

function formatCandidates(nodes: MiniProgramNode[]) {
  if (nodes.length === 0) {
    return ''
  }
  const lines = nodes.slice(0, CANDIDATE_LIMIT).map(formatCandidate)
  if (nodes.length > CANDIDATE_LIMIT) {
    lines.push(`... ${nodes.length - CANDIDATE_LIMIT} more`)
  }
  return `\nCandidates:\n${lines.join('\n')}`
}

function narrowByPosition(matches: MiniProgramNode[], position?: MiniProgramLocatorPosition) {
  if (position === undefined) {
    return matches
  }
  if (position === 'first') {
    return matches.slice(0, 1)
  }
  if (position === 'last') {
    return matches.slice(-1)
  }
  const index = position < 0 ? matches.length + position : position
  return index >= 0 && index < matches.length ? [matches[index]!] : []
}

function findDescendant(node: ReturnType<MiniProgramScreen['resolveNode']>, nodeId: string): boolean {
  return node.children.some(child => child.nodeId === nodeId || findDescendant(child, nodeId))
}

function isDescendant(screen: MiniProgramScreen, parent: MiniProgramNode, node: MiniProgramNode) {
  try {
    const root = screen.resolveNode(parent.nodeId)
    return Boolean(findDescendant(root, node.nodeId))
  }
  catch {
    return false
  }
}

export class MiniProgramLocator implements MiniProgramLocatorQueries {
  constructor(
    private readonly context: MiniProgramLocatorContext,
    private readonly spec: MiniProgramLocatorSpec,
    private readonly parent?: MiniProgramLocator,
    private readonly position?: MiniProgramLocatorPosition,
  ) {}

  getByAltText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.child({ kind: 'altText', matcher, options })
  }

  getByAttribute(name: string, value?: TextMatcher) {
    return this.child({ kind: 'attribute', name, value })
  }

  getByDisplayValue(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.child({ kind: 'displayValue', matcher, options })
  }

  /** Playwright 风格别名：与 `getByLabelText` 同参同行为，错误信息按别名名报告。 */
  getByLabel(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.child({ kind: 'labelText', matcher, options, alias: 'getByLabel' })
  }

  getByLabelText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.child({ kind: 'labelText', matcher, options })
  }

  /** Playwright / Vitest browser 风格别名：与 `getByPlaceholderText` 同参同行为，错误信息按别名名报告。 */
  getByPlaceholder(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.child({ kind: 'placeholderText', matcher, options, alias: 'getByPlaceholder' })
  }

  getByPlaceholderText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.child({ kind: 'placeholderText', matcher, options })
  }

  getByRole(role: string, options: RoleQueryOptions = {}) {
    return this.child({ kind: 'role', options, role })
  }

  getBySelector(selector: string) {
    return this.child({ kind: 'selector', selector })
  }

  getByTestId(testId: TextMatcher) {
    return this.child({ kind: 'testId', testId })
  }

  getByText(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.child({ kind: 'text', matcher, options })
  }

  getByTitle(matcher: TextMatcher, options: TextMatchOptions = {}) {
    return this.child({ kind: 'title', matcher, options })
  }

  nth(index: number) {
    if (!Number.isInteger(index)) {
      throw new TypeError('MiniProgramLocator.nth() expects an integer index.')
    }
    return new MiniProgramLocator(this.context, this.spec, this.parent, index)
  }

  first() {
    return new MiniProgramLocator(this.context, this.spec, this.parent, 'first')
  }

  last() {
    return new MiniProgramLocator(this.context, this.spec, this.parent, 'last')
  }

  async click() {
    await this.perform('tap', handle => handle.tap())
  }

  /** 小程序原生事件名，与 `click()` 完全一致。 */
  async tap() {
    await this.click()
  }

  async setValue(value: string) {
    await this.perform('input', handle => handle.input(value))
  }

  /** 小程序原生事件名，与 `setValue(value)` 完全一致。 */
  async input(value: string) {
    await this.setValue(value)
  }

  /** Vitest browser / Playwright 风格输入名，与 `setValue(value)` 完全一致。 */
  async fill(value: string) {
    await this.setValue(value)
  }

  async change(value: string) {
    await this.perform('change', handle => handle.change(value))
  }

  async blur(value?: string) {
    await this.perform('blur', handle => handle.blur(value))
  }

  async trigger(name: string, detail?: unknown) {
    // trigger() 是原始派发入口：只在匹配节点本身派发，不像 click()/tap() 那样解析宿主锚点后代绑定。
    await this.performDirect(handle => handle.trigger(name, detail === undefined ? {} : { detail }))
  }

  async waitFor(options: MiniProgramLocatorWaitForOptions = {}) {
    const state = options.state ?? 'attached'
    if (state !== 'attached' && state !== 'detached') {
      throw new TypeError(`Unsupported locator wait state: ${String(state)}.`)
    }
    const timeout = options.timeout ?? DEFAULT_LOCATOR_TIMEOUT
    await this.poll(
      `wait for ${state}`,
      timeout,
      (matches) => {
        const narrowed = narrowByPosition(matches, this.position)
        const satisfied = state === 'attached' ? narrowed.length > 0 : narrowed.length === 0
        return satisfied ? true : null
      },
    )
  }

  /** 等待并返回唯一节点，与 Vitest browser 的 `findElement()` 同形。 */
  async findElement(options: MiniProgramLocatorFindOptions = {}) {
    return await this.resolveSingle(options.timeout ?? DEFAULT_LOCATOR_TIMEOUT, options.strict ?? true)
  }

  /** 读取当前快照的唯一命中节点，不等待；需要等待时使用 `findElement()`。 */
  async element() {
    return await this.readSingle()
  }

  /** 返回当前快照的全部命中节点；无命中时返回空数组，不等待。 */
  async elements() {
    await this.refresh()
    return narrowByPosition(await this.matches(), this.position)
  }

  async count() {
    return (await this.elements()).length
  }

  async text() {
    return (await this.resolveSingle()).text()
  }

  /** Playwright / DOM 风格读取名，与 `text()` 完全一致。 */
  async textContent() {
    return (await this.resolveSingle()).textContent
  }

  async attr(name: string) {
    return (await this.resolveSingle()).getAttribute(name)
  }

  /** Playwright / DOM 风格读取名，与 `attr(name)` 完全一致。 */
  async getAttribute(name: string) {
    return (await this.resolveSingle()).getAttribute(name)
  }

  private child(spec: MiniProgramLocatorSpec) {
    return new MiniProgramLocator(this.context, spec, this)
  }

  private describe(): string {
    const current = `${this.describeSpec()}${this.describePosition()}`
    return this.parent ? `${this.parent.describe()} -> ${current}` : current
  }

  private describeSpec() {
    switch (this.spec.kind) {
      case 'altText':
        return `getByAltText(${formatMatcher(this.spec.matcher)}${formatQueryOptions(this.spec.options)})`
      case 'attribute':
        return `getByAttribute(${JSON.stringify(this.spec.name)}${this.spec.value === undefined ? '' : `, ${formatMatcher(this.spec.value)}`})`
      case 'displayValue':
        return `getByDisplayValue(${formatMatcher(this.spec.matcher)}${formatQueryOptions(this.spec.options)})`
      case 'labelText':
        return `${this.spec.alias ?? 'getByLabelText'}(${formatMatcher(this.spec.matcher)}${formatQueryOptions(this.spec.options)})`
      case 'placeholderText':
        return `${this.spec.alias ?? 'getByPlaceholderText'}(${formatMatcher(this.spec.matcher)}${formatQueryOptions(this.spec.options)})`
      case 'role':
        return `getByRole(${JSON.stringify(this.spec.role)}${formatQueryOptions(this.spec.options)})`
      case 'selector':
        return `getBySelector(${JSON.stringify(this.spec.selector)})`
      case 'testId':
        return `getByTestId(${formatMatcher(this.spec.testId)})`
      case 'text':
        return `getByText(${formatMatcher(this.spec.matcher)}${formatQueryOptions(this.spec.options)})`
      case 'title':
        return `getByTitle(${formatMatcher(this.spec.matcher)}${formatQueryOptions(this.spec.options)})`
    }
  }

  private describePosition() {
    if (this.position === undefined) {
      return ''
    }
    return this.position === 'first' || this.position === 'last'
      ? `.${this.position}()`
      : `.nth(${this.position})`
  }

  private async refresh() {
    await this.context.screen.refresh()
  }

  private async queryScreen(screen: MiniProgramScreen): Promise<MiniProgramNode[]> {
    switch (this.spec.kind) {
      case 'altText':
        return screen.queryAllByAltText(this.spec.matcher, withTextDefaults(this.spec.options))
      case 'attribute':
        return screen.queryAllByAttribute(this.spec.name, this.spec.value)
      case 'displayValue':
        return screen.queryAllByDisplayValue(this.spec.matcher, withTextDefaults(this.spec.options))
      case 'labelText':
        return screen.queryAllByLabelText(this.spec.matcher, withTextDefaults(this.spec.options))
      case 'placeholderText':
        return screen.queryAllByPlaceholderText(this.spec.matcher, withTextDefaults(this.spec.options))
      case 'role':
        return screen.queryAllByRoleWithAccessibleName(this.spec.role, withRoleDefaults(this.spec.options))
      case 'testId':
        return screen.queryAllByTestId(this.spec.testId)
      case 'text':
        return screen.queryAllByText(this.spec.matcher, withTextDefaults(this.spec.options))
      case 'title':
        return screen.queryAllByTitle(this.spec.matcher, withTextDefaults(this.spec.options))
      case 'selector':
        return await this.querySelector(screen, this.spec.selector)
    }
  }

  private async querySelector(screen: MiniProgramScreen, selector: string) {
    const handles = await screen.$$(selector)
    const nodes: MiniProgramNode[] = []
    for (const handle of handles) {
      const nodeId = await handle.attr('data-sim-node')
      if (nodeId) {
        nodes.push(new MiniProgramNode(this.context.screen, nodeId))
      }
    }
    return nodes
  }

  /** 在任何 locator 查询中复用当前快照，链式查询不会在父级与子级之间重新渲染。 */
  private async matches(): Promise<MiniProgramNode[]> {
    if (!this.parent) {
      return await this.queryScreen(this.context.screen)
    }
    const parents = narrowByPosition(await this.parent.matches(), this.parent.position)
    if (this.spec.kind === 'selector') {
      const nodes = await this.querySelector(this.context.screen, this.spec.selector)
      return nodes.filter(node => parents.some(parent => isDescendant(this.context.screen, parent, node)))
    }
    const result: MiniProgramNode[] = []
    const seen = new Set<string>()
    for (const parent of parents) {
      let scoped: MiniProgramScreen
      try {
        scoped = this.context.screen.within(parent)
      }
      catch {
        continue
      }
      for (const node of await this.queryScreen(scoped)) {
        // 链式查询只匹配父级后代，作用域节点自身不算命中；嵌套的同名节点仍是后代。
        if (node.nodeId === parent.nodeId || seen.has(node.nodeId)) {
          continue
        }
        seen.add(node.nodeId)
        result.push(node)
      }
    }
    return result
  }

  private resolveSingleOrNull(matches: MiniProgramNode[], strict = true) {
    if (strict && this.position === undefined && matches.length > 1) {
      throw new Error(`Found ${matches.length} elements for ${this.describe()}; this operation requires a single target. Narrow it with nth(i), first() or last().${formatCandidates(matches)}`)
    }
    const narrowed = narrowByPosition(matches, this.position)
    return narrowed[0] ?? null
  }

  private async readSingle() {
    await this.refresh()
    const matches = await this.matches()
    const node = this.resolveSingleOrNull(matches)
    if (!node) {
      throw new Error(`Unable to find a single element for ${this.describe()} in the current mini-program tree.${formatCandidates(matches)}`)
    }
    return node
  }

  private async resolveSingle(timeout = DEFAULT_LOCATOR_TIMEOUT, strict = true) {
    return await this.poll('resolve a single element', timeout, matches => this.resolveSingleOrNull(matches, strict))
  }

  private async poll<T>(
    action: string,
    timeout: number,
    check: (matches: MiniProgramNode[]) => T | null,
  ): Promise<T> {
    const deadline = Date.now() + timeout
    let matches: MiniProgramNode[] = []
    let lastError: unknown
    while (true) {
      lastError = undefined
      try {
        await this.refresh()
        matches = await this.matches()
      }
      catch (error) {
        if (isClosedError(error)) {
          throw error
        }
        lastError = error
        matches = []
      }
      // A failed snapshot is unknown state, not an empty tree. In particular,
      // detached waits must not succeed while the runtime cannot be queried.
      if (lastError !== undefined) {
        if (Date.now() >= deadline) {
          const detail = lastError instanceof Error ? `\nLast logical-tree error: ${lastError.message}` : ''
          throw new Error(`Timed out after ${timeout}ms waiting for ${this.describe()} to ${action}. The mini-program tree could not be read.${detail}`)
        }
        await wait(LOCATOR_POLL_INTERVAL)
        continue
      }
      const result = check(matches)
      if (result !== null) {
        return result
      }
      if (Date.now() >= deadline) {
        throw new Error(`Timed out after ${timeout}ms waiting for ${this.describe()} to ${action}. Matched ${matches.length} element(s) in the current mini-program tree.${formatCandidates(matches)}`)
      }
      await wait(LOCATOR_POLL_INTERVAL)
    }
  }

  private async perform(eventName: string, invoke: (handle: HeadlessTestingNodeHandle) => Promise<unknown>) {
    const node = await this.resolveSingle()
    const target = await resolveMiniProgramInteractionTarget(this.context, node, eventName)
    await invoke(target.handle)
    await this.context.settle()
    await this.context.screen.refresh()
  }

  private async performDirect(invoke: (handle: HeadlessTestingNodeHandle) => Promise<unknown>) {
    const node = await this.resolveSingle()
    const handle = await findMiniProgramNodeHandle(this.context.page, node.nodeId)
    if (!handle) {
      throw new Error('The mini-program node is no longer available for interaction.')
    }
    await invoke(handle)
    await this.context.settle()
    await this.context.screen.refresh()
  }
}

export function createMiniProgramLocatorQueries(context: MiniProgramLocatorContext): MiniProgramLocatorQueries {
  return {
    getByAltText: (matcher, options) => new MiniProgramLocator(context, { kind: 'altText', matcher, options: options ?? {} }),
    getByAttribute: (name, value) => new MiniProgramLocator(context, { kind: 'attribute', name, value }),
    getByDisplayValue: (matcher, options) => new MiniProgramLocator(context, { kind: 'displayValue', matcher, options: options ?? {} }),
    getByLabel: (matcher, options) => new MiniProgramLocator(context, { kind: 'labelText', matcher, options: options ?? {}, alias: 'getByLabel' }),
    getByLabelText: (matcher, options) => new MiniProgramLocator(context, { kind: 'labelText', matcher, options: options ?? {} }),
    getByPlaceholder: (matcher, options) => new MiniProgramLocator(context, { kind: 'placeholderText', matcher, options: options ?? {}, alias: 'getByPlaceholder' }),
    getByPlaceholderText: (matcher, options) => new MiniProgramLocator(context, { kind: 'placeholderText', matcher, options: options ?? {} }),
    getByRole: (role, options) => new MiniProgramLocator(context, { kind: 'role', options: options ?? {}, role }),
    getBySelector: selector => new MiniProgramLocator(context, { kind: 'selector', selector }),
    getByTestId: testId => new MiniProgramLocator(context, { kind: 'testId', testId }),
    getByText: (matcher, options) => new MiniProgramLocator(context, { kind: 'text', matcher, options: options ?? {} }),
    getByTitle: (matcher, options) => new MiniProgramLocator(context, { kind: 'title', matcher, options: options ?? {} }),
  }
}
