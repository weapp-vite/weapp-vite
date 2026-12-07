import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { normalize } from 'pathe'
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

  it.skipIf(process.platform === 'win32')('retries typeless configs when the vite temp directory is read-only', async () => {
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
    const viteTempDir = path.join(tempDir, 'node_modules', '.vite-temp')
    await fs.mkdir(viteTempDir, { recursive: true })
    await fs.chmod(viteTempDir, 0o555)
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
    }
    finally {
      errorSpy.mockRestore()
      await fs.chmod(viteTempDir, 0o755)
    }
  })

  it('loads typeless CommonJS-style configs that also import ESM-only dependencies', async () => {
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
    await fs.writeFile(configFile, 'import { value } from "esm-only"\nmodule.exports = { value }\n')

    const loaded = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(loaded?.config).toMatchObject({ value: 'esm-value' })
    expect(normalize(String(loaded?.path))).toBe(normalize(configFile))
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
})
