import { describe, expect, it } from 'vitest'
import {
  createTemplateRenderState,
  isTemplateDefinition,
  resolveTemplateCall,
  resolveTemplateData,
} from './templateRuntime'

describe('template runtime', () => {
  const definition = {
    type: 'tag',
    name: 'template',
    attribs: { name: 'card' },
    children: [],
  }

  it('collects definitions and resolves static and dynamic template names', () => {
    const root = {
      type: 'tag',
      name: 'page',
      children: [definition],
    }
    const state = createTemplateRenderState(root)

    expect(state.definitions.get('card')).toBe(definition)
    expect(isTemplateDefinition(definition)).toBe(true)
    expect(resolveTemplateCall({
      type: 'tag',
      name: 'template',
      attribs: { is: 'card' },
    }, {})).toBe('card')
    expect(resolveTemplateCall({
      type: 'tag',
      name: 'template',
      attribs: { is: '{{templateName}}' },
    }, { templateName: 'card' })).toBe('card')
  })

  it('passes all shorthand fields regardless of the last field type and respects explicit grouping', () => {
    const props = { id: 'amount' }
    const events = { input: 'i0:1' }
    const read = (data: string) => resolveTemplateData({ attribs: { data } }, { tag: 'input', props, events })
    expect(read('{{tag,props,events}}')).toEqual({ tag: 'input', props, events })
    expect(read('{{props,tag}}')).toEqual({ props, tag: 'input' })
    expect(read('{{(props,events)}}')).toBe(events)
    expect(read('{{props, ...events}}')).toEqual({ props, input: 'i0:1' })
  })

  it('resolves WXML template data object syntax and direct object values', () => {
    const item = { label: 'ready' }

    expect(resolveTemplateData({
      type: 'tag',
      name: 'template',
      attribs: { data: '{{node:item,islandId:id}}' },
    }, { id: 'i0', item })).toEqual({
      islandId: 'i0',
      node: item,
    })
    expect(resolveTemplateData({
      type: 'tag',
      name: 'template',
      attribs: { data: '{{item}}' },
    }, { item })).toBe(item)
  })
})
