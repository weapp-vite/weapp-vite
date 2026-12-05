import { WEAPP_REACT_EVENT_METHOD_NAME } from '@weapp-core/constants'

const MAX_TEMPLATE_DEPTH = 4
type TemplateHost = 'button' | 'input' | 'text' | 'view'

function renderHostAttributes(tag: TemplateHost) {
  const common = 'id="{{i.p.id}}" class="{{i.cl}}" style="{{i.st}}" data-sid="{{i.sid}}"'
  if (tag === 'button') {
    return `${common} disabled="{{i.p.disabled}}"`
  }
  if (tag === 'input') {
    return `${common} value="{{i.p.value}}" type="{{i.p.type}}" checked="{{i.p.checked}}" disabled="{{i.p.disabled}}" placeholder="{{i.p.placeholder}}" bindinput="${WEAPP_REACT_EVENT_METHOD_NAME}" bindchange="${WEAPP_REACT_EVENT_METHOD_NAME}"`
  }
  return `${common} hidden="{{i.p.hidden}}"`
}

function renderOmittedChildren(reason: string) {
  return `<text wx:if="{{!i.p.hidden && i.cn && i.cn.length}}">[React] Children omitted: ${reason}</text>`
}

function renderHost(tag: TemplateHost, depth: number) {
  // Each top-level host delegates taps for its subtree; React owns both synthetic phases.
  const tap = depth === 0 ? ` bind:tap="${WEAPP_REACT_EVENT_METHOD_NAME}"` : ''
  const attributes = renderHostAttributes(tag) + tap
  const condition = `wx:elif="{{i.nn === '${tag}'}}"`
  if (tag === 'input') {
    return [
      `  <block ${condition}>`,
      `    <input ${attributes} />`,
      `    ${renderOmittedChildren('input does not render children')}`,
      '  </block>',
    ].join('\n')
  }
  return [
    `  <${tag} ${condition} ${attributes}>`,
    ...(depth === MAX_TEMPLATE_DEPTH
      ? [`    ${renderOmittedChildren(`maximum template depth (${MAX_TEMPLATE_DEPTH})`)}`]
      : [
          '    <block wx:for="{{i.cn}}" wx:key="sid" wx:for-item="child">',
          `      <template is="react_node_${depth + 1}" data="{{i:child}}" />`,
          '    </block>',
        ]),
    `  </${tag}>`,
  ].join('\n')
}

function renderNodeTemplate(depth: number) {
  return [
    `<template name="react_node_${depth}">`,
    '  <block wx:if="{{i.nn === \'#text\'}}">{{i.v}}</block>',
    renderHost('view', depth),
    renderHost('text', depth),
    renderHost('button', depth),
    renderHost('input', depth),
    '  <text wx:elif="{{!i.p.hidden}}">[React] Unsupported host: {{i.nn}}</text>',
    '</template>',
  ].join('\n')
}

export const baseTemplate = [
  '<template name="react_root">',
  '  <block wx:for="{{root.cn}}" wx:key="sid" wx:for-item="child">',
  '    <template is="react_node_0" data="{{i:child}}" />',
  '  </block>',
  '</template>',
  '',
  ...Array.from({ length: MAX_TEMPLATE_DEPTH + 1 }, (_, depth) => renderNodeTemplate(depth)),
  '',
].join('\n')
