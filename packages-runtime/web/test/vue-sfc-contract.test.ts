import type { VueTransformResult } from 'wevu/compiler'
import type { ModuleMeta } from '../src/plugin/types'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createEmptyScanState } from '../src/plugin/state'
import {
  compileWebVueSfc,
  ensureWebVueSfcResult,
  generateWebVueSfcStyle,
  generateWebVueSfcTemplate,
  resolveWebVueSfcStyleLanguage,
  transformWebVueSfcScript,
} from '../src/plugin/vueSfc'

async function writeFixtureFile(pathname: string, content: string) {
  await mkdir(dirname(pathname), { recursive: true })
  await writeFile(pathname, content)
}

function createMeta(kind: ModuleMeta['kind'], filename: string): ModuleMeta {
  return {
    kind,
    id: kind === 'app' ? 'app' : 'pages/index/index',
    scriptPath: filename,
    sourceType: 'vue-sfc',
  }
}

describe('web Vue SFC contracts', () => {
  it('registers an app SFC with navigation and style metadata without a page template or HMR', async () => {
    const filename = resolve('src/app.vue')
    const result = await transformWebVueSfcScript({
      code: 'createApp({})',
      filename,
      meta: { ...createMeta('app', filename), navigationBar: { title: 'Application' } },
      runtimeModuleId: 'virtual:runtime',
      styleLanguage: 'css',
      enableHmr: false,
      hmrAcceptCode: 'acceptApplication()',
    })

    expect(result.code).toContain('registerWebWevuApp')
    expect(result.code).toMatch(/navigationBar:\s*\{\s*"?title"?:\s*"Application"/)
    expect(result.code).toContain('app.vue.css?weapp-web-sfc-style&inline')
    expect(result.code).not.toContain('weapp-web-sfc-template')
    expect(result.code).not.toContain('acceptApplication()')
  })

  it('rejects a missing component registration factory', async () => {
    await expect(transformWebVueSfcScript({
      code: 'export const missing = true',
      filename: '/src/missing.vue',
      meta: createMeta('component', '/src/missing.vue'),
      runtimeModuleId: 'virtual:runtime',
      styleLanguage: 'css',
      enableHmr: true,
    })).rejects.toThrow('createWevuComponent')
  })

  it('validates style languages and generates empty style fallbacks', () => {
    expect(resolveWebVueSfcStyleLanguage({} as VueTransformResult, '/src/plain.vue')).toBe('css')
    expect(resolveWebVueSfcStyleLanguage({
      meta: { styleBlocks: [{ lang: ' SCSS ' }] },
    } as VueTransformResult, '/src/scss.vue')).toBe('SCSS')
    expect(() => resolveWebVueSfcStyleLanguage({
      meta: { styleBlocks: [{ lang: '?bad' }] },
    } as VueTransformResult, '/src/invalid.vue')).toThrow('样式语言无效')
    expect(generateWebVueSfcStyle({} as VueTransformResult)).toBe('')
    expect(generateWebVueSfcStyle({ style: '.page {}' } as VueTransformResult)).toBe('.page {}')
  })

  it('generates templates with WXS and empty template fallbacks', async () => {
    const root = await mkdtemp(join(tmpdir(), 'weapp-web-sfc-template-'))
    const filename = join(root, 'src/pages/index/index.vue')
    await writeFixtureFile(join(root, 'src/pages/index/tools.wxs'), 'module.exports = { ready: true }')
    const compiled = generateWebVueSfcTemplate({
      template: '<wxs module="tools" src="./tools.wxs" /><view>{{tools.ready}}</view>',
    } as VueTransformResult, createMeta('page', filename), filename, join(root, 'src'))
    expect(compiled.code).toContain('tools.wxs')

    const empty = generateWebVueSfcTemplate(
      {} as VueTransformResult,
      createMeta('component', '/src/components/empty.vue'),
      '/src/components/empty.vue',
      '/src',
    )
    expect(empty.code).toContain('export default render')
  })

  it('uses cached results and reads uncached SFC source from disk', async () => {
    const root = await mkdtemp(join(tmpdir(), 'weapp-web-sfc-cache-'))
    const filename = join(root, 'src/pages/index.vue')
    const source = '<template><view>disk</view></template>'
    await writeFixtureFile(filename, source)
    const state = createEmptyScanState()
    const meta = createMeta('page', filename)

    const compiled = await ensureWebVueSfcResult({ filename, meta, srcRoot: join(root, 'src'), state })
    expect(compiled.template).toContain('disk')
    expect(await ensureWebVueSfcResult({ filename, meta, srcRoot: join(root, 'src'), state })).toBe(compiled)
  })

  it('shares a compiled snapshot between Windows and POSIX path spellings', async () => {
    const filename = 'C:\\project\\src\\pages\\index.vue'
    const state = createEmptyScanState()
    const meta = createMeta('page', filename)
    await compileWebVueSfc({
      filename,
      meta,
      srcRoot: 'C:/project/src',
      state,
      source: '<template><view>published snapshot</view></template>',
    })

    const cached = await ensureWebVueSfcResult({
      filename: 'C:/project/src/pages/index.vue',
      meta,
      srcRoot: 'C:/project/src',
      state,
      source: '<template><view>unpublished replacement</view></template>',
    })
    expect(cached.template).toContain('published snapshot')
    expect(cached.template).not.toContain('unpublished replacement')
  })

  it('resolves alias, relative and root SFC src dependencies', async () => {
    const root = await mkdtemp(join(tmpdir(), 'weapp-web-sfc-src-'))
    const srcRoot = join(root, 'src')
    const filename = join(srcRoot, 'pages/index/index.vue')
    await writeFixtureFile(join(srcRoot, 'shared/alias.wxml'), '<view>alias</view>')
    await writeFixtureFile(join(srcRoot, 'pages/index/relative.wxml'), '<view>relative</view>')
    await writeFixtureFile(join(srcRoot, 'shared/root.wxml'), '<view>root</view>')

    for (const request of ['@/shared/alias.wxml', './relative.wxml', '/shared/root.wxml']) {
      const state = createEmptyScanState()
      const result = await compileWebVueSfc({
        source: `<template src="${request}"></template>`,
        filename,
        meta: createMeta('page', filename),
        srcRoot,
        state,
      })
      expect(result.template).toContain('<view>')
      expect(state.templatePathSet.size).toBe(1)
    }
  })

  it('maps aliased package exports to their SFC without registering script exports', async () => {
    const root = await mkdtemp(join(tmpdir(), 'weapp-web-named-sfc-'))
    const srcRoot = join(root, 'src')
    const filename = join(srcRoot, 'pages/index.vue')
    const pkg = join(root, 'node_modules/demo-ui')
    const entry = join(pkg, 'index.mjs')
    const card = join(pkg, 'card.vue')
    await writeFixtureFile(card, '<template><view>card</view></template>')
    const state = createEmptyScanState()
    state.resolveComponentExport = async (file, name) => file === entry && name === 'Card' ? card : entry
    const result = await compileWebVueSfc({
      source: `<script setup>
import { Card as StatusCard, Button } from 'demo-ui'
</script>
<template><StatusCard /><Button /></template>`,
      filename,
      meta: createMeta('page', filename),
      srcRoot,
      state,
      resolveId: async request => request === 'demo-ui' ? entry : undefined,
    })
    expect(JSON.parse(result.config!).usingComponents).toEqual({ 'status-card': '../../node_modules/demo-ui/card.vue' })
  })

  it('handles unresolved local and bare auto-using component imports', async () => {
    const root = await mkdtemp(join(tmpdir(), 'weapp-web-sfc-auto-using-'))
    const srcRoot = join(root, 'src')
    const filename = join(srcRoot, 'pages/index.vue')
    const resolveId = vi.fn(async () => undefined)
    const result = await compileWebVueSfc({
      source: `
<script setup>
import MissingLocal from './missing.vue'
import MissingPackage from 'missing-package'
</script>
<template><missing-local /><missing-package /></template>
      `.trim(),
      filename,
      meta: createMeta('page', filename),
      srcRoot,
      state: createEmptyScanState(),
      resolveId,
    })
    expect(result.template).toContain('missing-local')
  })

  it('resolves alias, root and native auto-using component imports', async () => {
    const root = await mkdtemp(join(tmpdir(), 'weapp-web-sfc-auto-using-resolved-'))
    const srcRoot = join(root, 'src')
    const filename = join(srcRoot, 'pages/index.vue')
    await writeFixtureFile(join(srcRoot, 'components/alias.vue'), '<template><view>alias</view></template>')
    await writeFixtureFile(join(srcRoot, 'components/root.js'), 'Component({})')

    const result = await compileWebVueSfc({
      source: `
<script setup>
import AliasCard from '@/components/alias.vue'
import RootCard from '/components/root'
</script>
<template><alias-card /><root-card /></template>
      `.trim(),
      filename,
      meta: createMeta('page', filename),
      srcRoot,
      state: createEmptyScanState(),
    })

    expect(result.template).toContain('alias-card')
    expect(result.template).toContain('root-card')
  })
})
