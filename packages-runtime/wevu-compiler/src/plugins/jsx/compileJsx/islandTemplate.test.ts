import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { getMiniProgramTemplatePlatform } from '../../vue/compiler/template/platforms'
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

  it('projects only reachable hosts from a conditional TSX factory and its imported slot on all six platforms', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'wevu-island-host-'))
    const entry = path.join(root, 'page.tsx')
    const barrel = path.join(root, 'barrel.ts')
    const helper = path.join(root, 'helper.tsx')
    const body = path.join(root, 'body.tsx')
    const panel = path.join(root, 'Panel.vue')
    try {
      await Promise.all([
        writeFile(entry, `import { build } from './barrel'; ${render('build(this.open, this.pick)')}`),
        writeFile(barrel, `export { make as build } from './helper'`),
        writeFile(helper, `import HeaderPanel from './Panel.vue'
          import { picker } from './body'
          import { unused } from './unused'
          const label = 'Select'
          export const make = (open, pick) => {
            const slots = { heading: () => picker(pick), default: () => <text>body</text> }
            const attrs = { ...open, dataRecordId: 123, onTapCaptureOnce: pick }
            return open
              ? <HeaderPanel title={label} v-slots={slots} />
              : <scroll-view {...attrs} onLongPress={pick}>{label}</scroll-view>
          }
          export const other = () => <camera>{unused()}</camera>`),
        writeFile(body, `export function picker(pick) { return <picker mode="time" onChange={pick} onTap_stop={pick}>pick</picker> }`),
        writeFile(path.join(root, 'unused.tsx'), 'export const unused = () => <video />'),
        writeFile(panel, '<template><slot name="heading" /><slot /></template>'),
      ])
      const source = await readFile(entry, 'utf8')
      const options = {
        autoUsingComponents: {
          resolveUsingComponentPath: async (source: string, importer: string) => (
            source === './Panel.vue' && importer === helper ? { from: '/ui/panel', resolvedId: panel } : undefined
          ),
        },
      }
      for (const [platform, prefix] of [
        ['weapp', 'wx:'],
        ['alipay', 'a:'],
        ['swan', 's-'],
        ['tt', 'tt:'],
        ['jd', 'wx:'],
        ['xhs', 'wx:'],
      ] as const) {
        const page = await compileJsxFile(source, entry, { ...options, template: { platform: getMiniProgramTemplatePlatform(platform) } })
        expect(page.meta?.jsxDependencies).toEqual([barrel, helper, body])
        expect(page.script).toMatch(/build\(this\.open,\s*this\.pick\)/)
        expect(JSON.parse(page.config!).usingComponents['header-panel']).toBe('/ui/panel')
        const template = page.template!
        const scroll = template.match(/<scroll-view [^>]*>/)?.[0]
        expect(scroll).toContain('scroll-y="{{props.scrollY}}"')
        expect(scroll).toContain('data-record-id="{{props.dataRecordId}}"')
        expect(scroll).toContain(platform === 'alipay' ? 'captureTap=' : 'capture-bind:tap=')
        expect(scroll).toContain(platform === 'alipay' ? 'onLongTap=' : 'bindlongpress=')
        const picker = template.match(/<picker [^>]*>/)?.[0]
        expect(picker).toContain('mode="{{props.mode}}"')
        expect(picker).toContain(platform === 'alipay' ? 'onChange=' : 'bindchange=')
        expect(picker).toContain(platform === 'alipay' ? 'catchTap=' : 'catchtap=')
        const content = template.match(/<header-panel [^>]*>(.*?)<\/header-panel>/)?.[1]
        expect(content).toContain(`<block ${prefix}for="{{children}}" ${prefix}key="key">`)
        expect(content).toContain(`<view slot="heading" ${prefix}if="{{item.props.slot=='heading'}}"><template is=`)
        expect(content).toContain(`</view><block ${prefix}else><template is=`)
        expect(template).not.toContain('<camera ')
      }
      const utility = await compileJsxFile(await readFile(helper, 'utf8'), helper, { jsx: { componentEntry: false } })
      expect(utility.script).toMatch(/["']header-panel["']/)
      expect(utility.script).not.toContain('createVNode(HeaderPanel,')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('keeps a shadowed host parameter callable in the utility module', async () => {
    const utility = await compileJsxFile(`import ScopePanel from './ScopePanel.vue'
      export const first = (ScopePanel) => <ScopePanel />
      export const second = () => <ScopePanel />`, filename, { jsx: { componentEntry: false } })
    expect(utility.script).toMatch(/["']scope-panel["']/)
    expect(utility.script?.match(/createVNode\(ScopePanel\b/g)).toHaveLength(1)
  })

  it('limits a closed native tree to reachable branches without shortening opaque islands', async () => {
    const page = await compileJsxFile(render('<button onTapCaptureOnce={this.open}>open</button>'), filename)
    expect(page.template).toContain('capture-bind:tap=')
    expect(page.template).not.toContain('<input ')
    expect(page.template?.match(/<button /g)).toHaveLength(2)
    expect(page.script).toContain('onTapCaptureOnce')
    const spread = await compileJsxFile(render('<scroll-view {...{ scrollY: true }} onTapCaptureOnce={this.open}>open</scroll-view>'), filename)
    expect(spread.template).toContain('scroll-y="{{props.scrollY}}"')
    expect(spread.template).not.toContain('bindtouchmove=')
    const other = await compileJsxFile(render('call(this.a)'), filename)
    expect(other.meta?.jsxDynamicIslands?.[0]?.maxDepth).toBeGreaterThanOrEqual(16)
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
