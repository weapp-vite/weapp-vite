// @vitest-environment happy-dom

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ensureNativeComponentsDefined } from '../src/runtime/nativeComponents'

function mount(range: unknown, value: unknown, mode = 'multiSelector') {
  const picker = document.createElement('weapp-picker') as any
  picker.setAttribute('mode', mode)
  picker.range = range
  picker.value = value
  document.body.append(picker)
  return picker
}

function pick(picker: any, column: number, index: number) {
  const select = picker.shadowRoot!.querySelectorAll('select')[column] as HTMLSelectElement
  select.value = String(index)
  select.dispatchEvent(new Event('change'))
}

function confirm(picker: any) {
  picker.shadowRoot!.querySelectorAll('button')[1]!.click()
}

function cancel(picker: any) {
  picker.shadowRoot!.querySelectorAll('button')[0]!.click()
}

describe('multiSelector picker keeps pending selection across external updates', () => {
  beforeAll(() => ensureNativeComponentsDefined())

  afterEach(() => {
    document.body.replaceChildren()
  })

  it('keeps the pending pick when a columnchange handler updates range', () => {
    const picker = mount([['A', 'B'], ['Beta', 'Beta 2']], [1, 0])
    picker.addEventListener('columnchange', (event: any) => {
      if (event.detail.column === 0) {
        picker.range = [['A', 'B'], ['Alpha', 'Alpha 2']]
      }
    })
    const change = vi.fn()
    picker.addEventListener('change', change)
    picker.formActivate()
    pick(picker, 0, 0)
    pick(picker, 1, 1)
    confirm(picker)
    expect(change.mock.calls[0]?.[0].detail.value).toEqual([0, 1])
  })

  it('keeps the pending pick when the same value array is written back', () => {
    const picker = mount([['A', 'B'], ['Beta', 'Beta 2']], [1, 0])
    picker.addEventListener('columnchange', (event: any) => {
      if (event.detail.column === 0) {
        picker.range = [['A', 'B'], ['Alpha', 'Alpha 2']]
        const currentValue = picker.value
        picker.value = currentValue
      }
    })
    const change = vi.fn()
    picker.addEventListener('change', change)
    picker.formActivate()
    pick(picker, 0, 0)
    pick(picker, 1, 1)
    confirm(picker)
    expect(change.mock.calls[0]?.[0].detail.value).toEqual([0, 1])
  })

  it('clamps the pending pick to a shortened column', () => {
    const picker = mount([['A', 'B'], ['Beta', 'Beta 2']], [1, 1])
    picker.addEventListener('columnchange', (event: any) => {
      if (event.detail.column === 0) {
        picker.range = [['A', 'B'], ['Alpha']]
      }
    })
    const change = vi.fn()
    picker.addEventListener('change', change)
    picker.formActivate()
    pick(picker, 0, 0)
    confirm(picker)
    expect(change.mock.calls[0]?.[0].detail.value).toEqual([0, 0])
  })

  it('lets a new page-provided value win over the pending pick', () => {
    const picker = mount([['A', 'B'], ['Beta', 'Beta 2']], [1, 0])
    picker.addEventListener('columnchange', (event: any) => {
      if (event.detail.column === 0) {
        picker.value = [0, 1]
      }
    })
    const change = vi.fn()
    picker.addEventListener('change', change)
    picker.formActivate()
    pick(picker, 0, 0)
    confirm(picker)
    expect(change.mock.calls[0]?.[0].detail.value).toEqual([0, 1])
  })

  it('rebuilds the pending value when mode changes while open', () => {
    const picker = mount(['A', 'B'], [1, 0], 'selector')
    const change = vi.fn()
    picker.addEventListener('change', change)
    picker.formActivate()
    picker.setAttribute('mode', 'multiSelector')
    picker.range = [['A', 'B'], ['C', 'D']]
    confirm(picker)
    expect(change.mock.calls[0]?.[0].detail.value).toEqual([1, 0])
  })

  it('handles range updates before a mode change while open', () => {
    const picker = mount(['A', 'B'], [1, 0], 'selector')
    picker.formActivate()
    picker.range = [['A', 'B'], ['C', 'D']]
    picker.setAttribute('mode', 'multiSelector')
    confirm(picker)
    expect(picker.formControlValue).toEqual([1, 0])
  })

  it('handles value updates before range after a mode change', () => {
    const picker = mount(['A', 'B'], [1, 0], 'selector')
    picker.formActivate()
    picker.setAttribute('mode', 'multiSelector')
    picker.value = [0, 1]
    picker.range = [['A', 'B'], ['C', 'D']]
    confirm(picker)
    expect(picker.formControlValue).toEqual([0, 1])
  })

  it('waits for a compatible range after an intermediate update', () => {
    const picker = mount(['A', 'B'], [1, 0], 'selector')
    picker.formActivate()
    picker.setAttribute('mode', 'multiSelector')
    picker.range = ['A', 'B']
    picker.range = [['A', 'B'], ['C', 'D']]
    confirm(picker)
    expect(picker.formControlValue).toEqual([1, 0])
  })

  it('keeps user edits after the mode transition is complete', () => {
    const picker = mount(['A', 'B'], [1, 0], 'selector')
    picker.formActivate()
    picker.setAttribute('mode', 'multiSelector')
    picker.range = [['A', 'B'], ['C', 'D']]
    pick(picker, 0, 0)
    picker.range = [['A', 'B'], ['Alpha', 'Alpha 2']]
    confirm(picker)
    expect(picker.formControlValue).toEqual([0, 0])
  })

  it('treats an in-place mutation of the value array as a new value', () => {
    const picker = mount([['A', 'B'], ['Beta', 'Beta 2']], [1, 0])
    const arr = [1, 0]
    picker.value = arr
    picker.addEventListener('columnchange', (event: any) => {
      if (event.detail.column === 0) {
        arr[1] = 1
        picker.value = arr
      }
    })
    const change = vi.fn()
    picker.addEventListener('change', change)
    picker.formActivate()
    pick(picker, 0, 0)
    confirm(picker)
    expect(change.mock.calls[0]?.[0].detail.value).toEqual([1, 1])
  })

  it('keeps the confirmed value after reopen and cancel', () => {
    const picker = mount([['A', 'B'], ['Beta', 'Beta 2']], [1, 0])
    picker.addEventListener('columnchange', (event: any) => {
      if (event.detail.column === 0) {
        picker.range = [['A', 'B'], ['Alpha', 'Alpha 2']]
      }
    })
    picker.formActivate()
    pick(picker, 0, 0)
    pick(picker, 1, 1)
    confirm(picker)
    picker.formActivate()
    pick(picker, 0, 1)
    cancel(picker)
    expect(picker.formControlValue).toEqual([0, 1])
  })
})
