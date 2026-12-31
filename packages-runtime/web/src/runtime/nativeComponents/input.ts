import { getNativeComponentDescriptor } from '../../shared/nativeComponents'
import { createHostElement, ensureOpenShadowRoot, readHostAttribute, resolveHostElementBase } from '../hostElement'
import { dispatchNativeInputEvent } from '../inputHandlerResult'
import { connectFormControl, disconnectFormControl } from './formControl'
import { dispatchMiniProgramEvent, readBooleanAttribute, resolveContainingShadowRoot, resolveMaxLength } from './helpers'
import { registerNativeComponentNode } from './nodeRegistry'
import { ensureNativeComponentStyle } from './style'

const BaseElement = resolveHostElementBase()

function resolveInputType(element: Element) {
  if (readBooleanAttribute(element, 'password')) {
    return 'password'
  }
  const type = element.getAttribute('type')
  return type === 'number' || type === 'digit' || type === 'idcard' ? 'text' : (type ?? 'text')
}

export function createInputEventDetail(input: Pick<HTMLInputElement, 'selectionStart' | 'value'>) {
  return {
    value: input.value,
    cursor: input.selectionStart ?? input.value.length,
  }
}

export class WeappInput extends BaseElement {
  static observedAttributes = [...getNativeComponentDescriptor('input')!.attributes]

  #input?: HTMLInputElement
  #initialValue = ''
  #initialValueCaptured = false

  get formControlName() {
    return readHostAttribute(this, 'name', '')
  }

  get formControlValue() {
    return this.value
  }

  get formControlDisabled() {
    return readBooleanAttribute(this, 'disabled')
  }

  get value() {
    return this.#input?.value ?? readHostAttribute(this, 'value', '')
  }

  set value(value: string) {
    this.setAttribute('value', value ?? '')
  }

  connectedCallback() {
    ensureNativeComponentStyle(resolveContainingShadowRoot(this))
    if (!this.#initialValueCaptured) {
      this.#initialValue = readHostAttribute(this, 'value', '')
      this.#initialValueCaptured = true
    }
    const initializeValue = !this.#input
    this.#ensureStructure()
    this.#syncAttributes(initializeValue)
    connectFormControl(this)
    this.#syncFocus()
  }

  disconnectedCallback() {
    disconnectFormControl(this)
  }

  attributeChangedCallback(name: string) {
    this.#syncAttributes(name === 'value')
    if (name === 'focus') {
      this.#syncFocus()
    }
  }

  focus(options?: FocusOptions) {
    this.#input?.focus(options)
  }

  blur() {
    this.#input?.blur()
  }

  formReset() {
    if (this.#input) {
      this.#input.value = this.#initialValue
    }
  }

  formActivate() {
    this.focus()
  }

  #ensureStructure() {
    if (this.#input || typeof document === 'undefined') {
      return
    }
    const root = ensureOpenShadowRoot(this)
    const style = createHostElement('style')
    style.textContent = `
      :host { cursor: text; }
      input {
        display: block;
        box-sizing: border-box;
        width: 100%;
        min-width: 0;
        height: 100%;
        padding: 0;
        border: 0;
        outline: 0;
        color: inherit;
        background: transparent;
        font: inherit;
        line-height: inherit;
      }
    `
    const input = createHostElement('input')
    input.addEventListener('input', (event) => {
      event.stopPropagation()
      const returnedValue = dispatchNativeInputEvent(this, createInputEventDetail(input))
      if (returnedValue !== undefined) {
        input.value = returnedValue
      }
    })
    input.addEventListener('focus', () => {
      dispatchMiniProgramEvent(this, 'focus', { value: input.value, height: 0 })
    })
    input.addEventListener('blur', () => {
      dispatchMiniProgramEvent(this, 'blur', createInputEventDetail(input))
    })
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        dispatchMiniProgramEvent(this, 'confirm', { value: input.value })
      }
    })
    root.append(style, input)
    this.#input = input
    // 在 Shadow DOM 边界内监听原生事件，保留真实的 input 事件目标。
    registerNativeComponentNode(this, input)
  }

  #syncAttributes(syncValue = false) {
    if (!this.#input) {
      return
    }
    const value = readHostAttribute(this, 'value', '')
    if (syncValue && this.#input.value !== value) {
      this.#input.value = value
    }
    this.#input.type = resolveInputType(this)
    this.#input.placeholder = readHostAttribute(this, 'placeholder', '')
    this.#input.disabled = readBooleanAttribute(this, 'disabled')
    const maxlength = resolveMaxLength(this.getAttribute('maxlength'))
    if (maxlength === undefined) {
      this.#input.removeAttribute('maxlength')
    }
    else {
      this.#input.maxLength = maxlength
    }
    const confirmType = this.getAttribute('confirm-type')
    if (confirmType) {
      this.#input.enterKeyHint = confirmType === 'send' ? 'send' : confirmType as HTMLInputElement['enterKeyHint']
    }
  }

  #syncFocus() {
    if (!readBooleanAttribute(this, 'focus')) {
      return
    }
    queueMicrotask(() => this.focus())
  }
}
