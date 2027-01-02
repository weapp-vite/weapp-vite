import fsNative from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'

import {
  WEVU_PAGE_LAYOUT_CURRENT_PROPS_IDENTIFIER,
  WEVU_PAGE_LAYOUT_NEXT_PROPS_IDENTIFIER,
} from '@weapp-core/constants'
import { fs as fsExtra } from '@weapp-core/shared/fs'
import path from 'pathe'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyPageLayoutPlanToNativePage, collectNativeLayoutAssets, collectSetPageLayoutPropKeys, extractPageLayoutMeta, extractPageLayoutName, hasSetPageLayoutUsage, injectNativePageLayoutRuntime, invalidateResolvedPageLayoutsCache, resolvePageLayout, resolvePageLayoutPlan } from './pageLayout'
import { getPlatformLayoutConditionalDirective } from './pageLayout/shared'

const tempDirs: string[] = []

async function createTempProject() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-layouts-'))
  tempDirs.push(dir)
  await fs.mkdir(path.join(dir, 'src'), { recursive: true })
  return dir
}

describe('page layouts', () => {
  afterEach(async () => {
    invalidateResolvedPageLayoutsCache()
    while (tempDirs.length) {
      const dir = tempDirs.pop()
      if (dir) {
        await fs.rm(dir, { recursive: true, force: true })
      }
    }
  })

  it('selects native layout sidecars for the target platform', async () => {
    const projectRoot = await createTempProject()
    const layoutBase = path.join(projectRoot, 'src/layouts/default/index')
    await fs.mkdir(path.dirname(layoutBase), { recursive: true })
    await Promise.all([
      fs.writeFile(`${layoutBase}.json`, '{"component":true}'),
      fs.writeFile(`${layoutBase}.ts`, 'Component({})'),
      fs.writeFile(`${layoutBase}.wxml`, '<slot />'),
      fs.writeFile(`${layoutBase}.wxss`, '.layout {}'),
      fs.writeFile(`${layoutBase}.axml`, '<slot />'),
      fs.writeFile(`${layoutBase}.acss`, '.layout {}'),
    ])

    await expect(collectNativeLayoutAssets(layoutBase, 'alipay')).resolves.toEqual({
      json: `${layoutBase}.json`,
      template: `${layoutBase}.axml`,
      style: `${layoutBase}.acss`,
      script: `${layoutBase}.ts`,
    })
    await expect(collectNativeLayoutAssets(layoutBase, 'weapp')).resolves.toEqual({
      json: `${layoutBase}.json`,
      template: `${layoutBase}.wxml`,
      style: `${layoutBase}.wxss`,
      script: `${layoutBase}.ts`,
    })
  })

  it('extracts layout name from definePageMeta', () => {
    const layoutName = extractPageLayoutName(`
<script setup lang="ts">
definePageMeta({
  layout: 'AdminDashboard',
})
</script>
    `.trim(), '/project/src/pages/index/index.vue')

    expect(layoutName).toBe('admin-dashboard')
  })

  it('erases unused native macro imports without dropping runtime or side-effect imports', () => {
    const result = injectNativePageLayoutRuntime(`
import 'wevu'
import { definePageMeta as unused, ref } from 'wevu'
Page({ data: { count: ref(1).value } })
`, '/project/src/pages/native.ts', undefined)
    expect(result).not.toContain('definePageMeta')
    expect(result).not.toContain('unused')
    expect(result).toMatch(/import ['"]wevu['"]/)
    expect(result).toMatch(/import \{ ref \} from ['"]wevu['"]/)
  })

  it('resolves a layout through a macro alias imported in the other SFC block', () => {
    const source = `<script lang="ts">
import { definePageMeta as pageMeta } from 'wevu'
export default {}
</script>
<script setup lang="ts">
pageMeta({ layout: 'AdminDashboard', route: { name: 'home' } })
</script>`
    expect(extractPageLayoutName(source, '/project/src/pages/cross-block.vue')).toBe('admin-dashboard')
  })

  it('does not treat a foreign module binding in the other SFC block as a global macro', () => {
    const source = `<script lang="ts">
import { definePageMeta } from 'other-library'
export default {}
</script>
<script setup lang="ts">
definePageMeta({ layout: 'AdminDashboard' })
definePage({ name: 'home', meta: { layout: 'business-value' } })
</script>`
    expect(extractPageLayoutName(source, '/project/src/pages/shadowed.vue')).toBeUndefined()
  })

  it('shares discovered layout sources without sharing output paths across independent builds', async () => {
    const projectRoot = await createTempProject()
    const absoluteSrcRoot = path.join(projectRoot, 'src')
    const layoutFile = path.join(absoluteSrcRoot, 'layouts/default.vue')
    await fs.mkdir(path.dirname(layoutFile), { recursive: true })
    await fs.writeFile(layoutFile, '<template><slot /></template>')
    const source = '<script setup>definePageMeta({ layout: "default" })</script>'
    const filename = path.join(absoluteSrcRoot, 'packageB/pages/home/index.vue')
    const mainConfig = {
      absoluteSrcRoot,
      weappViteConfig: {},
      relativeOutputPath: (file: string) => path.relative(absoluteSrcRoot, file),
    }
    const childConfig = {
      ...mainConfig,
      relativeOutputPath: (file: string) => path.join('packageB/weapp-shared', path.relative(absoluteSrcRoot, file)),
    }
    const mainPlan = await resolvePageLayoutPlan(source, filename, mainConfig)
    const childPlan = await resolvePageLayoutPlan(source, filename, childConfig)
    const mainAgain = await resolvePageLayoutPlan(source, filename, mainConfig)
    expect(mainPlan?.layouts[0]?.importPath).toBe('/layouts/default')
    expect(childPlan?.layouts[0]?.importPath).toBe('/packageB/weapp-shared/layouts/default')
    expect(childPlan?.layouts[0]?.file).toBe(layoutFile)
    expect(mainAgain?.layouts[0]?.importPath).toBe('/layouts/default')
  })

  it('extracts layout object with props from definePageMeta', () => {
    const layoutMeta = extractPageLayoutMeta(`
<script setup lang="ts">
definePageMeta({
  layout: {
    name: 'panel',
    props: {
      sidebar: true,
      title: 'Dashboard',
      count: 3,
      empty: null,
      source: titleRef.value,
    },
  },
  route: { name: 'home', meta: { layout: 'business-layout', title: 'Route title' } },
})
</script>
    `.trim(), '/project/src/pages/index/index.vue')

    expect(layoutMeta).toEqual({
      name: 'panel',
      props: {
        sidebar: true,
        title: 'Dashboard',
        count: 3,
        empty: null,
        source: {
          kind: 'expression',
          expression: 'titleRef.value',
        },
      },
    })
  })

  it('keeps imported layout metadata independent of route declarations', () => {
    expect(extractPageLayoutName(`
<script setup lang="ts">
import { definePageMeta as pageMeta } from 'wevu'
definePage({ name: 'home', meta: { layout: 'business-value' } })
pageMeta({ layout: 'AdminDashboard' })
</script>
`, '/project/src/pages/index/index.vue')).toBe('admin-dashboard')
    expect(extractPageLayoutName(`
<script setup lang="ts">
import { definePageMeta } from 'other-library'
definePageMeta({ layout: 'foreign-layout' })
</script>
`, '/project/src/pages/index/index.vue')).toBeUndefined()
  })

  it('detects setPageLayout usage inside page source', () => {
    expect(hasSetPageLayoutUsage(`
<script setup lang="ts">
import { setPageLayout } from 'wevu'
setPageLayout('admin')
</script>
    `.trim(), '/project/src/pages/index/index.vue')).toBe(true)
  })

  it('collects static prop keys from setPageLayout second argument', () => {
    expect(collectSetPageLayoutPropKeys(`
<script setup lang="ts">
import { setPageLayout } from 'wevu'
setPageLayout('panel', {
  sidebar: true,
  title: computedTitle.value,
})
</script>
    `.trim(), '/project/src/pages/index/index.vue')).toEqual(['sidebar', 'title'])
  })

  it('resolves default layout when page meta is absent', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    const pageFile = path.join(srcRoot, 'pages', 'index', 'index.vue')
    const layoutFile = path.join(srcRoot, 'layouts', 'default.vue')

    await fs.mkdir(path.dirname(pageFile), { recursive: true })
    await fs.mkdir(path.dirname(layoutFile), { recursive: true })
    await fs.writeFile(layoutFile, '<template><slot /></template>', 'utf8')

    const resolved = await resolvePageLayout(
      '<template><view>home</view></template>',
      pageFile,
      {
        absoluteSrcRoot: srcRoot,
        relativeOutputPath: (input: string) => path.relative(srcRoot, input),
      } as any,
    )

    expect(resolved).toEqual({
      file: layoutFile,
      importPath: '/layouts/default',
      kind: 'vue',
      layoutName: 'default',
      tagName: 'weapp-layout-default',
    })
  })

  it('caches resolved layouts until cache is invalidated', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    const pageFile = path.join(srcRoot, 'pages', 'index', 'index.vue')
    const layoutFile = path.join(srcRoot, 'layouts', 'default.vue')

    await fs.mkdir(path.dirname(pageFile), { recursive: true })
    await fs.mkdir(path.dirname(layoutFile), { recursive: true })
    await fs.writeFile(layoutFile, '<template><slot /></template>', 'utf8')

    const readdirSpy = vi.spyOn(fsExtra, 'readdir')

    await resolvePageLayoutPlan(
      '<template><view>home</view></template>',
      pageFile,
      {
        absoluteSrcRoot: srcRoot,
        relativeOutputPath: (input: string) => path.relative(srcRoot, input),
      } as any,
    )
    const firstCalls = readdirSpy.mock.calls.length

    await resolvePageLayoutPlan(
      '<template><view>home</view></template>',
      pageFile,
      {
        absoluteSrcRoot: srcRoot,
        relativeOutputPath: (input: string) => path.relative(srcRoot, input),
      } as any,
    )
    expect(readdirSpy.mock.calls.length).toBe(firstCalls)

    invalidateResolvedPageLayoutsCache(srcRoot)

    await resolvePageLayoutPlan(
      '<template><view>home</view></template>',
      pageFile,
      {
        absoluteSrcRoot: srcRoot,
        relativeOutputPath: (input: string) => path.relative(srcRoot, input),
      } as any,
    )
    expect(readdirSpy.mock.calls.length).toBeGreaterThan(firstCalls)
  })

  it('resolves default layout when page file and src root use different real paths', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    const pageFile = path.join(srcRoot, 'pages', 'index', 'index.vue')
    const layoutFile = path.join(srcRoot, 'layouts', 'default.vue')

    await fs.mkdir(path.dirname(pageFile), { recursive: true })
    await fs.mkdir(path.dirname(layoutFile), { recursive: true })
    await fs.writeFile(layoutFile, '<template><slot /></template>', 'utf8')

    const nativeSpy = vi.spyOn(fsNative.realpathSync, 'native').mockImplementation((input: fsNative.PathLike) => {
      const next = String(input)
      if (next.startsWith(projectDir)) {
        return next.replace('/var/', '/private/var/')
      }
      return next
    })

    const resolved = await resolvePageLayout(
      '<template><view>home</view></template>',
      pageFile.replace('/var/', '/private/var/'),
      {
        absoluteSrcRoot: srcRoot,
        relativeOutputPath: (input: string) => path.relative(srcRoot, input),
      } as any,
    )

    expect(resolved).toEqual({
      file: layoutFile,
      importPath: '/layouts/default',
      kind: 'vue',
      layoutName: 'default',
      tagName: 'weapp-layout-default',
    })

    nativeSpy.mockRestore()
  })

  it('resolves default layout from weapp.routeRules when page meta is absent', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    const pageFile = path.join(srcRoot, 'pages', 'dashboard', 'index.vue')
    const layoutFile = path.join(srcRoot, 'layouts', 'admin.vue')

    await fs.mkdir(path.dirname(layoutFile), { recursive: true })
    await fs.writeFile(layoutFile, '<template><slot /></template>', 'utf8')

    const resolved = await resolvePageLayout(
      '<template><view>dashboard</view></template>',
      pageFile,
      {
        absoluteSrcRoot: srcRoot,
        relativeOutputPath: (input: string) => path.relative(srcRoot, input),
        weappViteConfig: {
          routeRules: {
            '/dashboard': { appLayout: 'admin' },
          },
        },
      } as any,
    )

    expect(resolved).toEqual({
      file: layoutFile,
      importPath: '/layouts/admin',
      kind: 'vue',
      layoutName: 'admin',
      tagName: 'weapp-layout-admin',
    })
  })

  it('resolves dynamic layout plan when page uses setPageLayout', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    const pageFile = path.join(srcRoot, 'pages', 'dynamic', 'index.vue')
    const adminLayout = path.join(srcRoot, 'layouts', 'admin.vue')
    const dashboardLayout = path.join(srcRoot, 'layouts', 'dashboard.vue')

    await fs.mkdir(path.dirname(adminLayout), { recursive: true })
    await fs.writeFile(adminLayout, '<template><slot /></template>', 'utf8')
    await fs.writeFile(dashboardLayout, '<template><slot /></template>', 'utf8')

    const plan = await resolvePageLayoutPlan(
      `
<script setup lang="ts">
import { setPageLayout } from 'wevu'
setPageLayout('dashboard')
</script>
<template><view>dynamic</view></template>
      `.trim(),
      pageFile,
      {
        absoluteSrcRoot: srcRoot,
        relativeOutputPath: (input: string) => path.relative(srcRoot, input),
        weappViteConfig: {},
      } as any,
    )

    expect(plan?.dynamicSwitch).toBe(true)
    expect(plan?.layouts.map(layout => layout.layoutName)).toEqual(['admin', 'dashboard'])
    expect(plan?.currentLayout?.layoutName).toBeUndefined()
    expect(plan?.dynamicPropKeys).toEqual([])
  })

  it('prefers more specific routeRules over broader wildcard matches', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    const pageFile = path.join(srcRoot, 'pages', 'dashboard', 'settings', 'index.vue')
    const dashboardLayout = path.join(srcRoot, 'layouts', 'dashboard.vue')
    const adminLayout = path.join(srcRoot, 'layouts', 'admin.vue')

    await fs.mkdir(path.dirname(dashboardLayout), { recursive: true })
    await fs.writeFile(dashboardLayout, '<template><slot /></template>', 'utf8')
    await fs.writeFile(adminLayout, '<template><slot /></template>', 'utf8')

    const resolved = await resolvePageLayout(
      '<template><view>settings</view></template>',
      pageFile,
      {
        absoluteSrcRoot: srcRoot,
        relativeOutputPath: (input: string) => path.relative(srcRoot, input),
        weappViteConfig: {
          routeRules: {
            '/dashboard/**': { appLayout: 'dashboard' },
            '/dashboard/settings': { appLayout: 'admin' },
          },
        },
      } as any,
    )

    expect(resolved?.layoutName).toBe('admin')
    expect(resolved?.importPath).toBe('/layouts/admin')
  })

  it('resolves native mini-program layout entries', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    const pageFile = path.join(srcRoot, 'pages', 'native', 'index.vue')
    const layoutBase = path.join(srcRoot, 'layouts', 'native-shell', 'index')

    await fs.mkdir(path.dirname(layoutBase), { recursive: true })
    await fs.writeFile(`${layoutBase}.json`, JSON.stringify({ component: true }, null, 2), 'utf8')
    await fs.writeFile(`${layoutBase}.wxml`, '<view class="shell"><slot /></view>', 'utf8')

    const resolved = await resolvePageLayout(
      `
<script setup lang="ts">
definePageMeta({
  layout: 'native-shell',
})
</script>
<template><view>native</view></template>
      `.trim(),
      pageFile,
      {
        absoluteSrcRoot: srcRoot,
        relativeOutputPath: (input: string) => path.relative(srcRoot, input),
      } as any,
    )

    expect(resolved).toEqual({
      file: layoutBase,
      importPath: '/layouts/native-shell/index',
      kind: 'native',
      layoutName: 'native-shell',
      tagName: 'weapp-layout-native-shell',
    })
  })

  it('resolves layout object with props for vue layouts', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    const pageFile = path.join(srcRoot, 'pages', 'panel', 'index.vue')
    const layoutFile = path.join(srcRoot, 'layouts', 'panel.vue')

    await fs.mkdir(path.dirname(layoutFile), { recursive: true })
    await fs.writeFile(layoutFile, '<template><slot /></template>', 'utf8')

    const resolved = await resolvePageLayout(
      `
<script setup lang="ts">
definePageMeta({
  layout: {
    name: 'panel',
      props: {
        sidebar: true,
        title: 'Dashboard',
        count: 3,
        source: titleRef.value,
      },
    },
})
</script>
<template><view>panel</view></template>
      `.trim(),
      pageFile,
      {
        absoluteSrcRoot: srcRoot,
        relativeOutputPath: (input: string) => path.relative(srcRoot, input),
      } as any,
    )

    expect(resolved).toEqual({
      file: layoutFile,
      importPath: '/layouts/panel',
      kind: 'vue',
      layoutName: 'panel',
      tagName: 'weapp-layout-panel',
      props: {
        sidebar: true,
        title: 'Dashboard',
        count: 3,
        source: {
          kind: 'expression',
          expression: 'titleRef.value',
        },
      },
    })
  })

  it('respects layout false and skips wrapping', async () => {
    const projectDir = await createTempProject()
    const srcRoot = path.join(projectDir, 'src')
    const pageFile = path.join(srcRoot, 'pages', 'plain', 'index.vue')
    const layoutFile = path.join(srcRoot, 'layouts', 'default.vue')

    await fs.mkdir(path.dirname(layoutFile), { recursive: true })
    await fs.writeFile(layoutFile, '<template><slot /></template>', 'utf8')

    const resolved = await resolvePageLayout(
      `
<script setup lang="ts">
definePageMeta({
  layout: false,
})
</script>
<template><view>plain</view></template>
      `.trim(),
      pageFile,
      {
        absoluteSrcRoot: srcRoot,
        relativeOutputPath: (input: string) => path.relative(srcRoot, input),
      } as any,
    )

    expect(resolved).toBeUndefined()
  })

  it('wraps native page template with dynamic layout branches', () => {
    const result = applyPageLayoutPlanToNativePage(
      {
        script: 'Page({})',
        template: '<view>native content</view>',
        config: JSON.stringify({ navigationBarTitleText: '原生动态布局' }),
      },
      '/project/src/pages/home/index.ts',
      {
        dynamicSwitch: true,
        currentLayout: {
          file: '/project/src/layouts/default.vue',
          importPath: '/layouts/default',
          kind: 'vue',
          layoutName: 'default',
          tagName: 'weapp-layout-default',
        },
        layouts: [
          {
            file: '/project/src/layouts/default.vue',
            importPath: '/layouts/default',
            kind: 'vue',
            layoutName: 'default',
            tagName: 'weapp-layout-default',
          },
          {
            file: '/project/src/layouts/admin.vue',
            importPath: '/layouts/admin',
            kind: 'vue',
            layoutName: 'admin',
            tagName: 'weapp-layout-admin',
          },
        ],
        dynamicPropKeys: ['title'],
      },
    )

    const conditionalDirective = getPlatformLayoutConditionalDirective(0, 'weapp')
    const elseifDirective = getPlatformLayoutConditionalDirective(1, 'weapp')
    expect(result.template).toContain(`${conditionalDirective}="{{!__wv_page_layout_name || __wv_page_layout_name === 'default'}}"`)
    expect(result.template).toContain(`${elseifDirective}="{{__wv_page_layout_name === 'admin'}}"`)
    expect(JSON.parse(result.config!)).toEqual({
      navigationBarTitleText: '原生动态布局',
      usingComponents: {
        'weapp-layout-default': '/layouts/default',
        'weapp-layout-admin': '/layouts/admin',
      },
    })
  })

  it('uses platform directive prefix for native page dynamic layout branches', () => {
    const result = applyPageLayoutPlanToNativePage(
      {
        script: 'Page({})',
        template: '<view>native content</view>',
        config: JSON.stringify({ navigationBarTitleText: '原生支付宝动态布局' }),
      },
      '/project/src/pages/home/index.ts',
      {
        dynamicSwitch: true,
        currentLayout: {
          file: '/project/src/layouts/default.vue',
          importPath: '/layouts/default',
          kind: 'vue',
          layoutName: 'default',
          tagName: 'weapp-layout-default',
        },
        layouts: [
          {
            file: '/project/src/layouts/default.vue',
            importPath: '/layouts/default',
            kind: 'vue',
            layoutName: 'default',
            tagName: 'weapp-layout-default',
          },
          {
            file: '/project/src/layouts/admin.vue',
            importPath: '/layouts/admin',
            kind: 'vue',
            layoutName: 'admin',
            tagName: 'weapp-layout-admin',
          },
        ],
        dynamicPropKeys: ['title'],
      },
      {
        platform: 'alipay',
      },
    )

    expect(result.template).toContain(`a:if="{{!__wv_page_layout_name || __wv_page_layout_name === 'default'}}"`)
    expect(result.template).toContain(`a:elif="{{__wv_page_layout_name === 'admin'}}"`)
    expect(result.template).toContain('<block a:else><view>native content</view></block>')
  })

  it('injects native page layout setter and strips definePageMeta from runtime code', () => {
    const result = injectNativePageLayoutRuntime(
      `
definePageMeta({
  layout: 'admin',
})

Page({
  data: {
    count: 1,
  },
})
      `.trim(),
      '/project/src/pages/native/index.ts',
      {
        dynamicSwitch: true,
        currentLayout: undefined,
        layouts: [],
        dynamicPropKeys: [],
      },
    )

    expect(result).toContain('__wevuSetPageLayout(layout, props)')
    expect(result).toContain('__wv_page_layout_name')
    expect(result).toContain('this.setData')
    expect(result).not.toContain('definePageMeta')
  })

  it('injects initial native page layout state and skips duplicate runtime updates for the same layout', () => {
    const result = injectNativePageLayoutRuntime(
      `
definePageMeta({
  layout: 'default',
})

Page({
  data: {
    count: 1,
  },
})
      `.trim(),
      '/project/src/pages/native/index.ts',
      {
        dynamicSwitch: true,
        currentLayout: {
          file: '/project/src/layouts/default.vue',
          importPath: '/layouts/default',
          kind: 'vue',
          layoutName: 'default',
          tagName: 'weapp-layout-default',
        },
        layouts: [],
        dynamicPropKeys: [],
      },
    )

    expect(result).toMatch(/__wv_page_layout_name:\s*["']default["']/)
    expect(result).toMatch(/__wv_page_layout_props:\s*\{\}/)
    expect(result).toContain(`Object.keys(${WEVU_PAGE_LAYOUT_CURRENT_PROPS_IDENTIFIER}).every`)
    expect(result).toContain(`Object.keys(${WEVU_PAGE_LAYOUT_NEXT_PROPS_IDENTIFIER}).length`)
    expect(result).toContain('return;')
  })

  it('strips definePageMeta from native runtime code even when dynamic switching is disabled', () => {
    const result = injectNativePageLayoutRuntime(
      `
import 'wevu'
import { definePageMeta as pageMeta } from 'wevu'
pageMeta({
  layout: 'default',
  route: { name: 'native-home', meta: { title: 'Business title' } },
})

Page({
  data: {
    ready: true,
  },
})
      `.trim(),
      '/project/src/pages/native/index.ts',
      {
        dynamicSwitch: false,
        currentLayout: {
          file: '/project/src/layouts/default.vue',
          importPath: '/layouts/default',
          kind: 'vue',
          layoutName: 'default',
          tagName: 'weapp-layout-default',
        },
        layouts: [],
        dynamicPropKeys: [],
      },
    )

    expect(result).toContain('Page({')
    expect(result).not.toContain('definePageMeta')
    expect(result).not.toContain('pageMeta')
    expect(result).toMatch(/import ['"]wevu['"]/)
    expect(result).not.toContain('__wevuSetPageLayout')
  })

  it('keeps native script output in sync with layout changes when the page source stays fixed', () => {
    const session = {}
    const filename = '/project/src/pages/home/index.ts'
    const script = 'Page({ data: { count: 1 } })'
    const layout = { file: 'default.vue', importPath: '/layouts/default', kind: 'vue' as const, layoutName: 'default', tagName: 'layout-default' }
    const plan = { dynamicSwitch: true, currentLayout: layout, layouts: [layout], dynamicPropKeys: [] }
    const transform = (source = script) => injectNativePageLayoutRuntime(source, filename, plan, session)
    const original = transform()
    expect(original).toContain('__wevuSetPageLayout')
    expect(transform()).toBe(original)
    layout.layoutName = 'admin'
    expect(transform()).toMatch(/__wv_page_layout_name:\s*["']admin["']/)
    for (const count of [1, 2]) {
      const withProps = { ...plan, currentLayout: { ...layout, props: { count } } }
      expect(injectNativePageLayoutRuntime(script, filename, withProps, session))
        .toBe(injectNativePageLayoutRuntime(script, filename, withProps))
    }
    plan.dynamicSwitch = false
    expect(transform()).toBe(script)
    expect(transform('definePageMeta({ layout: false }); Page({})')).not.toContain('definePageMeta')
    expect(() => transform('Page({')).toThrow()
    expect(() => transform('Page({')).toThrow()
    expect(transform('Page({ data: {} })')).toBe('Page({ data: {} })')
    plan.dynamicSwitch = true
    expect(() => transform('Component({})')).toThrow(filename)
    expect(transform()).toBe(injectNativePageLayoutRuntime(script, filename, plan))
  })

  it('rejects runtime expression props for native page dynamic layout plans', () => {
    expect(() => applyPageLayoutPlanToNativePage(
      {
        script: 'Page({})',
        template: '<view>native content</view>',
        config: JSON.stringify({ navigationBarTitleText: '原生动态布局' }),
      },
      '/project/src/pages/home/index.ts',
      {
        dynamicSwitch: true,
        currentLayout: {
          file: '/project/src/layouts/default.vue',
          importPath: '/layouts/default',
          kind: 'vue',
          layoutName: 'default',
          tagName: 'weapp-layout-default',
          props: {
            title: {
              kind: 'expression',
              expression: 'titleRef.value',
            },
          },
        },
        layouts: [
          {
            file: '/project/src/layouts/default.vue',
            importPath: '/layouts/default',
            kind: 'vue',
            layoutName: 'default',
            tagName: 'weapp-layout-default',
          },
        ],
        dynamicPropKeys: ['title'],
      },
    )).toThrow('原生 Page 的 layout.props 暂不支持表达式')
  })
})
