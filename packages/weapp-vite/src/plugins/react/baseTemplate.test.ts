import type { Element } from 'glass-easel'
import { Component, ComponentSpace, EmptyBackendContext } from 'glass-easel'
import { wxml } from 'glass-easel-template-compiler'
import { expect, it } from 'vitest'
import { baseTemplate } from './baseTemplate'

interface TreeNode {
  nn: string
  sid: string
  cn?: TreeNode[]
  p?: { id: string }
  v?: string
}

function nestInViews(node: TreeNode, count: number) {
  for (let index = 0; index < count; index++) {
    node = { nn: 'view', sid: `${node.sid}-view`, cn: [node] }
  }
  return node
}

function renderedText(element: Element): string[] {
  return element.childNodes.flatMap((node) => {
    const text = node.asTextNode()?.textContent.trim()
    if (text) {
      return [text]
    }
    const child = node.asElement()
    return child ? renderedText(child) : []
  })
}

it('renders diagnostics only where the dynamic base template omits content', () => {
  const space = new ComponentSpace()
  const emptyLeaf = { nn: 'text', sid: 'empty', p: { id: 'empty' } }
  const deepestText = { nn: 'text', sid: 'deepest', cn: [{ nn: '#text', sid: 'deepest-content', v: 'Deepest visible text' }] }
  const image = { nn: 'image', sid: 'image', p: { id: 'image' }, cn: [{ nn: '#text', sid: 'image-child', v: 'Unreachable image child' }] }
  const input = { nn: 'input', sid: 'input', p: { id: 'input' } }
  const page = space.define('page').definition({
    data: { root: { cn: [nestInViews(emptyLeaf, 4), nestInViews(deepestText, 3), image, input] } },
    template: wxml(`${baseTemplate}<template is="react_root" data="{{root:root}}" />`),
  }).registerComponent()
  const instance = Component.createWithContext('page', page, new EmptyBackendContext())
  const root = instance.getShadowRoot()!

  expect(root.getElementById('empty')).not.toBeNull()
  expect(root.getElementById('input')).not.toBeNull()
  expect(renderedText(root)).toEqual(['Deepest visible text', '[React] Unsupported host: image'])

  instance.setData({
    'root.cn[0].cn[0].cn[0].cn[0].cn[0].cn': [{ nn: '#text', sid: 'over-limit', v: 'Unreachable text' }],
    'root.cn[3].cn': [{ nn: '#text', sid: 'input-child', v: 'Unreachable input child' }],
  })
  const visibleDiagnostics = [
    '[React] Children omitted: maximum template depth (4)',
    'Deepest visible text',
    '[React] Unsupported host: image',
    '[React] Children omitted: input does not render children',
  ]
  expect(renderedText(root)).toEqual(visibleDiagnostics)

  const visibilityPaths = [
    'root.cn[0].cn[0].cn[0].cn[0].cn[0].p.hidden',
    'root.cn[2].p.hidden',
    'root.cn[3].p.hidden',
  ]
  instance.setData(Object.fromEntries(visibilityPaths.map(path => [path, true])))
  expect(renderedText(root)).toEqual(['Deepest visible text'])

  instance.setData(Object.fromEntries(visibilityPaths.map(path => [path, false])))
  expect(renderedText(root)).toEqual(visibleDiagnostics)
})
