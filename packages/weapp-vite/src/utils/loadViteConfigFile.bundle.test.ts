import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { normalize } from 'pathe'
import { loadConfigFromFile } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadViteConfigFile } from './loadViteConfigFile'

describe('loadViteConfigFile with the real bundle loader', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map(dir => fs.rm(dir, { recursive: true, force: true })))
  })

  it('keeps CommonJS require resolution for explicit .cjs configs', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.mkdir(path.join(tempDir, 'node_modules'), { recursive: true })
    const pluginFile = path.join(tempDir, 'plugin.cjs')
    await fs.writeFile(pluginFile, 'module.exports = { name: "fixture-plugin" }\n')
    const configFile = path.join(tempDir, 'vite.config.cjs')
    await fs.writeFile(configFile, 'module.exports = { plugin: require.resolve("./plugin.cjs") }\n')

    const loaded = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(normalize(String((loaded?.config as { plugin?: string } | undefined)?.plugin))).toBe(normalize(pluginFile))
    expect(normalize(String(loaded?.path))).toBe(normalize(configFile))
  })

  it('keeps CommonJS require resolution for typeless projects', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({}))
    const pluginFile = path.join(tempDir, 'plugin.cjs')
    await fs.writeFile(pluginFile, 'module.exports = { name: "fixture-plugin" }\n')
    const configFile = path.join(tempDir, 'vite.config.js')
    await fs.writeFile(configFile, 'module.exports = { plugin: require.resolve("./plugin.cjs") }\n')

    const loaded = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(normalize(String((loaded?.config as { plugin?: string } | undefined)?.plugin))).toBe(normalize(pluginFile))
    expect(normalize(String(loaded?.path))).toBe(normalize(configFile))
  })

  it('loads configs whose package.json starts with a UTF-8 BOM', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), `\uFEFF${JSON.stringify({ type: 'module' })}`)
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, 'export default { value: "bom" }\n')

    const loaded = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(loaded?.config).toMatchObject({ value: 'bom' })
    expect(normalize(String(loaded?.path))).toBe(normalize(configFile))
  })

  it('tolerates non-string type fields in package.json', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture', type: 42 }))
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, 'export default { value: "non-string-type" }\n')

    const loaded = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(loaded?.config).toMatchObject({ value: 'non-string-type' })
    expect(normalize(String(loaded?.path))).toBe(normalize(configFile))
  })

  it('skips package.json entries that cannot be read as manifests', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    // Vite 会跳过无法作为清单读取的条目，继续向上查找。
    await fs.mkdir(path.join(tempDir, 'package.json'))
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, 'export default { value: "directory-manifest" }\n')

    const loaded = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(loaded?.config).toMatchObject({ value: 'directory-manifest' })
    expect(normalize(String(loaded?.path))).toBe(normalize(configFile))
  })

  it.skipIf(process.platform === 'win32')('loads typeless configs when the vite temp directory is read-only', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({}))
    const viteTempDir = path.join(tempDir, 'node_modules', '.vite-temp')
    await fs.mkdir(viteTempDir, { recursive: true })
    await fs.chmod(viteTempDir, 0o555)
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, 'export default { value: "typeless" }\n')

    try {
      const loaded = await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )

      expect(loaded?.config).toMatchObject({ value: 'typeless' })
      expect(normalize(String(loaded?.path))).toBe(normalize(configFile))
    }
    finally {
      await fs.chmod(viteTempDir, 0o755)
    }
  })

  it.skipIf(process.platform === 'win32')('retries typeless configs when node_modules is read-only', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'typeless-config-fixture' }))
    const nodeModulesDir = path.join(tempDir, 'node_modules')
    const dependencyDir = path.join(nodeModulesDir, 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: {
        import: './index.js',
      },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'export const value = "esm-value"\n')
    await fs.chmod(nodeModulesDir, 0o555)
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(
      configFile,
      [
        'import { value } from "esm-only"',
        'const pluginName = process.env.WEAPP_TEST_PLUGIN ?? "esm-only"',
        'export default async () => ({ value, dynamicValue: (await import(pluginName)).value })',
        '',
      ].join('\n'),
    )

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const loaded = await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )

      expect(loaded?.config).toMatchObject({ value: 'esm-value', dynamicValue: 'esm-value' })
      expect(normalize(String(loaded?.path))).toBe(normalize(configFile))
      expect(errorSpy).not.toHaveBeenCalled()
      expect((await fs.readdir(tempDir)).filter(entry => entry.startsWith('.weapp-vite-config-'))).toEqual([])
    }
    finally {
      errorSpy.mockRestore()
      await fs.chmod(nodeModulesDir, 0o755)
    }
  })

  it.skipIf(process.platform === 'win32')('retries typeless configs when an existing vite temp directory is read-only', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'typeless-config-fixture' }))
    const nodeModulesDir = path.join(tempDir, 'node_modules')
    const dependencyDir = path.join(nodeModulesDir, 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: {
        import: './index.js',
      },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'export const value = "esm-value"\n')
    // 目录已存在时 Vite 的 mkdir 会成功、写入才失败，因此入口不能留在项目的 .vite-temp 旁。
    const viteTempDir = path.join(nodeModulesDir, '.vite-temp')
    await fs.mkdir(viteTempDir, { mode: 0o555 })
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(
      configFile,
      [
        'import { value } from "esm-only"',
        'const pluginName = process.env.WEAPP_TEST_PLUGIN ?? "esm-only"',
        'export default async () => ({ value, dynamicValue: (await import(pluginName)).value })',
        '',
      ].join('\n'),
    )

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const loaded = await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )

      expect(loaded?.config).toMatchObject({ value: 'esm-value', dynamicValue: 'esm-value' })
      expect(normalize(String(loaded?.path))).toBe(normalize(configFile))
      expect(errorSpy).not.toHaveBeenCalled()
      expect((await fs.readdir(tempDir)).filter(entry => entry.startsWith('.weapp-vite-config-'))).toEqual([])
    }
    finally {
      errorSpy.mockRestore()
      await fs.chmod(viteTempDir, 0o755)
    }
  })

  it('reports missing runtime plugins without leaking the temporary entry', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'typeless-config-fixture' }))
    const nodeModulesDir = path.join(tempDir, 'node_modules')
    const dependencyDir = path.join(nodeModulesDir, 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: {
        import: './index.js',
      },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'export const value = "esm-value"\n')
    const viteTempDir = path.join(nodeModulesDir, '.vite-temp')
    await fs.mkdir(viteTempDir, process.platform === 'win32' ? undefined : { mode: 0o555 })
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(
      configFile,
      [
        'import { value } from "esm-only"',
        'const pluginName = process.env.WEAPP_TEST_PLUGIN ?? "missing-weapp-vite-fixture-plugin"',
        'export default async () => ({ value, dynamicValue: (await import(pluginName)).value })',
        '',
      ].join('\n'),
    )

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      let error: NodeJS.ErrnoException | undefined
      try {
        await loadViteConfigFile(
          { command: 'build', mode: 'production' },
          configFile,
          tempDir,
        )
      }
      catch (cause) {
        error = cause as NodeJS.ErrnoException
      }

      expect(error?.code).toBe('ERR_MODULE_NOT_FOUND')
      expect(error?.message).toContain('missing-weapp-vite-fixture-plugin')
      const logText = [...errorSpy.mock.calls, ...warnSpy.mock.calls].map(call => String(call[0])).join('\n')
      expect(logText).toContain(normalize(configFile))
      for (const text of [logText, error?.message ?? '', error?.stack ?? '']) {
        expect(text).not.toContain('.weapp-vite-config-')
        expect(text).not.toMatch(/timestamp-\d+/)
      }
      expect((await fs.readdir(tempDir)).filter(entry => entry.startsWith('.weapp-vite-config-'))).toEqual([])
    }
    finally {
      errorSpy.mockRestore()
      warnSpy.mockRestore()
      if (process.platform !== 'win32') {
        await fs.chmod(viteTempDir, 0o755)
      }
    }
  })

  it('reports missing runtime plugins from configs under paths with spaces and parentheses', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite load (config) with spaces-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'typeless-config-fixture' }))
    const dependencyDir = path.join(tempDir, 'node_modules', 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: {
        import: './index.js',
      },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'export const value = "esm-value"\n')
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(
      configFile,
      [
        'import { value } from "esm-only"',
        'const pluginName = process.env.WEAPP_TEST_PLUGIN ?? "missing-weapp-vite-fixture-plugin"',
        'export default async () => ({ value, dynamicValue: (await import(pluginName)).value })',
        '',
      ].join('\n'),
    )

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      let error: NodeJS.ErrnoException | undefined
      try {
        await loadViteConfigFile(
          { command: 'build', mode: 'production' },
          configFile,
          tempDir,
        )
      }
      catch (cause) {
        error = cause as NodeJS.ErrnoException
      }

      expect(error?.code).toBe('ERR_MODULE_NOT_FOUND')
      expect(error?.message).toContain('missing-weapp-vite-fixture-plugin')
      const importedFrom = error?.message.match(/imported from (.+)$/m)?.[1]
      expect(importedFrom).toBeDefined()
      expect(normalize(importedFrom!.trim())).toBe(normalize(configFile))
      const logText = [...errorSpy.mock.calls, ...warnSpy.mock.calls].map(call => String(call[0])).join('\n')
      expect(logText).toContain(normalize(configFile))
      for (const text of [logText, error?.message ?? '', error?.stack ?? '']) {
        expect(text).not.toContain('.weapp-vite-config-')
        expect(text).not.toMatch(/timestamp-\d+/)
      }
      expect(normalize(String(error?.stack))).toContain(normalize(configFile))
    }
    finally {
      errorSpy.mockRestore()
      warnSpy.mockRestore()
    }
  })

  it('rewrites temporary bundle URLs when a config function throws after loading', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite load (config) with spaces-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'typeless-config-fixture' }))
    const dependencyDir = path.join(tempDir, 'node_modules', 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: {
        import: './index.js',
      },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'export const value = "esm-value"\n')
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(
      configFile,
      [
        'import { value } from "esm-only"',
        'const config = () => {',
        '  throw new Error("config callback failed " + value)',
        '}',
        'export default config',
        '',
      ].join('\n'),
    )

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      let error: Error | undefined
      try {
        await loadViteConfigFile(
          { command: 'build', mode: 'production' },
          configFile,
          tempDir,
        )
      }
      catch (cause) {
        error = cause as Error
      }

      expect(error?.message).toBe('config callback failed esm-value')
      const stack = normalize(String(error?.stack))
      expect(stack).toContain(normalize(configFile))
      for (const text of [stack]) {
        expect(text).not.toContain('.weapp-vite-config-')
        expect(text).not.toContain('%20')
        expect(text).not.toMatch(/timestamp-\d+/)
      }
      expect((await fs.readdir(tempDir)).filter(entry => entry.startsWith('.weapp-vite-config-'))).toEqual([])
    }
    finally {
      errorSpy.mockRestore()
    }
  })

  it('reports missing runtime plugins when the config directory is a link', async () => {
    const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-link-')))
    tempDirs.push(root)
    const realDir = path.join(root, 'real config')
    await fs.mkdir(realDir, { recursive: true })
    const dependencyDir = path.join(realDir, 'node_modules', 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: {
        import: './index.js',
      },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'export const value = "esm-value"\n')
    await fs.writeFile(path.join(realDir, 'package.json'), JSON.stringify({ name: 'typeless-config-fixture' }))
    await fs.writeFile(
      path.join(realDir, 'vite.config.ts'),
      [
        'import { value } from "esm-only"',
        'const pluginName = process.env.WEAPP_TEST_PLUGIN ?? "missing-weapp-vite-fixture-plugin"',
        'export default async () => ({ value, dynamicValue: (await import(pluginName)).value })',
        '',
      ].join('\n'),
    )
    const linkDir = path.join(root, 'linked config')
    await fs.symlink(realDir, linkDir, process.platform === 'win32' ? 'junction' : 'dir')
    const configFile = path.join(linkDir, 'vite.config.ts')

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      let error: NodeJS.ErrnoException | undefined
      try {
        await loadViteConfigFile(
          { command: 'build', mode: 'production' },
          configFile,
          linkDir,
        )
      }
      catch (cause) {
        error = cause as NodeJS.ErrnoException
      }

      expect(error?.code).toBe('ERR_MODULE_NOT_FOUND')
      expect(error?.message).toContain('missing-weapp-vite-fixture-plugin')
      // Node 按真实路径报告 bundle，异常仍需映射回调用方给出的配置路径。
      const importedFrom = error?.message.match(/imported from (.+)$/m)?.[1]
      expect(importedFrom).toBeDefined()
      expect(normalize(importedFrom!.trim())).toBe(normalize(configFile))
      const logText = [...errorSpy.mock.calls, ...warnSpy.mock.calls].map(call => String(call[0])).join('\n')
      for (const text of [logText, error?.message ?? '', error?.stack ?? '']) {
        expect(text).not.toContain('.weapp-vite-config-')
        expect(text).not.toMatch(/timestamp-\d+/)
      }
      expect((await fs.readdir(realDir)).filter(entry => entry.startsWith('.weapp-vite-config-'))).toEqual([])
    }
    finally {
      errorSpy.mockRestore()
      warnSpy.mockRestore()
    }
  })

  it.each([
    'module.exports = { value }',
    'exports.value = value',
    'export default { value, plugin: require.resolve("./plugin.cjs") }',
    'export default { value, plugin: require("./plugin.cjs") }',
    'export default { value, require }',
    'class Plugin extends (require.resolve("./plugin.cjs"), class {}) {} export default { value, Plugin }',
    'declare const require: NodeRequire; export default { value, plugin: require.resolve("./plugin.cjs") }',
    'import type { require } from "missing-types"; export default { value, plugin: require.resolve("./plugin.cjs") }',
    'function scoped(require: unknown) { return require }\nexport default { value, plugin: require.resolve("./plugin.cjs"), scoped }',
  ])('rejects CommonJS globals during the ESM retry: %s', async (body) => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'typeless-config-fixture' }))
    const dependencyDir = path.join(tempDir, 'node_modules', 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: {
        import: './index.js',
      },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'export const value = "esm-value"\n')
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(path.join(tempDir, 'plugin.cjs'), 'module.exports = {}')
    await fs.writeFile(configFile, `import { value } from "esm-only"\n${body}\n`)

    await expect(loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )).rejects.toThrow(/createRequire\(import.meta.url\)/)
    expect((await fs.readdir(tempDir)).filter(name => name.startsWith('.weapp-vite-config-'))).toEqual([])
  })

  it.each([
    'type R = typeof require; export default { value }',
    'exports: for (let i = 0; i < 1; i++) { break exports } export default { value }',
    'declare const require: NodeRequire; export default { value }',
    'import type { require } from "missing-types"; export default { value }',
    'import { require as option } from "./helper"; export default { value, option }',
    'import { module as option } from "./helper"; export default { value, option }',
    'import { exports as option } from "./helper"; export default { value, option }',
    'export { require as option } from "./helper"; export default { value }',
    'class Parent {} class Child extends Parent {} export default { value, Child }',
    'class Plugin extends ((require: unknown) => class {})(1) {} export default { value, Plugin }',
    'interface Child extends require {} export default { value }',
    'const options: any = { module: "selected" }; const { module: selected } = options; export default { value, selected }',
    'import type * as module from "vite"; class MyPlugin implements module.Plugin { name = "my-plugin" }; export default { value, MyPlugin }',
  ])('allows ESM bindings and erased syntax during the ESM retry: %s', async (body) => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), '{}')
    const dependencyDir = path.join(tempDir, 'node_modules', 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: { import: './index.js' },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'export const value = "esm-value"')
    await fs.writeFile(path.join(tempDir, 'helper.ts'), 'export const require = 1; export const module = 2; export const exports = 3')
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, `import { value } from "esm-only"\n${body}`)
    const loaded = await loadViteConfigFile({ command: 'build', mode: 'production' }, configFile, tempDir)
    expect(loaded?.config).toMatchObject({ value: 'esm-value' })
  })

  it('does not promise CommonJS globals in local helper modules during the ESM retry', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'typeless-config-fixture' }))
    const dependencyDir = path.join(tempDir, 'node_modules', 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: { import: './index.js' },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'export const value = "esm-value"\n')
    await fs.writeFile(path.join(tempDir, 'plugin.cjs'), 'module.exports = {}')
    await fs.writeFile(path.join(tempDir, 'helper.ts'), 'export const plugin = require.resolve("./plugin.cjs")\n')
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, [
      'import { value } from "esm-only"',
      'import { plugin } from "./helper"',
      'export default { value, plugin }',
    ].join('\n'))

    await expect(loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )).rejects.toThrow(/Cannot find module.*plugin\.cjs/)
  })

  it('removes isolated directories left by terminated processes during real loads', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'typeless-config-fixture' }))
    const dependencyDir = path.join(tempDir, 'node_modules', 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: {
        import: './index.js',
      },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'export const value = "esm-value"\n')
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, 'import { value } from "esm-only"\nexport default { value }\n')

    const staleDir = path.join(tempDir, '.weapp-vite-config-31337-11111111-1111-4111-8111-111111111111')
    await fs.mkdir(staleDir, { recursive: true })
    await fs.writeFile(path.join(staleDir, '.weapp-vite-owner'), '31337')
    const unmarkedDir = path.join(tempDir, '.weapp-vite-config-31337-22222222-2222-4222-8222-222222222222')
    await fs.mkdir(unmarkedDir, { recursive: true })
    const killSpy = vi.spyOn(process, 'kill').mockImplementation(((pid: number) => {
      if (pid === 31337) {
        throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' })
      }
      return true
    }) as typeof process.kill)

    try {
      const loaded = await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )

      expect(loaded?.config).toMatchObject({ value: 'esm-value' })
      await expect(fs.access(staleDir)).rejects.toThrow()
      // 没有归属标记的同前缀目录不是本加载器创建的，必须保留。
      await expect(fs.access(unmarkedDir)).resolves.toBeUndefined()
      const leftovers = (await fs.readdir(tempDir)).filter(name => name.startsWith('.weapp-vite-config-'))
      expect(leftovers).toEqual([path.basename(unmarkedDir)])
    }
    finally {
      killSpy.mockRestore()
    }
  })

  it('reports a missing default export without exposing the temporary entry', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'typeless-config-fixture' }))
    const dependencyDir = path.join(tempDir, 'node_modules', 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: {
        import: './index.js',
      },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'export const value = "esm-value"\n')
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, 'import { value } from "esm-only"\nexport const named = value\n')

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      let error: Error | undefined
      try {
        await loadViteConfigFile(
          { command: 'build', mode: 'production' },
          configFile,
          tempDir,
        )
      }
      catch (cause) {
        error = cause as Error
      }

      expect(error?.message).toContain('config must export or return an object.')
      const logText = [...errorSpy.mock.calls, ...warnSpy.mock.calls].map(call => String(call[0])).join('\n')
      expect(logText).toContain(normalize(configFile))
      const diagnostics = [logText, error?.message ?? '', error?.stack ?? '']
      expect(diagnostics.join('\n')).not.toContain('.weapp-vite-config-')
    }
    finally {
      errorSpy.mockRestore()
      warnSpy.mockRestore()
    }
  })

  it('loads an import-only ESM dependency from a typeless TypeScript config', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'typeless-config-fixture' }))
    const dependencyDir = path.join(tempDir, 'node_modules', 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: {
        import: './index.js',
      },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'export const value = "esm-value"\n')
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, 'import { value } from "esm-only"\nexport default { value }\n')

    // 先确认原始 Vite bundle 在这种项目形态下确实失败，重试路径才有被覆盖。
    await expect(loadConfigFromFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
      'silent',
      undefined,
      'bundle',
    )).rejects.toThrow(/is ESM only but it was tried to load by `require`/)

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const loaded = await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )

      expect(loaded?.config).toMatchObject({ value: 'esm-value' })
      expect(normalize(String(loaded?.path))).toBe(normalize(configFile))
      expect(errorSpy).not.toHaveBeenCalled()
    }
    finally {
      errorSpy.mockRestore()
    }
  })

  it('keeps config module paths inside typeless configs loaded through the ESM retry', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-real-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'typeless-config-fixture' }))
    const dependencyDir = path.join(tempDir, 'node_modules', 'esm-only')
    await fs.mkdir(dependencyDir, { recursive: true })
    await fs.writeFile(path.join(dependencyDir, 'package.json'), JSON.stringify({
      name: 'esm-only',
      type: 'module',
      exports: {
        import: './index.js',
      },
    }))
    await fs.writeFile(path.join(dependencyDir, 'index.js'), 'await Promise.resolve()\nexport const value = "esm-value"\n')
    const helperDir = path.join(tempDir, 'nested')
    await fs.mkdir(helperDir, { recursive: true })
    await fs.writeFile(path.join(tempDir, 'plugin.cjs'), 'module.exports = {}')
    await fs.writeFile(path.join(helperDir, 'plugin.cjs'), 'module.exports = {}')
    await fs.writeFile(path.join(helperDir, 'helper.ts'), [
      'import { createRequire } from "node:module"',
      'const require = createRequire(import.meta.url)',
      'export const helperDir = __dirname',
      'export const helperPlugin = require.resolve("./plugin.cjs")',
    ].join('\n'))
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, [
      'import { value } from "esm-only"',
      'import { helperDir, helperPlugin } from "./nested/helper"',
      'import { createRequire } from "node:module"',
      'const require = createRequire(import.meta.url)',
      'export default {',
      '  value,',
      '  configDir: __dirname,',
      '  configFile: __filename,',
      '  metaDir: import.meta.dirname,',
      '  metaFile: import.meta.filename,',
      '  helperDir,',
      '  helperPlugin,',
      '  ownPlugin: require.resolve("./plugin.cjs"),',
      '  labels: { require: "require.resolve", module: "module.exports", exports: "exports" },',
      '}',
    ].join('\n'))

    const loaded = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    const config = loaded?.config as Record<string, string>
    expect(config.value).toBe('esm-value')
    expect(normalize(config.configDir)).toBe(normalize(tempDir))
    expect(normalize(config.configFile)).toBe(normalize(configFile))
    expect(normalize(config.metaDir)).toBe(normalize(tempDir))
    expect(normalize(config.metaFile)).toBe(normalize(configFile))
    // 本地辅助模块在临时入口打包后仍应看到自己的目录。
    expect(normalize(config.helperDir)).toBe(normalize(helperDir))
    expect(normalize(config.helperPlugin)).toBe(normalize(path.join(helperDir, 'plugin.cjs')))
    expect(normalize(config.ownPlugin)).toBe(normalize(path.join(tempDir, 'plugin.cjs')))
  })
})
