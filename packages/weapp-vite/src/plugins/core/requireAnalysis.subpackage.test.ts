import type { CompilerContext } from '@/context'
import os from 'node:os'
import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { analyzeSubpackages } from '@/analyze/subpackages'
import { createCompilerContext } from '@/createContext'
import logger from '@/logger'

const tempDirs: string[] = []

async function createTempProject(files: Record<string, string>) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-require-async-subpkg-'))
  tempDirs.push(root)
  for (const [relativePath, content] of Object.entries(files)) {
    await fs.outputFile(path.join(root, relativePath), content, 'utf8')
  }
  return root
}

async function listDistFiles(distDir: string) {
  const results: string[] = []
  const walk = async (dir: string) => {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(fullPath)
      }
      else {
        results.push(path.relative(distDir, fullPath).replace(/\\/g, '/'))
      }
    }
  }
  await walk(distDir)
  return results.sort()
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await fs.remove(dir)
  }
})

describe('subpackage async require regressions', () => {
  it('rewrites require.async, callback require and native import() directly inside .vue SFC and .mts files without leaking to main package', async () => {
    const root = await createTempProject({
      'package.json': JSON.stringify({ name: 'repro-vue-mts-async', private: true, type: 'module' }),
      'project.config.json': JSON.stringify({ appid: 'wx6ffee4673b257014', miniprogramRoot: 'dist' }),
      'vite.config.ts': `
export default {
  weapp: {
    srcRoot: 'src',
    chunks: {
      dynamicImports: 'native',
    },
  },
  build: {
    minify: false,
  },
}
`,
      'src/app.json': JSON.stringify({
        pages: ['pages/index/index'],
        subPackages: [
          { root: 'subpackages/pkgA', pages: ['pages/home/index'] },
          { root: 'subpackages/indep', independent: true, pages: ['pages/entry/index'] },
        ],
      }),
      'src/app.ts': 'App({})\n',
      'src/pages/index/loader.mts': `
export async function loadFromMts() {
  const a = await require.async('../../subpackages/pkgA/mts-promise.ts')
  const b = await import('../../subpackages/pkgA/mts-native')
  return { a, b }
}
`,
      'src/pages/index/index.vue': `
<template><view @tap="run">index</view></template>
<script setup lang="ts">
import { loadFromMts } from './loader.mts'

const async = 'custom'

async function run() {
  const promiseMod = await require.async('../../subpackages/pkgA/vue-promise.ts')
  require('../../subpackages/pkgA/vue-cb.ts', (mod: any) => console.log(mod), console.error)
  const nativeMod = await import('../../subpackages/pkgA/vue-native')
  const indepMod = await import('../../subpackages/indep/indep-target')
  const computedCall = (require as any)[async]('./local-computed.ts')
  const mtsResult = await loadFromMts()
  return { promiseMod, nativeMod, indepMod, computedCall, mtsResult }
}
</script>
`,
      'src/subpackages/pkgA/pages/home/index.ts': 'Page({})\n',
      'src/subpackages/pkgA/pages/home/index.json': '{}\n',
      'src/subpackages/pkgA/pages/home/index.wxml': '<view>pkgA</view>\n',
      'src/subpackages/pkgA/vue-promise.ts': 'export const tag = "vue-promise"\n',
      'src/subpackages/pkgA/vue-cb.ts': 'export const tag = "vue-cb"\n',
      'src/subpackages/pkgA/vue-native.ts': 'export const tag = "vue-native"\n',
      'src/subpackages/pkgA/mts-promise.ts': 'export const tag = "mts-promise"\n',
      'src/subpackages/pkgA/mts-native.ts': 'export const tag = "mts-native"\n',
      'src/subpackages/indep/pages/entry/index.ts': 'Page({})\n',
      'src/subpackages/indep/pages/entry/index.json': '{}\n',
      'src/subpackages/indep/pages/entry/index.wxml': '<view>indep</view>\n',
      'src/subpackages/indep/indep-target.ts': 'export const tag = "indep-target"\n',
    })

    let ctx: CompilerContext | undefined
    try {
      ctx = await createCompilerContext({ cwd: root, syncSupportFiles: false })
      await ctx.buildService.build()

      const distDir = path.join(root, 'dist')
      const files = await listDistFiles(distDir)

      expect(files).toContain('subpackages/pkgA/vue-promise.js')
      expect(files).toContain('subpackages/pkgA/vue-cb.js')
      expect(files).toContain('subpackages/pkgA/vue-native.js')
      expect(files).toContain('subpackages/pkgA/mts-promise.js')
      expect(files).toContain('subpackages/pkgA/mts-native.js')
      expect(files).not.toContain('vue-native.js')
      expect(files).not.toContain('mts-native.js')

      const pageCode = await fs.readFile(path.join(distDir, 'pages/index/index.js'), 'utf8')
      expect(pageCode).toContain('require.async("../../subpackages/pkgA/vue-promise.js")')
      expect(pageCode).toContain('require.async("../../subpackages/pkgA/vue-cb.js").then(')
      expect(pageCode).toContain('require.async("../../subpackages/pkgA/vue-native.js")')
      expect(pageCode).toContain('require.async("../../subpackages/pkgA/mts-promise.js")')
      expect(pageCode).toContain('require.async("../../subpackages/pkgA/mts-native.js")')
      expect(pageCode).not.toContain('__weapp_vite_require_async_target__')
      expect(pageCode).not.toContain('../../subpackages/pkgA/vue-promise.ts')
      expect(pageCode).not.toContain('../../subpackages/pkgA/mts-promise.ts')
      const report = await analyzeSubpackages(ctx)
      const main = report.packages.find(pkg => pkg.type === 'main')
      const page = main?.files.find(file => file.file === 'pages/index/index.js')
      expect(page?.nativeAsyncImports).toEqual([
        'subpackages/pkgA/mts-native.js',
        'subpackages/pkgA/mts-promise.js',
        'subpackages/pkgA/vue-cb.js',
        'subpackages/pkgA/vue-native.js',
        'subpackages/pkgA/vue-promise.js',
      ])
      // 独立分包目标不得被 native 模式改写为 require.async
      expect(pageCode).not.toContain('require.async("../../subpackages/indep/indep-target.js")')
      // 计算属性 require[async] 不得被误判为 require.async 标记
      expect(pageCode).toContain('./local-computed.ts')
    }
    finally {
      await ctx?.watcherService?.closeAll()
    }
  })

  it.each([false, true])('rewrites require.async markers inside duplicated shared chunk assets (minify=%s)', async (minify) => {
    const root = await createTempProject({
      'package.json': JSON.stringify({ name: 'repro-duplicated-shared-async', private: true, type: 'module' }),
      'project.config.json': JSON.stringify({ appid: 'wx6ffee4673b257014', miniprogramRoot: 'dist' }),
      'vite.config.ts': `
export default {
  weapp: {
    srcRoot: 'src',
    chunks: {
      sharedStrategy: 'duplicate',
      dynamicImports: 'native',
    },
  },
  build: {
    minify: ${minify ? 'true' : 'false'},
    sourcemap: true,
  },
}
`,
      'src/app.json': JSON.stringify({
        pages: ['pages/index/index'],
        subPackages: [
          { root: 'subA', pages: ['pages/a/index'] },
          { root: 'packages/subB', pages: ['pages/b/index'] },
          { root: 'subC', pages: ['pages/c/index'] },
        ],
      }),
      'src/app.ts': 'App({})\n',
      'src/pages/index/index.ts': 'Page({})\n',
      'src/pages/index/index.json': '{}\n',
      'src/pages/index/index.wxml': '<view>main</view>\n',
      'src/shared/bridge.ts': `
export function loadDirect() {
  return require.async('../subC/lazy-direct.ts')
}
export function loadNative() {
  return import('../subC/lazy-native')
}
`,
      'src/subA/pages/a/index.ts': `
import { loadDirect, loadNative } from '../../../shared/bridge'
Page({ onLoad() { loadDirect(); loadNative() } })
`,
      'src/subA/pages/a/index.json': '{}\n',
      'src/subA/pages/a/index.wxml': '<view>a</view>\n',
      'src/packages/subB/pages/b/index.ts': `
import { loadDirect, loadNative } from '../../../../shared/bridge'
Page({ onLoad() { loadDirect(); loadNative() } })
`,
      'src/packages/subB/pages/b/index.json': '{}\n',
      'src/packages/subB/pages/b/index.wxml': '<view>b</view>\n',
      'src/subC/pages/c/index.ts': 'Page({})\n',
      'src/subC/pages/c/index.json': '{}\n',
      'src/subC/pages/c/index.wxml': '<view>c</view>\n',
      'src/subC/lazy-direct.ts': 'export const from = "subC-direct"\n',
      'src/subC/lazy-native.ts': 'export const from = "subC-native"\n',
    })

    let ctx: CompilerContext | undefined
    try {
      ctx = await createCompilerContext({ cwd: root, syncSupportFiles: false })
      await ctx.buildService.build()

      const distDir = path.join(root, 'dist')
      const files = await listDistFiles(distDir)
      expect(files).toContain('subA/weapp-shared/common.js')
      expect(files).toContain('packages/subB/weapp-shared/common.js')
      expect(files).toContain('subC/lazy-direct.js')
      expect(files).toContain('subC/lazy-native.js')

      const sharedA = await fs.readFile(path.join(distDir, 'subA/weapp-shared/common.js'), 'utf8')
      const sharedB = await fs.readFile(path.join(distDir, 'packages/subB/weapp-shared/common.js'), 'utf8')

      expect(sharedA).not.toContain('__weapp_vite_require_async_target__')
      expect(sharedB).not.toContain('__weapp_vite_require_async_target__')
      expect(sharedA).toContain('require.async("../../subC/lazy-direct.js")')
      expect(sharedA).toContain('require.async("../../subC/lazy-native.js")')
      expect(sharedB).toContain('require.async("../../../subC/lazy-direct.js")')
      expect(sharedB).toContain('require.async("../../../subC/lazy-native.js")')
      expect(files).toContain('subA/weapp-shared/common.js.map')
      expect(files).toContain('packages/subB/weapp-shared/common.js.map')
      const mapA = JSON.parse(await fs.readFile(path.join(distDir, 'subA/weapp-shared/common.js.map'), 'utf8'))
      expect(mapA.version).toBe(3)
      const report = await analyzeSubpackages(ctx)
      for (const file of ['subA/weapp-shared/common.js', 'packages/subB/weapp-shared/common.js']) {
        const copy = report.packages.flatMap(pkg => pkg.files).find(item => item.file === file)
        expect(copy?.nativeAsyncImports).toEqual(['subC/lazy-direct.js', 'subC/lazy-native.js'])
        expect(copy?.imports ?? []).not.toContain('subC/lazy-native.js')
      }
      expect(typeof mapA.mappings).toBe('string')
      expect(mapA.mappings.length).toBeGreaterThan(0)
    }
    finally {
      await ctx?.watcherService?.closeAll()
    }
  })

  it('normalizes Vue SFC componentPlaceholder and warns only for missing cross-subpackage placeholders during weapp build', async () => {
    const root = await createTempProject({
      'package.json': JSON.stringify({ name: 'repro-vue-placeholder-build', private: true, type: 'module' }),
      'project.config.json': JSON.stringify({ appid: 'wx6ffee4673b257014', miniprogramRoot: 'dist' }),
      'vite.config.ts': `
export default {
  weapp: {
    srcRoot: 'src',
  },
  build: {
    minify: false,
  },
}
`,
      'src/app.json': JSON.stringify({
        pages: ['pages/valid/index', 'pages/missing/index'],
        subPackages: [
          { root: 'subpackages/charts', pages: ['pages/chart/index'] },
        ],
      }),
      'src/app.ts': 'App({})\n',
      'src/components/ChartSkeleton/index.ts': 'Component({})\n',
      'src/components/ChartSkeleton/index.json': JSON.stringify({ component: true }),
      'src/components/ChartSkeleton/index.wxml': '<view>loading</view>\n',
      'src/subpackages/charts/components/SubChart/index.ts': 'Component({})\n',
      'src/subpackages/charts/components/SubChart/index.json': JSON.stringify({ component: true }),
      'src/subpackages/charts/components/SubChart/index.wxml': '<view>chart</view>\n',
      'src/subpackages/charts/pages/chart/index.ts': 'Page({})\n',
      'src/subpackages/charts/pages/chart/index.json': '{}\n',
      'src/subpackages/charts/pages/chart/index.wxml': '<view>subchart page</view>\n',
      'src/pages/valid/index.vue': `
<template><view><SubChart /></view></template>
<script setup lang="ts">
definePageJson({
  usingComponents: {
    SubChart: '/subpackages/charts/components/SubChart/index',
    ChartSkeleton: '/components/ChartSkeleton/index',
  },
  componentPlaceholder: {
    SubChart: 'ChartSkeleton',
  },
})
</script>
`,
      'src/pages/missing/index.vue': `
<template><view><SubChart /></view></template>
<script setup lang="ts">
definePageJson({
  usingComponents: {
    SubChart: '/subpackages/charts/components/SubChart/index',
  },
})
</script>
`,
    })

    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined as any)
    let ctx: CompilerContext | undefined
    try {
      ctx = await createCompilerContext({ cwd: root, syncSupportFiles: false })
      await ctx.buildService.build()

      const distDir = path.join(root, 'dist')
      const validJson = JSON.parse(await fs.readFile(path.join(distDir, 'pages/valid/index.json'), 'utf8'))
      expect(validJson.usingComponents).toEqual({
        'sub-chart': '/subpackages/charts/components/SubChart/index',
        'chart-skeleton': '/components/ChartSkeleton/index',
      })
      expect(validJson.componentPlaceholder).toEqual({
        'sub-chart': 'chart-skeleton',
      })

      const placeholderWarnings = warnSpy.mock.calls
        .map(call => String(call[0] ?? ''))
        .filter(message => message.includes('[componentPlaceholder]'))
      expect(placeholderWarnings).toHaveLength(1)
      expect(placeholderWarnings[0]).toContain('pages/missing/index.json')
      expect(placeholderWarnings[0]).toContain('sub-chart')
    }
    finally {
      warnSpy.mockRestore()
      await ctx?.watcherService?.closeAll()
    }
  })
})
