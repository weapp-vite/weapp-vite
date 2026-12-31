import { getNativeComponentDescriptor } from '../../../shared/nativeComponents'
import { createHostElement, ensureOpenShadowRoot, readHostAttribute, resolveHostElementBase } from '../../hostElement'
import { connectFormControl, disconnectFormControl } from '../formControl'
import { dispatchMiniProgramEvent, readBooleanAttribute, resolveContainingShadowRoot } from '../helpers'
import { ensureNativeComponentStyle } from '../style'
import { currentDateValue, renderPickerEditors } from './editors'
import {
  createPickerChangeDetail,
  normalizePickerIndex,
  normalizePickerIndexes,
  resolvePickerColumns,
  resolvePickerMode,
} from './helpers'
import { PICKER_SHADOW_STYLE } from './style'

const BaseElement = resolveHostElementBase()

function parsePickerAttribute(value: string | null): unknown {
  if (value === null || value === '') {
    return value ?? undefined
  }
  try {
    return JSON.parse(value) as unknown
  }
  catch {
    return value
  }
}

function clonePickerValue(value: unknown): unknown {
  return Array.isArray(value) ? value.map(item => clonePickerValue(item)) : value
}

export class WeappPicker extends BaseElement {
  static observedAttributes = [...getNativeComponentDescriptor('picker')!.attributes]

  #rangeValue: unknown = []
  #rangePropertySet = false
  #valueValue: unknown
  #valuePropertySet = false
  #committedValue: unknown
  #draftValue: unknown
  #initialValue: unknown
  #initialValueCaptured = false
  #externalKey: unknown
  #openMode?: ReturnType<typeof resolvePickerMode>
  #backdrop?: HTMLDivElement
  #panel?: HTMLDivElement
  #editors?: HTMLDivElement
  #title?: HTMLDivElement
  #open = false

  get range() {
    return this.#rangePropertySet
      ? this.#rangeValue
      : parsePickerAttribute(this.getAttribute('range')) ?? []
  }

  set range(value: unknown) {
    this.#rangePropertySet = true
    this.#rangeValue = value
    this.#syncExternalValue()
  }

  get value() {
    return this.#valuePropertySet
      ? this.#valueValue
      : parsePickerAttribute(this.getAttribute('value'))
  }

  set value(value: unknown) {
    this.#valuePropertySet = true
    this.#valueValue = value
    this.#syncExternalValue()
  }

  get disabled() {
    return readBooleanAttribute(this, 'disabled')
  }

  get formControlName() {
    return readHostAttribute(this, 'name', '')
  }

  get formControlValue() {
    return clonePickerValue(this.#committedValue)
  }

  get formControlDisabled() {
    return this.disabled
  }

  connectedCallback() {
    ensureNativeComponentStyle(resolveContainingShadowRoot(this))
    this.#ensureStructure()
    this.#syncExternalValue()
    if (!this.#initialValueCaptured) {
      this.#initialValue = clonePickerValue(this.#committedValue)
      this.#initialValueCaptured = true
    }
    this.addEventListener('click', this.#handleHostClick)
    this.addEventListener('keydown', this.#handleHostKeydown)
    if (!this.hasAttribute('tabindex')) {
      this.tabIndex = 0
    }
    connectFormControl(this)
  }

  disconnectedCallback() {
    this.removeEventListener('click', this.#handleHostClick)
    this.removeEventListener('keydown', this.#handleHostKeydown)
    disconnectFormControl(this)
  }

  attributeChangedCallback() {
    this.#syncExternalValue()
  }

  formActivate() {
    this.open()
  }

  formReset() {
    this.#committedValue = clonePickerValue(this.#initialValue)
    this.#close(false)
  }

  open() {
    if (this.disabled || this.#open || !this.#backdrop) {
      return
    }
    this.#openMode = resolvePickerMode(this.getAttribute('mode'))
    this.#draftValue = clonePickerValue(this.#committedValue)
    this.#renderEditors()
    this.#backdrop.hidden = false
    this.#open = true
  }

  #ensureStructure() {
    if (this.#backdrop || typeof document === 'undefined') {
      return
    }
    const root = ensureOpenShadowRoot(this)
    const style = createHostElement('style')
    style.textContent = PICKER_SHADOW_STYLE
    const slot = createHostElement('slot')
    const backdrop = createHostElement('div', 'backdrop')
    backdrop.hidden = true
    const panel = createHostElement('div', 'panel')
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-modal', 'true')
    const toolbar = createHostElement('div', 'toolbar')
    const cancel = createHostElement('button')
    cancel.type = 'button'
    cancel.textContent = '取消'
    const title = createHostElement('div', 'title')
    const confirm = createHostElement('button')
    confirm.type = 'button'
    confirm.textContent = '确定'
    const editors = createHostElement('div', 'editors')
    toolbar.append(cancel, title, confirm)
    panel.append(toolbar, editors)
    backdrop.append(panel)
    root.append(style, slot, backdrop)
    cancel.addEventListener('click', () => this.#close(true))
    confirm.addEventListener('click', () => this.#confirm())
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) {
        event.stopPropagation()
        this.#close(true)
      }
    })
    this.#backdrop = backdrop
    this.#panel = panel
    this.#editors = editors
    this.#title = title
  }

  #syncExternalValue() {
    const mode = resolvePickerMode(this.getAttribute('mode'))
    const external = this.value
    const externalKey = Array.isArray(external) ? external.join() : external
    const externalUnchanged = externalKey === this.#externalKey
    this.#externalKey = externalKey
    const selectorMode = mode === 'selector'
    const multiSelectorMode = mode === 'multiSelector'
    const columns = selectorMode || multiSelectorMode
      ? resolvePickerColumns(this.range, mode, readHostAttribute(this, 'range-key'))
      : []
    const lengths = columns.map(column => column.length)
    if (this.#open && multiSelectorMode && mode === this.#openMode && externalUnchanged) {
      this.#committedValue = normalizePickerIndexes(this.#committedValue, lengths)
      this.#draftValue = normalizePickerIndexes(this.#draftValue, lengths)
      this.#renderEditors()
      return
    }
    if (selectorMode) {
      this.#committedValue = normalizePickerIndex(external, lengths[0]!)
    }
    else if (multiSelectorMode) {
      this.#committedValue = normalizePickerIndexes(external, lengths)
    }
    else if (mode === 'date') {
      this.#committedValue = typeof external === 'string' && external
        ? external
        : currentDateValue(readHostAttribute(this, 'fields'))
    }
    else if (mode === 'time') {
      this.#committedValue = typeof external === 'string' ? external : ''
    }
    else {
      this.#committedValue = Array.isArray(external) ? external.map(item => String(item ?? '')) : []
    }
    if (this.#open) {
      this.#draftValue = clonePickerValue(this.#committedValue)
      const range = this.range as unknown[]
      const compatible = mode === 'multiSelector'
        ? Array.isArray(range) && range.every(Array.isArray)
        : mode !== 'selector' || !Array.isArray(range?.[0])
      if (compatible) {
        this.#openMode = mode
      }
      this.#renderEditors()
    }
  }

  #renderEditors() {
    if (!this.#editors || typeof document === 'undefined') {
      return
    }
    const mode = resolvePickerMode(this.getAttribute('mode'))
    this.#title!.textContent = readHostAttribute(this, 'header-text', '')
    const controls = renderPickerEditors({
      mode,
      range: this.range,
      rangeKey: readHostAttribute(this, 'range-key'),
      value: this.#draftValue,
      fields: readHostAttribute(this, 'fields'),
      start: readHostAttribute(this, 'start'),
      end: readHostAttribute(this, 'end'),
      customItem: readHostAttribute(this, 'custom-item'),
      level: readHostAttribute(this, 'level'),
      onValueChange: (value) => {
        this.#draftValue = value
      },
      onColumnChange: (column, value) => {
        dispatchMiniProgramEvent(this, 'columnchange', { column, value })
      },
    })
    this.#editors.replaceChildren(...controls)
  }

  #confirm() {
    const mode = resolvePickerMode(this.getAttribute('mode'))
    this.#committedValue = clonePickerValue(this.#draftValue)
    this.#close(false)
    dispatchMiniProgramEvent(this, 'change', createPickerChangeDetail(mode, clonePickerValue(this.#committedValue)))
  }

  #close(cancelled: boolean) {
    if (!this.#open || !this.#backdrop) {
      return
    }
    this.#backdrop.hidden = true
    this.#open = false
    this.#openMode = undefined
    if (cancelled) {
      dispatchMiniProgramEvent(this, 'cancel', {})
    }
  }

  #handleHostClick = (event: MouseEvent) => {
    if (this.#panel && event.composedPath().includes(this.#panel)) {
      return
    }
    this.open()
  }

  #handleHostKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return
    }
    event.preventDefault()
    this.open()
  }
}

export * from './helpers'
