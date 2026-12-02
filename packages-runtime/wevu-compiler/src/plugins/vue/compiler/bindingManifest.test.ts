import type { CompilerPageLayoutPlan, WevuBindingManifestV1 } from '../../../index'
import { WEVU_BINDING_MANIFEST_KEY, WEVU_CSS_VARS_STYLE_KEY, WEVU_SLOT_NAMES_PROP, WEVU_SLOT_OWNER_ID_KEY } from '@weapp-core/constants'
import { describe, expect, it } from 'vitest'
import { createRuntimeBindingManifest } from '../../../bindingManifest'
import { compileVueFile } from '../transform/compileVueFile'
import { remapJsxBindingManifestLocations } from '../transform/compileVueFile/bindingManifestLocations'
import { applyCompilerTemplateWrappers } from '../transform/compileVueFile/pageLayout'
import { resolveBindingManifestPickKeys } from '../transform/transformScript/rewrite/bindingManifest'
import { compileVueTemplateToWxml } from './template'
import { createBindingManifest } from './template/bindingManifest'
import { alipayPlatform, ttPlatform, wechatPlatform } from './template/platforms'

describe('binding manifest', () => {
  it('keeps nested slot-only owner data in generated setData picks', async () => {
    const result = await compileVueFile(`<script setup>
const selected = ['a']
const unused = 'not rendered'
</script><template><Provider><Cell><Leaf :value="selected" /></Cell></Provider></template>`, '/src/components/slot-owner.vue', {
      autoSetDataPick: true,
      template: {
        scopedSlotsCompiler: 'augmented',
        wevuComponentTags: ['Provider', 'Cell', 'Leaf'],
      },
    })

    const keys = resolveBindingManifestPickKeys(result.bindingManifest!, true)
    expect(keys).toContain('selected')
    expect(keys).not.toContain('unused')
    expect(result.script).toMatch(/pick:\s*\[[^\]]*"selected"/)
  })

  it('disables automatic picks when slot owner dependencies are dynamic', () => {
    const result = compileVueTemplateToWxml(
      '<Provider><Cell :value="records[selected]" /></Provider>',
      '/src/components/slot-owner.vue',
      { scopedSlotsCompiler: 'augmented', wevuComponentTags: ['Provider', 'Cell'] },
    )

    expect(resolveBindingManifestPickKeys(result.bindingManifest, true)).toEqual([])
  })

  it('reports why automatic picks are unavailable for a page with dynamic scoped-slot owner access', async () => {
    const result = await compileVueFile(`<script setup>
const count = 1
</script><template>
  <view>{{ count }}</view>
  <Provider>
    <template #action="{ selected }">
      <view>{{ __wvOwner[selected] }}</view>
    </template>
  </Provider>
</template>`, '/src/pages/goal/index.vue', {
      isPage: true,
      autoSetDataPick: true,
      template: { scopedSlotsCompiler: 'augmented', wevuComponentTags: ['Provider'] },
    })

    expect(result.script).not.toMatch(/pick:\s*\[/)
    expect(result.diagnostics ?? []).toContainEqual(expect.objectContaining({
      severity: 'warning',
      filename: '/src/pages/goal/index.vue',
      source: 'template',
      message: expect.stringContaining('owner 依赖没有静态属性路径'),
    }))
  })

  it('collects stable Vue bindings with paths, modes and source locations', () => {
    const result = compileVueTemplateToWxml(
      '<view v-if="visible">{{ user.name }}{{ table[column] }}</view>',
      '/src/pages/index.vue',
    )

    expect(result.bindingManifest).toMatchObject({
      version: 1,
      sourceFile: '/src/pages/index.vue',
    })
    expect(result.bindingManifest.bindings.map(binding => binding.id)).toEqual(['b0', 'b1', 'b2', 'b3'])
    expect(result.bindingManifest.bindings).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'text', outputPath: 'user.name', updateMode: 'exact-path' }),
      expect.objectContaining({ kind: 'text', outputPath: 'table', updateMode: 'top-level' }),
      expect.objectContaining({ kind: 'text', outputPath: 'column', updateMode: 'exact-path' }),
      expect.objectContaining({ kind: 'if', outputPath: 'visible', updateMode: 'exact-path' }),
    ]))
    expect(result.bindingManifest.bindings.every(binding => binding.sourceLocation?.start.line === 1)).toBe(true)
    const tableBinding = result.bindingManifest.bindings.find(binding => binding.outputPath === 'table')
    expect(tableBinding?.dependencies).toEqual([{
      root: 'table',
      updateMode: 'top-level',
    }])
    expect(tableBinding?.scopes).toEqual([{ kind: 'root', depth: 0 }])
  })

  it('marks opaque calls as materialized snapshot fallbacks', () => {
    const result = compileVueTemplateToWxml(
      '<view>{{ format(user.name) }}</view>',
      '/src/pages/call.vue',
    )

    expect(result.bindingManifest.bindings).toContainEqual(expect.objectContaining({
      kind: 'text',
      outputPath: '__wv_bind_0',
      sourceRoots: ['format', 'user'],
      sourcePaths: ['format', 'user.name'],
      updateMode: 'snapshot-fallback',
    }))
    const binding = result.bindingManifest.bindings.find(item => item.outputPath === '__wv_bind_0')
    expect(binding?.dependencies).toEqual([
      { root: 'format', path: 'format', updateMode: 'snapshot-fallback' },
      { root: 'user', path: 'user.name', updateMode: 'snapshot-fallback' },
    ])
  })

  it('tracks native loop scope and scoped-slot owner attributes', () => {
    const result = compileVueTemplateToWxml(
      `<view wx:for="{{ list }}" wx:for-item="row">{{ row.label }}</view><SlotCell __wvSlotOwnerId="{{__wvOwnerId || ''}}" />`,
      '/src/pages/native-bindings.vue',
    )

    expect(result.bindingManifest.bindings).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'for', outputPath: 'list' }),
      expect.objectContaining({ kind: 'text', outputPath: 'list' }),
      expect.objectContaining({ kind: 'component-prop', outputPath: '__wvOwnerId' }),
    ]))
    expect(result.bindingManifest.bindings.some(binding => binding.sourceRoots.includes('row'))).toBe(false)
    const loopBinding = result.bindingManifest.bindings.find((binding) => {
      return binding.kind === 'text' && binding.outputPath === 'list'
    })
    expect(loopBinding?.scopes).toEqual([
      { kind: 'root', depth: 0 },
      { kind: 'for', depth: 1, locals: ['row', 'index'] },
    ])
    expect(result.bindingManifest.features.scopedSlots).toBe(true)
  })

  it('keeps static bracket paths in automatic pick roots', () => {
    const result = compileVueTemplateToWxml(
      '<view v-for="row in sections[0].rows">{{ row.title }}</view>',
      '/src/pages/static-bracket.vue',
    )
    const loopBinding = result.bindingManifest.bindings.find(binding => binding.kind === 'for')

    expect(loopBinding).toMatchObject({
      outputPath: 'sections.0.rows',
      sourceRoots: ['sections'],
      sourcePaths: ['sections.0.rows'],
      updateMode: 'exact-path',
    })
    expect(resolveBindingManifestPickKeys(result.bindingManifest, true)).toContain('sections')
  })

  it('marks declarative layout hosts in manifest features', () => {
    const result = compileVueTemplateToWxml(
      '<NativeCard layout-host="main" />',
      '/src/pages/layout-host.vue',
    )

    expect(result.bindingManifest.features.layout).toBe(true)
    expect(result.bindingManifest.features.templateRefs).toBe(true)
  })

  it('compiles app shell bindings before script generation', async () => {
    const result = await compileVueFile(
      '<template><view>{{ title }}</view></template><script setup>const title = "page"</script>',
      '/src/pages/app-shell.vue',
      {
        isPage: true,
        autoSetDataPick: false,
        appShell: {
          importPath: '/app-shell',
          tagName: 'app-shell',
        },
      },
    )

    expect(result.template).toContain('<app-shell __wvSlotOwnerId=')
    expect(result.config).toContain('"/app-shell"')
    expect(result.bindingManifest?.bindings).toContainEqual(expect.objectContaining({
      kind: 'attribute',
      outputPath: WEVU_SLOT_OWNER_ID_KEY,
    }))
    expect(result.script).toContain('setData')
    expect(result.script).toContain(WEVU_SLOT_OWNER_ID_KEY)
  })

  it('classifies dynamic function props and projected list keys', () => {
    const result = compileVueTemplateToWxml(
      '<HandlerCell :handler="handlers[selected]" /><view v-for="item in items" :key="item.id + suffix">{{ item.name }}</view>',
      '/src/pages/edge-bindings.vue',
      {
        functionPropNames: ['handler'],
      },
    )

    expect(result.bindingManifest.bindings).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'component-prop',
        outputPath: '__wv_bind_0',
        sourceRoots: ['handlers', 'selected'],
        updateMode: 'top-level',
      }),
      expect.objectContaining({
        kind: 'for',
        outputPath: '__wv_bind_1',
        sourceRoots: ['items', 'suffix'],
      }),
    ]))
    const functionPropBinding = result.bindingManifest.bindings.find((binding) => {
      return binding.kind === 'component-prop' && binding.outputPath === '__wv_bind_0'
    })
    expect(functionPropBinding?.dependencies).toEqual([
      { root: 'handlers', updateMode: 'top-level' },
      { root: 'selected', path: 'selected', updateMode: 'exact-path' },
    ])
    expect(result.bindingManifest.bindings.some(binding => binding.sourceRoots.includes('item'))).toBe(false)
    expect(result.bindingManifest.features.functionProps).toBe(true)
  })

  it('keeps scoped-slot child bindings in the child manifest and script', () => {
    const result = compileVueTemplateToWxml(
      '<Provider><template #default="{ label }"><text>{{ label }}{{ suffix }}</text></template></Provider>',
      '/src/pages/slots.vue',
      {
        scopedSlotsCompiler: 'augmented',
        scopedSlotsRequireProps: false,
        wevuComponentTags: ['Provider'],
      },
    )

    const child = result.scopedSlotComponents?.[0]
    expect(result.bindingManifest.features.scopedSlots).toBe(true)
    expect(result.bindingManifest.bindings.some(binding => binding.sourcePaths?.includes('__wvSlotPropsData.label'))).toBe(false)
    expect(child?.bindingManifest.bindings).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'text', sourcePaths: ['__wvSlotPropsData.label'] }),
    ]))
    const slotPropsBinding = child?.bindingManifest.bindings.find(binding => binding.sourcePaths?.includes('__wvSlotPropsData.label'))
    const slotOwnerBinding = child?.bindingManifest.bindings.find(binding => binding.sourcePaths?.includes('__wvOwner.suffix'))
    expect(slotPropsBinding?.scopes).toEqual([
      { kind: 'root', depth: 0 },
      { kind: 'slot-props', depth: 1 },
    ])
    expect(slotOwnerBinding?.scopes).toEqual([
      { kind: 'root', depth: 0 },
      { kind: 'slot-owner', depth: 1 },
    ])
    expect(child?.script).toContain('__wevuBindingManifest')
    expect(child?.script).not.toContain('"kind"')
    expect(child?.script).not.toContain('"dependencies"')
    expect(child?.script).not.toContain('"scopes"')
    expect(child?.script).not.toContain('"sourceLocation"')
  })

  it('remaps scoped-slot runtime manifests after SFC source ownership changes', async () => {
    const source = `<script setup>
const suffix = '!'
</script>
<template>
  <Provider>
    <template #default="{ label }"><text>{{ label }}{{ suffix }}</text></template>
  </Provider>
</template>`
    const result = await compileVueFile(source, '/project/src/pages/scoped-remap.vue', {
      bindingManifestSourceFile: 'src/pages/scoped-remap.vue',
      runtimeBindingManifest: 'diagnostic',
      template: {
        scopedSlotsCompiler: 'augmented',
        scopedSlotsRequireProps: false,
        wevuComponentTags: ['Provider'],
      },
    })
    const child = result.scopedSlotComponents?.[0]

    expect(child?.bindingManifest.sourceFile).toBe('src/pages/scoped-remap.vue')
    expect(child?.bindingManifest.bindings[0]?.sourceLocation?.start.line).toBe(6)
    expect(child?.script).toContain('"sourceFile":"src/pages/scoped-remap.vue"')
    expect(child?.script).toContain('"line":6')
    expect(child?.script).not.toContain('"sourceFile":"/project/src/pages/scoped-remap.vue"')
  })

  it('projects the complete compiler IR to compact runtime metadata', async () => {
    const source = '<template><view>{{ user.name }}</view></template><script setup>const user = { name: "Ada" }</script>'
    const result = await compileVueFile(source, '/src/pages/runtime-manifest.vue', {
      bindingManifestSourceFile: 'src/pages/runtime-manifest.vue',
    })
    const manifest = result.bindingManifest!
    const compact = createRuntimeBindingManifest(manifest)
    const diagnostic = createRuntimeBindingManifest(manifest, 'diagnostic')

    expect(compact).toEqual({
      version: 1,
      sourceFile: 'src/pages/runtime-manifest.vue',
      bindings: [{
        id: 'b0',
        outputPath: 'user.name',
      }],
    })
    expect(diagnostic.bindings[0]).toHaveProperty('sourceLocation')
    expect(result.script).not.toContain('dependencies:')
    expect(result.script).not.toContain('scopes:')
    expect(result.script).not.toContain('sourceLocation:')

    const diagnosticResult = await compileVueFile(source, '/src/pages/runtime-manifest.vue', {
      bindingManifestSourceFile: 'src/pages/runtime-manifest.vue',
      runtimeBindingManifest: 'diagnostic',
    })
    expect(diagnosticResult.script).toContain('sourceLocation:')
    expect(diagnosticResult.script).not.toContain('dependencies:')
    expect(diagnosticResult.script).not.toContain('scopes:')
  })

  it('keeps more than 200 automatic bindings inside the scoped-slot child manifest', () => {
    const children = Array.from({ length: 201 }, (_, index) => `<text>{{ format(label + ${index}) }}</text>`).join('')
    const result = compileVueTemplateToWxml(
      `<Provider><template #default="{ label }">${children}</template></Provider>`,
      '/src/pages/large-slot.vue',
      {
        scopedSlotsCompiler: 'augmented',
        scopedSlotsRequireProps: false,
        wevuComponentTags: ['Provider'],
      },
    )

    const parentAutoBindings = result.bindingManifest.bindings.filter(binding => binding.outputPath.startsWith('__wv_bind_'))
    const childAutoBindings = result.scopedSlotComponents?.[0]?.bindingManifest.bindings
      .filter(binding => binding.outputPath.startsWith('__wv_bind_')) ?? []

    expect(parentAutoBindings).toEqual([])
    expect(childAutoBindings).toHaveLength(201)
    expect(childAutoBindings.at(-1)?.outputPath).toBe('__wv_bind_200')
  })

  it('disables automatic pick when manifest collection is incomplete', () => {
    const externallyConstructedManifest: WevuBindingManifestV1 = {
      version: 1,
      sourceFile: 'src/pages/external.vue',
      bindings: [{
        id: 'b0',
        kind: 'text',
        outputPath: 'title',
        sourceRoots: ['title'],
        sourcePaths: ['title'],
        dependencies: [{ root: 'title', path: 'title', updateMode: 'exact-path' }],
        scopes: [{ kind: 'root', depth: 0 }],
        updateMode: 'exact-path',
      }],
      features: {},
    }
    expect(resolveBindingManifestPickKeys(externallyConstructedManifest, true)).toEqual([])

    const wildcardManifest = createBindingManifest('src/pages/fallback.vue')
    wildcardManifest.bindings.push({
      id: 'b0',
      kind: 'text',
      outputPath: '*',
      sourceRoots: [],
      dependencies: [],
      scopes: [{ kind: 'root', depth: 0 }],
      updateMode: 'snapshot-fallback',
    })
    expect(resolveBindingManifestPickKeys(wildcardManifest, true)).toEqual([])
  })

  it('rejects failed template compilation instead of publishing fallback binding data', async () => {
    const failingPlatform = {
      ...wechatPlatform,
      wrapIf() {
        throw new Error('synthetic template failure')
      },
    }
    await expect(compileVueFile(
      '<template><view v-if="ready">{{ ready }}</view></template><script setup>const ready = true</script>',
      '/src/pages/fallback.vue',
      {
        autoSetDataPick: true,
        template: { platform: failingPlatform },
      },
    )).rejects.toMatchObject({
      code: 'WV2002',
      severity: 'error',
      source: 'template',
      filename: '/src/pages/fallback.vue',
    })
  })

  it('records every compiler-generated mustache dependency before automatic pick', async () => {
    const result = await compileVueFile(`<script setup>
const definitionName = 'issue930Card'
const templateName = 'issue930Card'
const templateData = { label: 'ready' }
const records = { primary: { label: 'primary' } }
const selected = 'primary'
const modelValue = 'model'
const themeColor = 'red'
</script>
<template>
  <view v-probe="records[selected].label" />
  <BindingProbe v-model.trim="modelValue" />
  <template name="{{ definitionName }}"><text>{{ label }}</text></template>
  <template is="{{ templateName }}" data="{{ templateData }}" />
</template>
<style>.root { color: v-bind(themeColor); }</style>`, '/src/pages/complete.vue', {
      autoSetDataPick: true,
    })
    const manifest = result.bindingManifest!
    const bindings = manifest.bindings
    const pickKeys = resolveBindingManifestPickKeys(manifest, true)

    expect(bindings).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'style', sourceRoots: [WEVU_CSS_VARS_STYLE_KEY] }),
      expect.objectContaining({ kind: 'attribute', outputPath: 'records', updateMode: 'top-level' }),
      expect.objectContaining({ kind: 'attribute', outputPath: 'selected', updateMode: 'exact-path' }),
      expect.objectContaining({ kind: 'component-prop', outputPath: expect.stringMatching(/^__wv_bind_\d+$/), sourceRoots: [] }),
      expect.objectContaining({ kind: 'attribute', outputPath: 'definitionName' }),
      expect.objectContaining({ kind: 'attribute', outputPath: 'templateName' }),
      expect.objectContaining({ kind: 'attribute', outputPath: 'templateData' }),
    ]))
    const cssVarsBinding = bindings.find(binding => binding.sourceRoots.includes(WEVU_CSS_VARS_STYLE_KEY))
    const modifierBinding = bindings.find((binding) => {
      return binding.kind === 'component-prop'
        && binding.outputPath.startsWith('__wv_bind_')
        && binding.sourceRoots.length === 0
    })
    expect(cssVarsBinding?.outputPath).toMatch(/^__wv_style_\d+$/)
    expect(pickKeys).toEqual(expect.arrayContaining([
      cssVarsBinding!.outputPath,
      modifierBinding!.outputPath,
      'definitionName',
      'records',
      'selected',
      'templateData',
      'templateName',
    ]))
    expect(result.script).toContain('setData')
  })

  it.each([
    ['wechat', wechatPlatform],
    ['alipay', alipayPlatform],
    ['tt', ttPlatform],
  ])('keeps all generated mustache variants authoritative on %s', (_name, platform) => {
    const result = compileVueTemplateToWxml(`
<view v-probe="records[selected].label" />
<BindingProbe v-model.trim="modelValue" />
<template name="{{ definitionName }}"><text /></template>
<template is="{{templateName}}" data="{{...templateData}}" />
    `.trim(), '/src/pages/platform.vue', {
      cssVars: true,
      platform,
    })
    const pickKeys = resolveBindingManifestPickKeys(result.bindingManifest, true)

    expect(result.bindingManifest.bindings).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'style', sourceRoots: [WEVU_CSS_VARS_STYLE_KEY] }),
      expect.objectContaining({ kind: 'attribute', outputPath: 'records', updateMode: 'top-level' }),
      expect.objectContaining({ kind: 'attribute', outputPath: 'selected' }),
      expect.objectContaining({ kind: 'component-prop', outputPath: expect.stringMatching(/^__wv_bind_\d+$/) }),
      expect.objectContaining({ kind: 'attribute', outputPath: 'definitionName' }),
      expect.objectContaining({ kind: 'attribute', outputPath: 'templateName' }),
      expect.objectContaining({ kind: 'attribute', outputPath: 'templateData' }),
    ]))
    expect(pickKeys).toEqual(expect.arrayContaining([
      'definitionName',
      'records',
      'selected',
      'templateData',
      'templateName',
    ]))
  })

  it('declares slot host properties without retaining scoped-slot runtime', async () => {
    const result = await compileVueFile(
      '<template><slot><text>fallback</text></slot></template>',
      '/src/components/SlotHost.vue',
    )

    expect(result.bindingManifest?.features.scopedSlots).toBeUndefined()
    expect(result.script).toContain('properties')
    expect(result.script).toContain(WEVU_SLOT_NAMES_PROP)
    expect(result.script).not.toContain('setData')
  })

  it('keeps app options outside component manifest and pick injection', async () => {
    const result = await compileVueFile(
      '<template><view><slot /></view></template><script setup>const privateState = true</script>',
      '/src/app.vue',
      {
        isApp: true,
        autoSetDataPick: true,
      },
    )

    expect(result.bindingManifest?.features.scopedSlots).toBeUndefined()
    expect(result.script).not.toContain(WEVU_BINDING_MANIFEST_KEY)
    expect(result.script).not.toContain('setData')
  })

  it.each(['\n', '\r\n'])('maps SFC JSX binding locations back to the original component with %j line endings', async (lineEnding) => {
    const source = `<script lang="tsx">
const title = 'ready'
export default {
  render() {
    return <view>{title}</view>
  },
}
</script>`.replaceAll('\n', lineEnding)
    const result = await compileVueFile(
      source,
      '/src/components/RenderCard.vue',
      { bindingManifestSourceFile: 'src/components/RenderCard.vue' },
    )
    const binding = result.bindingManifest?.bindings.find(item => item.outputPath === 'title')

    expect(binding?.sourceLocation?.start).toEqual({
      offset: source.lastIndexOf('title'),
      line: 5,
      column: 19,
    })
  })

  it('clears generated JSX locations when source maps are unavailable', () => {
    const manifest: WevuBindingManifestV1 = {
      version: 1,
      sourceFile: 'src/components/Generated.vue',
      bindings: [{
        id: 'b0',
        kind: 'text',
        outputPath: 'title',
        sourceRoots: ['title'],
        sourcePaths: ['title'],
        dependencies: [{ root: 'title', path: 'title', updateMode: 'exact-path' }],
        scopes: [{ kind: 'root', depth: 0 }],
        updateMode: 'exact-path',
        sourceLocation: {
          start: { offset: 20, line: 2, column: 5 },
          end: { offset: 25, line: 2, column: 10 },
        },
      }],
      features: {},
    }

    remapJsxBindingManifestLocations(manifest, undefined, 'const title = true', './render.tsx')

    expect(manifest.sourceFile).toBe('./render.tsx')
    expect(manifest.bindings[0]?.sourceLocation).toBeUndefined()

    manifest.bindings[0]!.sourceFile = 'src/shared/render.tsx'
    manifest.bindings[0]!.sourceLocation = {
      start: { offset: 20, line: 2, column: 5 },
      end: { offset: 25, line: 2, column: 10 },
    }
    remapJsxBindingManifestLocations(manifest, undefined, undefined)
    expect(manifest.bindings[0]?.sourceLocation?.start.line).toBe(2)

    manifest.bindings[0]!.sourceFile = undefined
    manifest.bindings[0]!.sourceLocation = {
      start: { offset: 20, line: 2, column: 5 },
      end: { offset: 25, line: 2, column: 10 },
    }
    expect(() => remapJsxBindingManifestLocations(manifest, {
      version: 3,
      names: [],
      sources: ['source.vue'],
      sourcesContent: ['x'],
      mappings: [[null]],
    }, 'const title = true')).not.toThrow()
    expect(manifest.bindings[0]?.sourceLocation).toBeUndefined()
  })

  it('uses original source ownership and content while remapping JSX locations', () => {
    const manifest = createBindingManifest('src/pages/Generated.vue')
    manifest.bindings.push({
      id: 'b0',
      kind: 'text',
      outputPath: 'title',
      sourceRoots: ['title'],
      sourcePaths: ['title'],
      dependencies: [{ root: 'title', path: 'title', updateMode: 'exact-path' }],
      scopes: [{ kind: 'root', depth: 0 }],
      updateMode: 'exact-path',
      sourceLocation: {
        start: { offset: 0, line: 1, column: 1 },
        end: { offset: 0, line: 1, column: 1 },
      },
    })

    remapJsxBindingManifestLocations(manifest, {
      version: 3,
      names: [],
      sources: ['shared/render.tsx'],
      sourcesContent: ['first\nconst title = true'],
      mappings: 'AACA',
    }, 'wrong fallback source')

    expect(manifest.bindings[0]).toMatchObject({
      sourceFile: 'shared/render.tsx',
      sourceLocation: {
        start: { offset: 6, line: 2, column: 1 },
        end: { offset: 6, line: 2, column: 1 },
      },
    })
    expect(createRuntimeBindingManifest(manifest).bindings[0]).not.toHaveProperty('sourceFile')
    expect(createRuntimeBindingManifest(manifest, 'diagnostic').bindings[0]).toMatchObject({
      sourceFile: 'shared/render.tsx',
    })
  })

  it('records template-level conditional bindings before pick injection', async () => {
    const result = await compileVueFile(
      '<template><template v-if="visible"><text>{{ title }}</text></template><template v-else-if="pending"><text>{{ subtitle }}</text></template></template><script setup>const visible = true; const pending = false; const title = "ready"; const subtitle = "pending"</script>',
      '/src/pages/template-if.vue',
      { autoSetDataPick: true },
    )

    expect(result.bindingManifest?.bindings).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'if', outputPath: 'visible' }),
      expect.objectContaining({ kind: 'if', outputPath: 'pending' }),
      expect.objectContaining({ kind: 'text', outputPath: 'title' }),
    ]))
    expect(result.script).toContain('"visible"')
    expect(result.script).toContain('"title"')
    expect(result.script).toContain('"pending"')
  })

  it('records dynamic component and slot-owned output paths', async () => {
    const result = await compileVueFile(
      `<template>
  <component :is="kind" :title="title" />
  <slot :name="slotName" :payload="payload"><text>fallback</text></slot>
  <Child :slot-wrapper-class="ownerClass">
    <template #header :slot-wrapper-class="headerClass" :slot-wrapper-style="headerStyle" v-if="showHeader">
      <slot />
    </template>
    <template #footer><slot /></template>
  </Child>
</template>
<script setup>
const kind = 'view'
const title = 'title'
const slotName = 'header'
const payload = { ready: true }
const ownerClass = 'owner'
const headerClass = 'header'
const headerStyle = 'color:red'
const showHeader = true
</script>`,
      '/src/components/SpecialBindings.vue',
      { autoSetDataPick: true },
    )
    const sourceRoots = new Set(result.bindingManifest?.bindings.flatMap(binding => binding.sourceRoots))
    const pickKeys = resolveBindingManifestPickKeys(result.bindingManifest!, true)

    for (const root of [
      'headerClass',
      'headerStyle',
      'kind',
      'ownerClass',
      'payload',
      'showHeader',
      'slotName',
      'title',
    ]) {
      expect(sourceRoots).toContain(root)
    }
    expect(result.bindingManifest?.bindings).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'component-prop', outputPath: 'kind' }),
      expect.objectContaining({ kind: 'component-prop', outputPath: 'payload' }),
      expect.objectContaining({ kind: 'class', sourceRoots: ['headerClass'] }),
      expect.objectContaining({ kind: 'style', sourceRoots: ['headerStyle'] }),
    ]))
    expect(pickKeys).toContain('kind')
    expect(pickKeys).toContain('payload')
    expect(result.script).toContain('setData')
  })

  it('keeps static and dynamic layout wrapping idempotent', async () => {
    const staticPlan: CompilerPageLayoutPlan = {
      currentLayout: {
        importPath: '/layouts/default',
        layoutName: 'default',
        tagName: 'layout-default',
      },
      dynamicSwitch: false,
      layouts: [],
      dynamicPropKeys: [],
    }
    const staticResult = await compileVueFile(
      '<template><layout-default><view /></layout-default></template>',
      '/src/pages/static-layout.vue',
      {
        pageLayout: staticPlan,
      },
    )
    expect(staticResult.template?.match(/<layout-default/g)).toHaveLength(1)

    const dynamicPlan: CompilerPageLayoutPlan = {
      currentLayout: {
        importPath: '/layouts/default',
        layoutName: 'default',
        tagName: 'layout-default',
        props: { title: '默认外壳' },
      },
      dynamicSwitch: true,
      layouts: [
        { importPath: '/layouts/default', layoutName: 'default', tagName: 'layout-default' },
        { importPath: '/layouts/admin', layoutName: 'admin', tagName: 'layout-admin' },
      ],
      dynamicPropKeys: ['title'],
    }
    const manifest = createBindingManifest('src/pages/dynamic-layout.vue')
    const first = applyCompilerTemplateWrappers({
      template: '<view />',
      manifest,
      platform: wechatPlatform,
      pageLayout: dynamicPlan,
    })
    const second = applyCompilerTemplateWrappers({
      template: first,
      manifest,
      platform: wechatPlatform,
      pageLayout: dynamicPlan,
    })
    expect(second).toBe(first)
    expect(first).toContain(String.raw`title="{{(__wv_page_layout_props&&__wv_page_layout_props.title)!==undefined?__wv_page_layout_props.title:\"默认外壳\"}}"`)

    const appShell = {
      importPath: '/app-shell',
      tagName: 'app-shell',
    }
    for (const pageLayout of [staticPlan, dynamicPlan]) {
      const combinedManifest = createBindingManifest('src/pages/combined-layout.vue')
      const combinedFirst = applyCompilerTemplateWrappers({
        template: '<view />',
        manifest: combinedManifest,
        platform: wechatPlatform,
        pageLayout,
        appShell,
      })
      const combinedSecond = applyCompilerTemplateWrappers({
        template: combinedFirst,
        manifest: combinedManifest,
        platform: wechatPlatform,
        pageLayout,
        appShell,
      })
      expect(combinedSecond).toBe(combinedFirst)
      expect(combinedSecond.match(/<app-shell/g)).toHaveLength(1)
      const shellOnlyResult = applyCompilerTemplateWrappers({
        template: '<app-shell><view /></app-shell>',
        manifest: createBindingManifest('src/pages/shell-only.vue'),
        platform: wechatPlatform,
        pageLayout,
        appShell,
      })
      expect(shellOnlyResult.startsWith('<app-shell>')).toBe(true)
      expect(shellOnlyResult.match(/<app-shell/g)).toHaveLength(1)
      expect(shellOnlyResult).toContain(pageLayout.dynamicSwitch ? '<block wx:if=' : '<layout-default')
    }
  })

  it.each([
    ['wechat', wechatPlatform, 'wx:if', 'wx:elif', 'wx:else'],
    ['alipay', alipayPlatform, 'a:if', 'a:elif', 'a:else'],
    ['douyin', ttPlatform, 'tt:if', 'tt:elif', 'tt:else'],
  ])('applies dynamic page layout directives for %s', async (_name, platform, ifAttr, elifAttr, elseAttr) => {
    const pageLayout: CompilerPageLayoutPlan = {
      dynamicSwitch: true,
      currentLayout: {
        importPath: '/layouts/default',
        layoutName: 'default',
        tagName: 'layout-default',
      },
      layouts: [
        { importPath: '/layouts/default', layoutName: 'default', tagName: 'layout-default' },
        { importPath: '/layouts/admin', layoutName: 'admin', tagName: 'layout-admin' },
      ],
      dynamicPropKeys: [],
    }
    const result = await compileVueFile(
      '<template><view>{{ title }}</view></template><script setup>const title = "page"</script>',
      '/src/pages/layout.vue',
      { isPage: true, template: { platform }, pageLayout },
    )

    expect(result.template).toContain(`<block ${ifAttr}=`)
    expect(result.template).toContain(`<block ${elifAttr}=`)
    expect(result.template).toContain(`<block ${elseAttr}>`)
    expect(result.bindingManifest?.features.layout).toBe(true)
    expect(result.config).toContain('layout-default')
    expect(result.script).toContain('__wevuBindingManifest')
  })

  it('exports a typed V1 manifest contract', () => {
    const manifest = {
      version: 1,
      sourceFile: '/src/page.tsx',
      bindings: [],
      features: { jsxIslands: true },
    } satisfies WevuBindingManifestV1
    expect(manifest.version).toBe(1)
  })
})
