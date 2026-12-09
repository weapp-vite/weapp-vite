import type { MutableCompilerContext } from '../../../../context'
import picomatch from 'picomatch'
import { createLogger } from 'vite'
import { expect, it, vi } from 'vitest'
import { mergeMiniprogram } from './miniprogram'

vi.mock('./plugins', async importOriginal => ({
  ...await importOriginal<typeof import('./plugins')>(),
  arrangePlugins: vi.fn(),
}))

it.each([
  { cwd: '/project', output: undefined, emitted: '/project/dist/index.js' },
  { cwd: '/project', output: 'dist-plugin', emitted: '/project/dist-plugin/index.js' },
  { cwd: '/project', output: '/project/dist/plugin', emitted: '/project/dist/plugin/index.js' },
  { cwd: '/project', output: '/output/plugin', emitted: '/output/plugin/index.js' },
  { cwd: 'C:/project', output: 'D:/plugin-output', emitted: 'D:/plugin-output/index.js' },
])('excludes emitted files from watch when output is $output in $cwd', ({ cwd, output, emitted }) => {
  const result = mergeMiniprogram({
    ctx: { configService: { platform: 'weapp' } } as MutableCompilerContext,
    subPackageMeta: undefined,
    config: { build: { watch: { exclude: ['**/custom-ignore/**'] } } },
    cwd,
    srcRoot: 'src',
    mpDistRoot: output,
    packageJson: undefined,
    isDev: true,
    applyRuntimePlatform: vi.fn(),
    injectBuiltinAliases: vi.fn(),
    getDefineImportMetaEnv: () => ({}),
    setOptions: vi.fn(),
    oxcRolldownPlugin: undefined,
  })
  const watch = result.build?.watch
  expect(watch).toBeTruthy()
  if (!watch) {
    throw new Error('Expected a development watcher')
  }
  const excluded = picomatch([watch.exclude].flat().filter((pattern): pattern is string => typeof pattern === 'string'))
  expect(excluded(emitted)).toBe(true)
  expect(excluded(`${cwd}/custom-ignore/generated.js`)).toBe(true)
  expect(excluded(`${cwd}/src/index.ts`)).toBe(false)
  expect(excluded(`${cwd}/shared/message.ts`)).toBe(false)
})

it.each([false, true])('warns only for unsupported build.watch.chokidar keys: %s', (unsupported) => {
  const logger = createLogger('silent')
  const warn = vi.spyOn(logger, 'warn')
  const result = mergeMiniprogram({
    ctx: { configService: { platform: 'weapp' } } as MutableCompilerContext,
    config: { customLogger: logger, build: { watch: { chokidar: { usePolling: true, interval: 25, ...(unsupported ? { depth: 2, cwd: '/project' } : {}) } } } },
    cwd: '/project',
    srcRoot: 'src',
    subPackageMeta: undefined,
    packageJson: undefined,
    isDev: true,
    applyRuntimePlatform: vi.fn(),
    injectBuiltinAliases: vi.fn(),
    getDefineImportMetaEnv: () => ({}),
    setOptions: vi.fn(),
    oxcRolldownPlugin: undefined,
  })
  expect(result.build?.watch?.watcher).toBeUndefined()
  expect(result.build?.watch?.chokidar).toMatchObject({ usePolling: true, interval: 25 })
  if (unsupported) {
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/depth、cwd.*server.watch.*build.watch.exclude/))
  }
  else {
    expect(warn).not.toHaveBeenCalled()
  }
})
