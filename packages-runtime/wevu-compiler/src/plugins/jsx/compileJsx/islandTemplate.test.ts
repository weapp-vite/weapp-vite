import { describe, expect, it } from 'vitest'
import { compileVueFile } from '../../vue/transform/compileVueFile'
import { compileJsxFile } from '../compileJsxFile'

const filename = '/project/src/pages/demo/index.tsx'
const render = (expression: string) => `export default { render() { return ${expression} } }`

describe('dynamic JSX host projection', () => {
  it('preserves scroll, form, data and button attributes and all three event paths', async () => {
    const page = await compileJsxFile(render(`<scroll-view {...this.scroller} onScrollToUpper={this.load}>
      <button disabled={this.busy} data-record-id={this.id} onTap_stop={this.open} onLongPress={this.edit}>open</button>
      <textarea v-model_trim_number={this.note} onConfirm={this.submit} />
    </scroll-view>`), filename)
    const scroll = page.template?.match(/<scroll-view [^>]*>/)?.[0]
    expect(scroll).toContain('scroll-y="{{props.scrollY}}"')
    expect(scroll).toContain('bindscrolltoupper="__weapp_vite_jsx_island"')
    const button = page.template?.match(/<button [^>]*>/)?.[0]
    expect(button).toContain('disabled="{{props.disabled}}"')
    expect(button).toContain('data-record-id="{{props.dataRecordId}}"')
    expect(button).toContain('bindlongpress=')
    expect(button).toContain('catchtap=')
    expect(button?.match(/data-wv-jsx-handler=/g)).toHaveLength(1)
    expect(page.template?.match(/<textarea [^>]*>/)?.[0]).toMatch(/value="\{\{props\.value\}\}".*bindinput=.*bindconfirm=/)
    expect(page.bindingManifest?.features.model).toBe(true)
  })

  it('renders a native component at the registered tag with a writable model and named children', async () => {
    const page = await compileJsxFile(`import EditPanel from './EditPanel.vue'; ${render('<EditPanel v-model:visible={this.open} title="edit"><text slot="title">title</text></EditPanel>')}`, filename, {
      autoUsingComponents: { resolveUsingComponentPath: async () => '/components/panel/index' },
    })
    expect(JSON.parse(page.config!).usingComponents['edit-panel']).toBe('/components/panel/index')
    const panel = page.template?.match(/<edit-panel [^>]*>/)?.[0]
    expect(panel).toContain('tag==\'edit-panel\'')
    expect(panel).toContain('visible="{{props.visible}}"')
    expect(panel).toContain('bind:update-visible=')
    expect(page.template).toMatch(/<edit-panel [^>]*><block [^>]*><view slot="title"/)
    expect(page.script).toContain('onUpdate:visible')
    expect(page.script).toMatch(/["']edit-panel["']/)
  })

  it.each(['./Panel', './Panel.tsx', '@/ui'])('projects the resolved external host %s instead of invoking its JS module', async (source) => {
    const code = `import Editor from '${source}'; ${render('<Editor v-model:title={this.label} catchCustomTap={this.save} />')}`
    const options = { autoUsingComponents: { resolveUsingComponentPath: async () => ({ from: '/ui/panel', resolvedId: '/src/ui/panel.tsx' }) } }
    for (const page of [await compileJsxFile(code, filename, options), await compileVueFile(`<script lang="tsx">${code}</script>`, '/src/Page.vue', options)]) {
      expect(JSON.parse(page.config!).usingComponents.editor).toBe('/ui/panel')
      expect(page.script).toMatch(/["']editor["']/)
      expect(page.template).toContain('catch:custom-tap=')
      expect(page.template).toContain(`eventModes['customtap']`)
    }
  })

  it('keeps custom directives in slots from resolving against the child scope (#638)', async () => {
    const page = await compileJsxFile(render('<Card>{{ header: () => <text v-tooltip={this.tip}>help</text> }}</Card>'), filename)
    expect(page.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WV1003',
      message: expect.stringContaining('v-tooltip'),
      loc: expect.objectContaining({ start: expect.objectContaining({ line: 1 }) }),
    }))
    expect(page.template).toContain('<view slot="header"')
    expect(page.script).not.toContain('resolveDirective')
    expect(page.script).toContain('help')
  })

  it('keeps row-local captures inside a single map and renders beyond eight nested nodes', async () => {
    const deep = `${'<view>'.repeat(19)}<switch checked={row.ok} onChange={() => this.set(row)} />${'</view>'.repeat(19)}`
    const page = await compileJsxFile(render(`this.rows.map(item => { const row = item.data; return ${deep} })`), filename)
    expect(page.meta?.jsxDynamicIslands?.[0]?.expression).toContain('this.rows.map(')
    expect(page.meta?.jsxDynamicIslands?.[0]?.captures).toEqual(['this'])
    expect(page.template).not.toContain('wx:for="{{rows}}"')
    const layers = new Map([...page.template!.matchAll(/<template name="([^"]+)">([\s\S]*?)(?=<template name=|$)/g)].map(match => [match[1], match[2]]))
    function resolveLayer(name: string | undefined): string {
      const layer = name && layers.get(name)
      if (!layer) {
        throw new Error(`找不到动态节点模板：${name}`)
      }
      return layer
    }
    let layer = resolveLayer('__wv_jsx_node')
    for (let i = 0; i < 20; i++) {
      layer = resolveLayer(layer.match(/<template is="([^"]+)" wx:for=/)?.[1])
    }
    expect(layer).toContain('tag==\'switch\'')
    const leaf = layer.match(/<template wx:if="[^"]+" is="([^"]+)"/)?.[1]
    expect(resolveLayer(leaf)).toContain('<switch ')
    expect(page.template?.match(/<switch [^>]*>/g)).toEqual([expect.stringContaining('checked="{{props.checked}}"')])
  })

  it('retains SFC dependencies and invalidates registered callbacks even with identical DOM', async () => {
    const source = `<script lang="tsx">import { label } from './shared.tsx'; ${render('<view>{label}{call(this.n + 1)}</view>')}</script>`
    const compile = (code: string) => compileVueFile(code, '/project/src/Page.vue', {
      jsx: {
        readFile(path) {
          if (path === '/project/src/shared.tsx') {
            return 'export const label = <text>Shared</text>'
          }
          throw Object.assign(new Error(path), { code: 'ENOENT' })
        },
      },
    })
    const first = await compile(source)
    const second = await compile(source.replace('this.n + 1', 'this.n + 2'))
    expect(first.template).toContain('<text>Shared</text>')
    expect(first.meta?.jsxDependencies).toContain('/project/src/shared.tsx')
    expect(second.template).toEqual(first.template)
    expect(second.meta?.templateRegistrationSignature).not.toBe(first.meta?.templateRegistrationSignature)
  })
})
