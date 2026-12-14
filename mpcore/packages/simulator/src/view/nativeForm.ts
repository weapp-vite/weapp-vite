import type { HeadlessPageInstance } from '../runtime/pageInstance'
import type { HeadlessNativeNode } from './nativeNode'
import type { HeadlessTestingNodeEventInit } from './nodeHandle'
import { cloneProtocolValue } from '../testing/sessionHandle/shared'
import { getNativeNodeOwner } from './componentEvent'
import { createMiniProgramEventPayload } from './eventBinding'
import { resolveExecutableEventBinding } from './eventBindingParser'
import { getNativeBooleanValue } from './nativeBoolean'

export interface NativeFormComponent {
  definition: { behaviors?: unknown }
  ownerScopeId: string | null
  name?: string
  value?: unknown
}

export type ResolveNativeFormComponent = (scopeId: string) => NativeFormComponent | undefined

type ResolveMethod = (scopeId: string | null, method: string) => (event: Record<string, unknown>) => unknown

const pickerValues = new WeakMap<HeadlessNativeNode, unknown>()

/** 保存 picker 的原始数组属性，不能从渲染后的逗号字符串反推选项值。 */
export function setNativePickerValue(node: HeadlessNativeNode, value: unknown) {
  if (node.name === 'picker') {
    pickerValues.set(node, value)
  }
}

type FormControlValue = string | number | readonly (string | number)[]
interface EditedFormControl {
  nodeName: string | undefined
  mode: string | undefined
  bound: FormControlValue
  value: FormControlValue
}

const editedFields = new WeakMap<HeadlessPageInstance, Map<string, EditedFormControl>>()

function boundValue(node: HeadlessNativeNode, attrs: HeadlessNativeNode['attribs']): FormControlValue {
  if (node.name !== 'picker') {
    return attrs?.value ?? ''
  }
  switch (attrs?.mode) {
    case 'multiSelector':
    case 'region': {
      const value = pickerValues.get(node)
      return Array.isArray(value) ? value : []
    }
    case undefined:
    case 'selector':
      return Number(attrs?.value ?? 0)
    default:
      return attrs?.value ?? ''
  }
}

function nativeOwner(node: HeadlessNativeNode) {
  return getNativeNodeOwner(node) ?? { scopeId: node.attribs?.['data-sim-scope'] ?? null, target: node }
}

function matchesBoundState(edit: EditedFormControl, node: HeadlessNativeNode) {
  const attrs = nativeOwner(node).target.attribs
  const value = boundValue(node, attrs)
  return edit.nodeName === node.name && edit.mode === attrs?.mode
    && (Object.is(edit.bound, value) || (Array.isArray(edit.bound) && Array.isArray(value)
      && edit.bound.length === value.length && edit.bound.every((entry, index) => Object.is(entry, value[index]))))
}

export function isNativeFormValueEvent(node: HeadlessNativeNode, eventName: string) {
  return (eventName === 'input' && (node.name === 'input' || node.name === 'textarea'))
    || (eventName === 'change' && node.name === 'picker')
}

/** 保存原生字段编辑，并返回本次编辑，供同步输入处理函数替换其值。 */
export function updateNativeFormControl(page: HeadlessPageInstance, node: HeadlessNativeNode, eventName: string, detail: unknown) {
  if (!isNativeFormValueEvent(node, eventName) || !detail || typeof detail !== 'object' || !('value' in detail)) {
    return
  }
  const raw = detail.value
  const owner = nativeOwner(node).target
  const id = node.attribs?.['data-sim-node']
  if (!id || getNativeBooleanValue(owner, 'disabled')) {
    return
  }
  let value: FormControlValue
  if (eventName === 'input' && typeof raw === 'string') {
    value = raw
  }
  else if (eventName === 'change') {
    const mode = owner.attribs?.mode
    if ((mode === 'multiSelector' || mode === 'region') && Array.isArray(raw)) {
      value = raw.slice()
    }
    else if ((mode === undefined || mode === 'selector') && (typeof raw === 'number' || typeof raw === 'string')) {
      value = Number(raw)
    }
    else if ((mode === 'time' || mode === 'date') && typeof raw === 'string') {
      value = raw
    }
    else {
      return
    }
  }
  else {
    return
  }
  const fields = editedFields.get(page) ?? new Map()
  editedFields.set(page, fields)
  const bound = boundValue(node, owner.attribs)
  const edit = { nodeName: node.name, mode: owner.attribs?.mode, bound: Array.isArray(bound) ? bound.slice() : bound, value }
  fields.set(id, edit)
  return edit
}

/** 原生编辑跨无关重渲染保留；移除控件或修改其 value 绑定即失效。 */
export function syncNativeFormControls(page: HeadlessPageInstance, root: HeadlessNativeNode) {
  const fields = editedFields.get(page)
  if (!fields?.size) {
    return
  }
  const remaining = new Set(fields.keys())
  const visit = (node: HeadlessNativeNode) => {
    const id = node.attribs?.['data-sim-node']
    if (id && remaining.delete(id) && !matchesBoundState(fields.get(id)!, node)) {
      fields.delete(id)
    }
    for (const child of node.children ?? []) {
      if (remaining.size) {
        visit(child)
      }
    }
  }
  visit(root)
  for (const id of remaining) {
    fields.delete(id)
  }
}

function controlValue(node: HeadlessNativeNode, attrs: HeadlessNativeNode['attribs'], page: HeadlessPageInstance) {
  const edit = editedFields.get(page)?.get(node.attribs?.['data-sim-node'] ?? '')
  const value = edit?.value ?? boundValue(node, attrs)
  return Array.isArray(value) ? value.slice() : value
}

function includesBehavior(definition: { behaviors?: unknown }, name: string, visited = new Set<object>()): boolean {
  if (visited.has(definition)) {
    return false
  }
  visited.add(definition)
  return Array.isArray(definition.behaviors) && definition.behaviors.some(behavior => behavior === name
    || (behavior !== null && typeof behavior === 'object' && includesBehavior(behavior, name, visited)))
}

function participatingScopes(formScope: string | null, pageScope: string, resolveComponent?: ResolveNativeFormComponent) {
  const scopes = new Set<string | null>([null, pageScope])
  let current = formScope
  while (current && !scopes.has(current)) {
    scopes.add(current)
    current = resolveComponent?.(current)?.ownerScopeId ?? null
  }
  return scopes
}

function participates(scopeId: string | null, formScopes: ReadonlySet<string | null>, behavior: string, resolveComponent?: ResolveNativeFormComponent): boolean {
  const visited = new Set<string>()
  while (!formScopes.has(scopeId)) {
    if (!scopeId || visited.has(scopeId)) {
      return false
    }
    visited.add(scopeId)
    const component = resolveComponent?.(scopeId)
    if (!component || !includesBehavior(component.definition, behavior)) {
      return false
    }
    scopeId = component.ownerScopeId
  }
  return true
}

function participatesFormField(scopeId: string | null, formScopes: ReadonlySet<string | null>, resolveComponent?: ResolveNativeFormComponent): boolean {
  const visited = new Set<string>()
  while (!formScopes.has(scopeId)) {
    if (!scopeId || visited.has(scopeId)) {
      return false
    }
    visited.add(scopeId)
    const component = resolveComponent?.(scopeId)
    if (!component || (!includesBehavior(component.definition, 'wx://form-field')
      && !includesBehavior(component.definition, 'wx://form-field-group'))) {
      return false
    }
    scopeId = component.ownerScopeId
  }

  return true
}
function resolveFormFieldComponent(scopeId: string | null, resolveComponent?: ResolveNativeFormComponent) {
  const visited = new Set<string>()
  let current = scopeId
  while (current && !visited.has(current)) {
    visited.add(current)
    const component = resolveComponent?.(current)
    if (!component) {
      return undefined
    }
    if (includesBehavior(component.definition, 'wx://form-field')) {
      return { scopeId: current, component }
    }
    current = component.ownerScopeId
  }
  return undefined
}

function checked(node: HeadlessNativeNode, name: string) {
  return getNativeBooleanValue(node, name)
}

function choiceValues(group: HeadlessNativeNode, pageScope: string, resolveComponent?: ResolveNativeFormComponent) {
  const values: string[] = []
  const scopes = participatingScopes(nativeOwner(group).scopeId, pageScope, resolveComponent)
  const choice = group.name === 'radio-group' ? 'radio' : 'checkbox'
  const visit = (node: HeadlessNativeNode) => {
    if (node.name === 'form' || node.name === 'radio-group' || node.name === 'checkbox-group') {
      return
    }
    if (node.name === choice) {
      const owner = nativeOwner(node)
      if (checked(owner.target, 'checked') && participates(owner.scopeId, scopes, 'wx://form-field-group', resolveComponent)) {
        values.push(owner.target.attribs?.value ?? '')
      }
    }
    for (const child of node.children ?? []) {
      visit(child)
    }
  }
  for (const child of group.children ?? []) {
    visit(child)
  }
  return values
}

function collectFormValues(form: HeadlessNativeNode, scopes: ReadonlySet<string | null>, page: HeadlessPageInstance, resolveComponent?: ResolveNativeFormComponent) {
  const pageScope = `page:${page.route}`
  const values: Record<string, unknown> = Object.create(null)
  const visit = (node: HeadlessNativeNode) => {
    if (node.name === 'form') {
      return
    }
    const owner = nativeOwner(node)
    const attributes = owner.target.attribs
    const field = resolveFormFieldComponent(owner.scopeId, resolveComponent)
    const componentName = field?.component.name
    if (typeof componentName === 'string' && componentName && node.attribs?.['data-sim-component']
      && field && participatesFormField(field.scopeId, scopes, resolveComponent)) {
      values[componentName] = cloneProtocolValue(field.component.value)
      return
    }
    const name = attributes?.name
    if (attributes && name && participates(owner.scopeId, scopes, 'wx://form-field-group', resolveComponent)) {
      switch (node.name) {
        case 'input':
        case 'textarea':
          values[name] = controlValue(node, attributes, page)
          break
        case 'switch':
          values[name] = checked(owner.target, 'checked')
          break
        case 'slider':
          values[name] = Number(attributes.value ?? 0)
          break
        case 'picker':
          values[name] = controlValue(node, attributes, page)
          break
        case 'radio-group':
          values[name] = choiceValues(node, pageScope, resolveComponent)[0] ?? ''
          break
        case 'checkbox-group':
          values[name] = choiceValues(node, pageScope, resolveComponent)
          break
      }
    }
    for (const child of node.children ?? []) {
      visit(child)
    }
  }
  for (const child of form.children ?? []) {
    visit(child)
  }
  return values
}

function resetFormControls(form: HeadlessNativeNode, scopes: ReadonlySet<string | null>, page: HeadlessPageInstance, resolveComponent?: ResolveNativeFormComponent) {
  const fields = editedFields.get(page)
  if (!fields?.size) {
    return
  }
  const visit = (node: HeadlessNativeNode) => {
    if (node.name === 'form') {
      return
    }
    const id = node.attribs?.['data-sim-node']
    if (id && fields.has(id) && participates(nativeOwner(node).scopeId, scopes, 'wx://form-field-group', resolveComponent)) {
      fields.delete(id)
    }
    node.children?.forEach(visit)
  }
  form.children?.forEach(visit)
}

/** 点击回调可能改写组件树，先固定表单事件的接收者及提交快照。 */
export function prepareNativeFormAction(
  button: HeadlessNativeNode,
  page: HeadlessPageInstance,
  event: HeadlessTestingNodeEventInit,
  resolveMethod: ResolveMethod,
  resolveComponent?: ResolveNativeFormComponent,
) {
  const owner = nativeOwner(button)
  const action = owner.target.attribs?.['form-type']
  if ((action !== 'submit' && action !== 'reset') || checked(owner.target, 'disabled')) {
    return undefined
  }
  let form = button.parent
  while (form && form.name !== 'form') {
    form = form.parent
  }
  if (!form) {
    return undefined
  }
  const formOwner = nativeOwner(form)
  const scopes = participatingScopes(formOwner.scopeId, `page:${page.route}`, resolveComponent)
  if (!participates(owner.scopeId, scopes, 'wx://form-field-button', resolveComponent)) {
    return undefined
  }
  // 表单绑定与 trigger / 表单值事件共用分阶段规则：可执行的冒泡绑定优先，空绑定不遮蔽捕获绑定。
  const binding = resolveExecutableEventBinding(formOwner.target.attribs, action)
  return {
    call: binding ? resolveMethod(formOwner.scopeId, binding.method) : undefined,
    reset: action === 'reset' ? () => resetFormControls(form, scopes, page, resolveComponent) : undefined,
    event: createMiniProgramEventPayload(formOwner.target, action, {
      detail: action === 'submit' ? { value: collectFormValues(form, scopes, page, resolveComponent) } : {},
      mark: event.mark,
    }),
  }
}
