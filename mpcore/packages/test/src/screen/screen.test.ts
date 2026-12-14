import type { HeadlessTestingLogicalNode, HeadlessTestingPageHandle, HeadlessTestingPageSnapshot } from '@mpcore/simulator'
import { describe, expect, it } from 'vitest'
import { defaultNormalizeText, MiniProgramScreen } from './index'

function element(nodeId: string, text: string, children: HeadlessTestingLogicalNode[] = []): HeadlessTestingLogicalNode {
  return { attrs: { 'data-testid': 'panel', 'title': text }, children, nodeId, tag: 'view', text, type: 'element' }
}

function themed(
  nodeId: string,
  tag: string,
  attrs: Record<string, string>,
  text = '',
  children: HeadlessTestingLogicalNode[] = [],
): HeadlessTestingLogicalNode {
  return { attrs, children, nodeId, tag, text, type: 'element' }
}

function createScreen(root: HeadlessTestingLogicalNode) {
  let snapshot: HeadlessTestingPageSnapshot = { data: {}, path: '/fixture', query: {}, root, wxml: '<view />' }
  const page = {
    assertActive() {},
    async snapshot() { return snapshot },
  } as unknown as HeadlessTestingPageHandle
  return {
    replace(nextRoot: HeadlessTestingLogicalNode) { snapshot = { ...snapshot, root: nextRoot } },
    screen: new MiniProgramScreen(page, snapshot),
  }
}

describe('shared mini-program query snapshots', () => {
  it('refreshes retained within queries and node values through the root screen', async () => {
    const { replace, screen } = createScreen(element('panel-1', 'before'))
    const panel = screen.getByTestId('panel')
    const scoped = screen.within(panel)
    replace(element('panel-1', 'after'))

    await screen.refresh()

    expect(scoped.getByText('after').text()).toBe('after')
    expect(scoped.getByTestId('panel').getAttribute('title')).toBe('after')
    expect(panel.text()).toBe('after')
  })

  it('publishes refreshes from a nested within query to sibling and parent queries', async () => {
    const { replace, screen } = createScreen(element('outer', 'before', [element('inner', 'before')]))
    const outer = screen.within(screen.getAllByTestId('panel')[0]!)
    const inner = outer.within(outer.getAllByTestId('panel')[1]!)
    replace(element('outer', 'after', [element('inner', 'after')]))

    await inner.refresh()

    expect(screen.getByText('after').text()).toBe('after')
    expect(outer.getByText('after').text()).toBe('after')
  })

  it('does not redirect a retained scope to a different runtime nodeId with the same test id', async () => {
    const { replace, screen } = createScreen(element('panel-1', 'before'))
    const panel = screen.getByTestId('panel')
    const scoped = screen.within(panel)
    replace(element('panel-2', 'replacement'))

    await screen.refresh()

    expect(panel.exists()).toBe(false)
    expect(() => scoped.getByTestId('panel')).toThrow('within() root is no longer present')
    expect(() => panel.text()).toThrow('node is no longer present')
    expect(screen.getByTestId('panel').nodeId).toBe('panel-2')
  })

  it('accepts wait options and legacy numeric timeouts on every documented finder shape', async () => {
    const { screen } = createScreen(element('panel-1', 'before'))
    const cases: Array<[string, () => Promise<unknown>]> = [
      ['findByText(matcher, 20)', () => screen.findByText('missing', 20)],
      ['findByLabelText(matcher, 20)', () => screen.findByLabelText('missing', 20)],
      ['findByPlaceholderText(matcher, 20)', () => screen.findByPlaceholderText('missing', 20)],
      ['findByAltText(matcher, 20)', () => screen.findByAltText('missing', 20)],
      ['findByTitle(matcher, 20)', () => screen.findByTitle('missing', 20)],
      ['findByDisplayValue(matcher, 20)', () => screen.findByDisplayValue('missing', 20)],
      ['findByText(matcher, options, { timeout })', () => screen.findByText('missing', { exact: false }, { timeout: 20 })],
      ['findByLabelText(matcher, options, { timeout })', () => screen.findByLabelText('missing', {}, { timeout: 20 })],
      ['findByPlaceholderText(matcher, options, { timeout })', () => screen.findByPlaceholderText('missing', {}, { timeout: 20 })],
      ['findByAltText(matcher, options, { timeout })', () => screen.findByAltText('missing', {}, { timeout: 20 })],
      ['findByTitle(matcher, options, { timeout })', () => screen.findByTitle('missing', {}, { timeout: 20 })],
      ['findByDisplayValue(matcher, options, { timeout })', () => screen.findByDisplayValue('missing', {}, { timeout: 20 })],
      ['findByRole(role, options, { timeout })', () => screen.findByRole('button', {}, { timeout: 20 })],
      ['findByRole(role, options, timeout)', () => screen.findByRole('button', {}, 20)],
      ['findByTestId(testId, { timeout })', () => screen.findByTestId('missing', { timeout: 20 })],
      ['findByTestId(testId, timeout)', () => screen.findByTestId('missing', 20)],
      ['findByAttribute(name, value, { timeout })', () => screen.findByAttribute('missing', undefined, { timeout: 20 })],
      ['findByAttribute(name, value, timeout)', () => screen.findByAttribute('missing', undefined, 20)],
      ['findAllByText(matcher, 20)', () => screen.findAllByText('missing', 20)],
      ['findAllByLabelText(matcher, 20)', () => screen.findAllByLabelText('missing', 20)],
      ['findAllByPlaceholderText(matcher, 20)', () => screen.findAllByPlaceholderText('missing', 20)],
      ['findAllByAltText(matcher, 20)', () => screen.findAllByAltText('missing', 20)],
      ['findAllByTitle(matcher, 20)', () => screen.findAllByTitle('missing', 20)],
      ['findAllByDisplayValue(matcher, 20)', () => screen.findAllByDisplayValue('missing', 20)],
      ['findAllByRole(role, options, 20)', () => screen.findAllByRole('button', {}, 20)],
      ['findAllByTestId(testId, 20)', () => screen.findAllByTestId('missing', 20)],
      ['findAllByAttribute(name, value, 20)', () => screen.findAllByAttribute('missing', undefined, 20)],
    ]

    // 每项都必须按传入的超时结束；数字被忽略时会回落到 1000ms 默认值。
    for (const [label, find] of cases) {
      const started = Date.now()
      await expect(find(), label).rejects.toThrow('Timed out waiting for')
      expect(Date.now() - started, label).toBeLessThan(900)
    }

    // 120ms 档必须至少等待到 90ms，排除固定小值；与上界一起钉住等待时长由传入值决定。
    const started = Date.now()
    await expect(screen.findByText('missing', 120), 'findByText(matcher, 120)').rejects.toThrow('Timed out waiting for')
    expect(Date.now() - started, 'findByText(matcher, 120)').toBeGreaterThanOrEqual(90)
    expect(Date.now() - started, 'findByText(matcher, 120)').toBeLessThan(900)
  })

  it('keeps legacy screen matching while allowing explicit normalization and hidden filtering', () => {
    const { screen } = createScreen(themed('root', 'view', {}, '', [
      themed('multiline', 'text', {}, 'Hello\n    World'),
      themed('spaced', 'view', { title: 'Spaced   Title' }),
      themed('hidden-group', 'view', { 'aria-hidden': 'true' }, '', [
        themed('nested-hidden', 'button', {}, 'Nested'),
      ]),
      themed('hidden', 'button', { 'aria-hidden': 'true' }, 'Hidden'),
      themed('visible', 'button', {}, 'Visible'),
    ]))

    // screen.* 保持原有的首尾 trim 语义；合并连续空白由 locator 或显式 normalizer 提供。
    expect(screen.getByText('Hello\n    World').nodeId).toBe('multiline')
    expect(screen.getByText('Hello World', { normalizer: defaultNormalizeText }).nodeId).toBe('multiline')
    expect(screen.queryByText('Hello World')).toBeNull()

    // 属性匹配使用原始值，不做空白归一化。
    expect(screen.getByAttribute('title', 'Spaced   Title').nodeId).toBe('spaced')
    expect(screen.queryByAttribute('title', 'Spaced Title')).toBeNull()

    // screen.* 默认包含隐藏节点；hidden / includeHidden 传 false 排除节点自身或祖先隐藏。
    expect(screen.getAllByRole('button').map(node => node.nodeId)).toEqual(['nested-hidden', 'hidden', 'visible'])
    expect(screen.getAllByRole('button', { includeHidden: false }).map(node => node.nodeId)).toEqual(['visible'])
    expect(screen.getAllByRole('button', { hidden: false }).map(node => node.nodeId)).toEqual(['visible'])
    expect(screen.getAllByRole('button', { hidden: true }).map(node => node.nodeId)).toEqual(['nested-hidden', 'hidden', 'visible'])
    expect(screen.getByRole('button', { includeHidden: true, name: 'Hidden' }).nodeId).toBe('hidden')
    expect(screen.getByRole('button', { hidden: true, name: 'Hidden' }).nodeId).toBe('hidden')
    expect(screen.queryByRole('button', { name: 'Hidden' })).not.toBeNull()
  })

  it('falls back to trimmed textarea text for display value queries', () => {
    const { screen } = createScreen(themed('notes', 'textarea', {}, '  Notes  '))

    expect(screen.getByDisplayValue('Notes').nodeId).toBe('notes')
    expect(screen.queryByDisplayValue('  Notes  ')).toBeNull()
  })

  it('exposes getAll and queryBy variants and reports multiple matches', () => {
    const { screen } = createScreen(themed('root', 'view', {}, '', [
      themed('label-a', 'label', { for: 'field-a' }, 'Shared'),
      themed('field-a', 'input', { id: 'field-a', placeholder: 'Duplicate', value: 'Same' }),
      themed('label-b', 'label', { for: 'field-b' }, 'Shared'),
      themed('field-b', 'input', {
        alt: 'Same alt',
        id: 'field-b',
        placeholder: 'Duplicate',
        title: 'Same title',
        value: 'Same',
      }),
      themed('field-c', 'input', { id: 'field-c', placeholder: 'Duplicate' }),
    ]))

    expect(screen.getAllByLabelText('Shared').map(node => node.nodeId)).toEqual(['field-a', 'field-b'])
    expect(screen.getAllByPlaceholderText('Duplicate')).toHaveLength(3)
    expect(screen.getAllByDisplayValue('Same')).toHaveLength(2)
    expect(screen.getAllByAltText('Same alt')).toHaveLength(1)
    expect(screen.getAllByTitle('Same title')).toHaveLength(1)

    // get/query 变体的多重命中与 getAll 变体的空命中都直接报错。
    expect(() => screen.getByPlaceholderText('Duplicate')).toThrow('Found multiple placeholder text')
    expect(() => screen.getByRole('textbox')).toThrow('Found multiple')
    expect(() => screen.queryByLabelText('Shared')).toThrow('Found multiple label text')
    expect(() => screen.queryByDisplayValue('Same')).toThrow('Found multiple display value')
    expect(() => screen.getAllByText('missing')).toThrow('Unable to find text')
    expect(() => screen.getAllByLabelText('missing')).toThrow('Unable to find label text')
    expect(() => screen.getAllByPlaceholderText('missing')).toThrow('Unable to find placeholder text')
    expect(() => screen.getAllByAltText('missing')).toThrow('Unable to find alt text')
    expect(() => screen.getAllByTitle('missing')).toThrow('Unable to find title')
    expect(() => screen.getAllByDisplayValue('missing')).toThrow('Unable to find display value')
    expect(() => screen.getAllByRole('heading')).toThrow('Unable to find role heading')
  })

  it('reads alt text and title through screen get and query variants', () => {
    const { screen } = createScreen(themed('root', 'view', {}, '', [
      themed('avatar-a', 'image', { alt: 'Same alt', title: 'Shared title' }),
      themed('avatar-b', 'image', { alt: 'Same alt' }),
      themed('avatar-c', 'image', { alt: 'Profile', title: 'Unique title' }),
    ]))

    expect(screen.getByAltText('Profile').nodeId).toBe('avatar-c')
    expect(screen.getByTitle('Unique title').nodeId).toBe('avatar-c')
    expect(() => screen.queryByAltText('Same alt')).toThrow('Found multiple alt text')
  })

  it('resolves label associations, text options and role state filters', () => {
    const { screen } = createScreen(themed('root', 'view', {}, '', [
      themed('label-for', 'label', { for: 'field' }, 'Account'),
      themed('field', 'input', { id: 'field' }),
      themed('labelled-label', 'text', { id: 'labelled-label' }, 'Contact'),
      themed('labelled-field', 'input', { 'aria-labelledby': 'labelled-label' }),
      themed('wrapped-label', 'label', {}, 'Nested', [
        themed('wrapped-field', 'input', {}),
      ]),
      themed('heading', 'view', { 'aria-level': '2', 'role': 'heading' }, 'Section'),
      themed('checked', 'input', { 'aria-label': 'Agree', 'checked': 'true', 'type': 'checkbox' }),
      themed('unchecked', 'input', { 'aria-label': 'Subscribe', 'type': 'checkbox' }),
    ]))

    expect(screen.getByLabelText('Account').nodeId).toBe('field')
    expect(screen.getByLabelText('Contact').nodeId).toBe('labelled-field')
    expect(screen.getByLabelText('Nested').nodeId).toBe('wrapped-field')
    expect(screen.getByText('acc', { exact: false }).text()).toBe('Account')
    expect(screen.getByRole('heading', { level: 2 }).nodeId).toBe('heading')
    expect(screen.getByRole('checkbox', { checked: true, name: 'Agree' }).nodeId).toBe('checked')
    expect(screen.getByRole('checkbox', { checked: false, name: 'Subscribe' }).nodeId).toBe('unchecked')
  })

  it('keeps legacy role name resolution on screen queries', () => {
    const { screen } = createScreen(themed('root', 'view', {}, '', [
      themed('label', 'label', { for: 'field' }, 'Account'),
      themed('field', 'input', { id: 'field', placeholder: 'Type here' }),
    ]))

    expect(screen.getByRole('textbox', { name: 'Type here' }).nodeId).toBe('field')
    expect(screen.queryByRole('textbox', { name: 'Account' })).toBeNull()
    expect(screen.getByLabelText('Account').nodeId).toBe('field')
  })

  it('resolves duplicate ids to the nearest label owner', () => {
    const { screen } = createScreen(themed('root', 'view', {}, '', [
      themed('first-group', 'view', {}, '', [
        themed('first-label', 'label', { for: 'dup' }, 'First'),
        themed('first-field', 'input', { 'data-testid': 'first-field', 'id': 'dup' }),
      ]),
      themed('second-group', 'view', {}, '', [
        themed('second-label', 'label', { for: 'dup' }, 'Second'),
        themed('second-field', 'input', { 'data-testid': 'second-field', 'id': 'dup' }),
      ]),
    ]))

    expect(screen.getByLabelText('First').nodeId).toBe('first-field')
    expect(screen.getByLabelText('Second').nodeId).toBe('second-field')
  })

  it('resolves label associations and hidden ancestors outside a within scope', () => {
    const { screen } = createScreen(themed('root', 'view', {}, '', [
      themed('label', 'label', { for: 'field' }, 'Outside'),
      themed('scope', 'view', { 'data-testid': 'scope' }, '', [
        themed('field', 'input', { 'data-testid': 'field', 'id': 'field' }),
      ]),
      themed('hidden-group', 'view', { 'aria-hidden': 'true' }, '', [
        themed('hidden-scope', 'view', { 'data-testid': 'hidden-scope' }, '', [
          themed('hidden-button', 'button', { 'data-testid': 'hidden-button' }, 'Hidden'),
        ]),
      ]),
    ]))

    const scope = screen.within(screen.getByTestId('scope'))
    expect(scope.getByLabelText('Outside').nodeId).toBe('field')

    const hiddenScope = screen.within(screen.getByTestId('hidden-scope'))
    expect(hiddenScope.queryAllByRole('button', { includeHidden: false })).toHaveLength(0)
    expect(hiddenScope.getAllByRole('button', { includeHidden: true })).toHaveLength(1)
  })
})
