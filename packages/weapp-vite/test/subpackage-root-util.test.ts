import type { CompilerContext } from '@/context'
import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'
import { afterEach, describe, expect, it } from 'vitest'
import { createCompilerContext } from '@/createContext'
import { getFixture, scanFiles } from './utils'

describe('subpackage root util fixture', () => {
  const cwd = getFixture('subpackage-root-util')
  const outDir = path.resolve(cwd, 'dist')

  let ctx: CompilerContext | undefined

  afterEach(async () => {
    try {
      await ctx?.watcherService?.closeAll()
    }
    finally {
      ctx = undefined
      await fs.remove(outDir)
    }
  })

  it('keeps root-level utilities inside the consuming subpackage only', async () => {
    await fs.remove(outDir)

    ctx = await createCompilerContext({
      cwd,
      inlineConfig: {
        build: {
          minify: false,
          outDir: 'dist',
        },
      },
    })

    await ctx.buildService.build()

    const files = await scanFiles(outDir)
    expect(files).toContain('app.js')
    expect(files.some(file => file.startsWith('packageA/'))).toBe(true)

    const sentinel = 'root-only-util'
    const appCode = await fs.readFile(path.join(outDir, 'app.js'), 'utf8')
    expect(appCode).not.toContain(sentinel)

    const sentinelFiles: string[] = []
    for (const file of files) {
      if (!file.endsWith('.js')) {
        continue
      }
      const content = await fs.readFile(path.resolve(outDir, file), 'utf8')
      if (content.includes(sentinel)) {
        sentinelFiles.push(file)
      }
    }

    expect(sentinelFiles.length).toBeGreaterThan(0)
    expect(sentinelFiles.every(file => file.startsWith('packageA/'))).toBe(true)
    expect(sentinelFiles).not.toContain('app.js')
  })

  it('hoists a module consumed only by one sub-package into that sub-package', async () => {
    await fs.remove(outDir)

    ctx = await createCompilerContext({
      cwd,
      inlineConfig: {
        build: {
          minify: false,
          outDir: 'dist',
        },
        weapp: {
          chunks: {
            sharedStrategy: 'hoist',
          },
        },
      },
    })

    await ctx.buildService.build()

    const files = await scanFiles(outDir)
    expect(files).toContain('packageA/common.js')
    expect(files).toContain('common.js')

    const subCommon = await fs.readFile(path.join(outDir, 'packageA/common.js'), 'utf8')
    const mainCommon = await fs.readFile(path.join(outDir, 'common.js'), 'utf8')
    expect(subCommon).toContain('__SUB_SHARED_UTIL_MARKER__')
    expect(subCommon).not.toContain('__MAIN_SHARED_UTIL_MARKER__')
    expect(mainCommon).toContain('__MAIN_SHARED_UTIL_MARKER__')
    expect(mainCommon).not.toContain('__SUB_SHARED_UTIL_MARKER__')

    const fooCode = await fs.readFile(path.join(outDir, 'packageA/pages/foo.js'), 'utf8')
    const barCode = await fs.readFile(path.join(outDir, 'packageA/pages/bar.js'), 'utf8')
    // 同一分包的两个页面共用分包内的 common.js，不再各自内联。
    expect(barCode).not.toContain('__SUB_SHARED_UTIL_MARKER__')
    expect(barCode).toMatch(/require\((['"`])\.\.\/common\.js\1\)/)
    expect(barCode).not.toMatch(/require\((['"`])\.\.\/\.\.\/common\.js\1\)/)
    expect(fooCode).toMatch(/require\((['"`])\.\.\/common\.js\1\)/)
  })

  it('keeps loading shared modules from the main package once both sides consume them', async () => {
    await fs.remove(outDir)

    ctx = await createCompilerContext({
      cwd,
      inlineConfig: {
        build: {
          minify: false,
          outDir: 'dist',
        },
        weapp: {
          chunks: {
            sharedStrategy: 'hoist',
          },
        },
      },
    })

    await ctx.buildService.build()

    const indexCode = await fs.readFile(path.join(outDir, 'pages/index/index.js'), 'utf8')
    const fooCode = await fs.readFile(path.join(outDir, 'packageA/pages/foo.js'), 'utf8')

    expect(indexCode).toMatch(/require\((['"`])\.\.\/\.\.\/common\.js\1\)/)
    expect(indexCode).not.toContain('packageA/common.js')
    // 主包也消费该模块时，分包继续通过主包 common.js 加载。
    expect(fooCode).toMatch(/require\((['"`])\.\.\/\.\.\/common\.js\1\)/)
  })
})
