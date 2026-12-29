import { platform } from 'node:os'
import { fs } from '@weapp-core/shared/fs'
import { posix as path } from 'pathe'
import { assert, expect, vi } from 'vitest'
import { bundleRequire } from '@/index'

const isWin = platform() === 'win32'
it('main', async () => {
  const { mod } = await bundleRequire({
    cwd: __dirname,
    filepath: './fixture/input.ts',
  })
  assert.equal(mod.default.a.filename.endsWith('a.ts'), true)
  // assert.deepEqual(dependencies, ['test/fixture/a.ts', 'test/fixture/input.ts'])
})

it('loads user defines without invalid or deprecated Rolldown options', async () => {
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const { mod } = await bundleRequire({
      cwd: __dirname,
      filepath: './fixture/input.ts',
      source: 'export default { value: __CONFIG_VALUE__, filename: __filename }',
      rolldownOptions: {
        input: { transform: { define: { __CONFIG_VALUE__: '42' } } },
      },
    })
    expect(mod.default.value).toBe(42)
    expect(mod.default.filename.endsWith('input.ts')).toBe(true)
    expect(warnSpy.mock.calls.flat().join('\n')).not.toMatch(/inlineDynamicImports|Unknown input options/)
  }
  finally {
    warnSpy.mockRestore()
  }
})

it('preserveTemporaryFile', async () => {
  await bundleRequire({
    filepath: path.join(
      __dirname,
      './fixture/preserve-temporary-file/input.ts',
    ),
    preserveTemporaryFile: true,
    getOutputFile: () => {
      return path.resolve(__dirname, './fixture/preserve-temporary-file/input.bundled.mjs')
    },
  })
  const outputFile = path.join(
    __dirname,
    './fixture/preserve-temporary-file/input.bundled.mjs',
  )
  assert.equal(fs.existsSync(outputFile), true)
  fs.unlinkSync(outputFile)
})

it('ignore node_modules', async () => {
  try {
    await bundleRequire({
      filepath: path.join(__dirname, './fixture/ignore-node_modules/input.ts'),
    })
  }
  catch (error: any) {
    assert.equal(error.code, 'ERR_MODULE_NOT_FOUND')
  }
})

it('resolves tsconfig paths even with a conflicting legacy resolve option', async () => {
  const cwd = path.join(__dirname, './fixture/resolve-tsconfig-paths')
  const options = { cwd, filepath: './input.ts' }
  const { mod } = await bundleRequire(options)
  assert.equal(mod.foo, 'foo')

  const resolve = { tsconfigFilename: path.resolve(__dirname, '../tsconfig.json') }
  const explicit = await bundleRequire({
    ...options,
    tsconfig: path.join(cwd, 'tsconfig.json'),
    rolldownOptions: { input: { resolve } },
  })
  expect(explicit.mod.foo).toBe('foo')
  expect(resolve.tsconfigFilename).toBe(path.resolve(__dirname, '../tsconfig.json'))
})

it('collects nested dependencies', async () => {
  const { dependencies } = await bundleRequire({
    filepath: path.join(__dirname, './fixture/dependency-graph/input.ts'),
    cwd: __dirname,
  })
  const normalized = dependencies.map(dep => dep.replaceAll('\\', '/'))
  assert.equal(
    normalized.some(dep => dep.endsWith('fixture/dependency-graph/level-one.ts')),
    true,
  )
  assert.equal(
    normalized.some(dep => dep.endsWith('fixture/dependency-graph/level-two.ts')),
    true,
  )
  assert.equal(
    normalized.some(dep => dep.endsWith('fixture/dependency-graph/level-dynamic.ts')),
    true,
  )
})

it('accepts absolute filepath without cwd', async () => {
  const absolutePath = path.join(__dirname, './fixture/input.ts')
  const { mod } = await bundleRequire({
    filepath: absolutePath,
  })
  assert.equal(mod.default.a.filename.endsWith('a.ts'), true)
})

it.skipIf(isWin)('replace import.meta.url', async () => {
  const dir = path.join(__dirname, './fixture/replace-path')
  const { mod } = await bundleRequire({
    filepath: path.join(dir, 'input.ts'),
    cwd: dir,
  })
  assert.equal(mod.dir.replaceAll('\\', '/'), dir.replaceAll('\\', '/'))
  assert.equal(mod.file.replaceAll('\\', '/'), path.join(dir, 'input.ts').replaceAll('\\', '/'))
  assert.equal(mod.importMetaUrl.replaceAll('\\', '/'), `file://${path.join(dir, 'input.ts')}`.replaceAll('\\', '/'))
})

it.skip('custom readFile', async () => {
  const { mod } = await bundleRequire({
    filepath: '/tmp/foo.ts',
    rolldownOptions: {

    },
    // readFile: (filepath) => {
    //   return `export default "${filepath}"`
    // },
  })
  assert.equal(mod.default, '/tmp/foo.ts')
})

it('loads overridden entry source without changing filepath semantics', async () => {
  const entry = path.join(__dirname, './fixture/input.ts')
  const { mod } = await bundleRequire({
    filepath: entry,
    source: [
      `import * as a from './a'`,
      '',
      'export default {',
      '  a,',
      '  filename: __filename,',
      '  dirname: __dirname,',
      '}',
      '',
    ].join('\n'),
  })

  expect(mod.default.a.filename.endsWith('a.ts')).toBe(true)
  expect(mod.default.filename.replaceAll('\\', '/')).toBe(entry.replaceAll('\\', '/'))
  expect(mod.default.dirname.replaceAll('\\', '/')).toBe(path.dirname(entry).replaceAll('\\', '/'))
})

it('does not mutate the caller options object', async () => {
  const options = {
    filepath: './fixture/input.ts',
    cwd: __dirname,
  }
  await bundleRequire(options)
  assert.deepEqual(options, {
    filepath: './fixture/input.ts',
    cwd: __dirname,
  })
})

it('throws when tsconfig paths support is disabled', async () => {
  await expect(
    bundleRequire({
      filepath: path.join(__dirname, './fixture/resolve-tsconfig-paths/input.ts'),
      cwd: path.join(__dirname, './fixture/resolve-tsconfig-paths'),
      tsconfig: false,
    }),
  ).rejects.toThrow()
})
