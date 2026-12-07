import type { Logger } from 'vite'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { normalize } from 'pathe'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { getDefaultViteConfigLoader, loadViteConfigFile, TYPELESS_PACKAGE_JSON_WARNING_CODE } from './loadViteConfigFile'

const loadConfigFromFileMock = vi.hoisted(() => vi.fn())

function createEsmOnlyRequireError() {
  return new Error('Failed to resolve "esm-only". This package is ESM only but it was tried to load by `require`. See https://vite.dev/guide/troubleshooting.html#this-package-is-esm-only for more details.')
}

vi.mock('vite', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vite')>()
  return {
    ...actual,
    loadConfigFromFile: loadConfigFromFileMock,
  }
})

describe('loadViteConfigFile', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    loadConfigFromFileMock.mockReset()
    await Promise.all(tempDirs.splice(0).map(dir => fs.rm(dir, { recursive: true, force: true })))
  })

  it('uses native loading by default on Node', () => {
    expect(getDefaultViteConfigLoader()).toBe('native')
  })

  it('does not rewrite weapp-vite subpath imports to workspace dist files', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ type: 'module' }))

    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(
      configFile,
      `import { defineAppJson } from 'weapp-vite/json'

export default {
  plugins: [defineAppJson({})],
}
`,
    )

    loadConfigFromFileMock.mockResolvedValueOnce({
      config: {},
      path: configFile,
      dependencies: [configFile],
    })

    await loadViteConfigFile(
      { command: 'serve', mode: 'development' },
      configFile,
      tempDir,
    )

    expect(loadConfigFromFileMock).toHaveBeenCalledTimes(1)
    expect(loadConfigFromFileMock).toHaveBeenCalledWith(
      { command: 'serve', mode: 'development' },
      configFile,
      tempDir,
      undefined,
      undefined,
      'bundle',
    )
  })

  it('resolves the default vite config file from configRoot', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)

    const configFile = path.join(tempDir, 'vite.config.mts')
    await fs.writeFile(configFile, 'export default {}')

    loadConfigFromFileMock.mockResolvedValueOnce({
      config: {},
      path: configFile,
      dependencies: [configFile],
    })

    await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      undefined,
      tempDir,
    )

    expect(loadConfigFromFileMock).toHaveBeenCalledWith(
      { command: 'build', mode: 'production' },
      normalize(configFile),
      tempDir,
      undefined,
      undefined,
      'bundle',
    )
  })

  it('preserves an explicitly provided config loader', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)

    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    loadConfigFromFileMock.mockResolvedValueOnce({
      config: {},
      path: configFile,
      dependencies: [configFile],
    })

    await loadViteConfigFile(
      { command: 'serve', mode: 'development' },
      configFile,
      tempDir,
      undefined,
      undefined,
      'runner',
    )

    expect(loadConfigFromFileMock).toHaveBeenCalledWith(
      { command: 'serve', mode: 'development' },
      configFile,
      tempDir,
      undefined,
      undefined,
      'runner',
    )
  })

  it('passes a custom Vite log level when provided', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)

    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    loadConfigFromFileMock.mockResolvedValueOnce({
      config: {},
      path: configFile,
      dependencies: [configFile],
    })

    await loadViteConfigFile(
      { command: 'build', mode: 'development' },
      configFile,
      tempDir,
      undefined,
      undefined,
      'native',
      undefined,
      'silent',
    )

    expect(loadConfigFromFileMock).toHaveBeenCalledWith(
      { command: 'build', mode: 'development' },
      configFile,
      tempDir,
      'silent',
      undefined,
      'native',
    )
  })

  it('suppresses selected process warnings only during config loading', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)

    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    const emitWarningSpy = vi.spyOn(process, 'emitWarning')
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      process.emitWarning('typeless', { code: TYPELESS_PACKAGE_JSON_WARNING_CODE })
      process.emitWarning('other warning', { code: 'OTHER_WARNING' })
      process.emitWarning('unclassified warning')
      return {
        config: {},
        path: configFile,
        dependencies: [configFile],
      }
    })

    await loadViteConfigFile(
      { command: 'serve', mode: 'development' },
      configFile,
      tempDir,
      undefined,
      undefined,
      'native',
      [TYPELESS_PACKAGE_JSON_WARNING_CODE],
    )

    expect(emitWarningSpy).toHaveBeenCalledTimes(2)
    expect(emitWarningSpy).toHaveBeenNthCalledWith(1, 'other warning', { code: 'OTHER_WARNING' }, undefined)
    expect(emitWarningSpy).toHaveBeenNthCalledWith(2, 'unclassified warning', undefined, undefined)
  })

  it('restores the native warning suppression env after concurrent bundle loads', async () => {
    const tempDirA = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    const tempDirB = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDirA, tempDirB)

    const configFileA = path.join(tempDirA, 'vite.config.ts')
    const configFileB = path.join(tempDirB, 'vite.config.ts')
    await fs.writeFile(configFileA, 'export default {}')
    await fs.writeFile(configFileB, 'export default {}')

    const suppressionKey = 'VITE_CONFIG_NATIVE_IGNORE_WARNING'
    delete process.env[suppressionKey]
    let releaseSlowLoad = () => {}
    const slowLoad = new Promise<void>((resolve) => {
      releaseSlowLoad = resolve
    })
    const wrapperTargetsConfigA = async (target: string) => {
      if (normalize(target) === normalize(configFileA)) {
        return true
      }
      const source = await fs.readFile(target, 'utf8')
      return source.includes(path.resolve(configFileA).replaceAll('\\', '/'))
    }
    loadConfigFromFileMock.mockImplementation(async (_configEnv, target: string) => {
      if (await wrapperTargetsConfigA(target)) {
        return { config: {}, path: configFileA, dependencies: [configFileA] }
      }
      await slowLoad
      return { config: {}, path: configFileB, dependencies: [configFileB] }
    })

    const first = loadViteConfigFile({ command: 'serve', mode: 'development' }, configFileA, tempDirA)
    const second = loadViteConfigFile({ command: 'serve', mode: 'development' }, configFileB, tempDirB)
    expect(process.env[suppressionKey]).toBe('true')

    await first
    expect(process.env[suppressionKey]).toBe('true')
    releaseSlowLoad()
    await second
    expect(process.env[suppressionKey]).toBeUndefined()
  })

  it('loads typeless TypeScript configs through a temporary ESM entry after an ESM-only failure', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.mkdir(path.join(tempDir, 'node_modules'), { recursive: true })
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    let wrapperPath: string | undefined
    let wrapperSource: string | undefined
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      wrapperPath = target
      wrapperSource = await fs.readFile(target, 'utf8')
      return { config: { weapp: {} }, path: target, dependencies: [target, configFile] }
    })

    const loaded = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(loadConfigFromFileMock.mock.calls[0]?.[1]).toBe(configFile)
    expect(wrapperPath).toBeDefined()
    const resolvedWrapperPath = String(wrapperPath)
    expect(resolvedWrapperPath).toContain(normalize(path.join(tempDir, 'node_modules', '.vite-temp')))
    expect(path.extname(resolvedWrapperPath)).toBe('.mts')
    expect(String(wrapperSource)).toContain(path.resolve(configFile).replaceAll('\\', '/'))
    expect(loaded?.path).toBe(configFile)
    expect(loaded?.dependencies).toEqual([configFile])
    await expect(fs.access(resolvedWrapperPath)).rejects.toThrow()
  })

  it('leaves typeless configs on their original path when the original load succeeds', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.js')
    await fs.writeFile(configFile, 'module.exports = {}')

    loadConfigFromFileMock.mockResolvedValueOnce({
      config: {},
      path: configFile,
      dependencies: [configFile],
    })

    await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(loadConfigFromFileMock).toHaveBeenCalledTimes(1)
    expect(loadConfigFromFileMock.mock.calls[0]?.[1]).toBe(configFile)
  })

  it('does not retry typeless configs for unrelated bundle failures', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    const failure = new Error('failed to bundle config')
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw failure
    })

    await expect(loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )).rejects.toBe(failure)
    expect(loadConfigFromFileMock).toHaveBeenCalledTimes(1)
  })

  it('discards the failed original load log when the ESM retry succeeds', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, _target, _root, _level, customLogger) => {
      customLogger.error(`failed to load config from ${configFile}`)
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      return { config: {}, path: target, dependencies: [target] }
    })

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )
      expect(errorSpy).not.toHaveBeenCalled()
    }
    finally {
      errorSpy.mockRestore()
    }
  })

  it('falls back to the config directory when the vite temp directory cannot be created', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.mkdir(path.join(tempDir, 'node_modules'), { recursive: true })
    await fs.writeFile(path.join(tempDir, 'node_modules', '.vite-temp'), 'blocked')
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    let wrapperPath: string | undefined
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      wrapperPath = target
      return { config: {}, path: target, dependencies: [target] }
    })

    await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(wrapperPath).toBeDefined()
    const resolvedWrapperPath = String(wrapperPath)
    const wrapperDir = path.dirname(resolvedWrapperPath)
    expect(path.extname(resolvedWrapperPath)).toBe('.mts')
    // Vite 把最终 bundle 写在入口同目录，回退入口必须留在配置目录以保留项目依赖解析。
    expect(normalize(wrapperDir)).toBe(normalize(tempDir))
    await expect(fs.access(resolvedWrapperPath)).rejects.toThrow()
  })

  it('continues past node_modules entries that cannot be statted', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    // 自引用链接会让 stat 失败；与 Vite 一致，视为不存在并继续向上查找。
    const nodeModulesLink = path.join(tempDir, 'node_modules')
    await fs.symlink(nodeModulesLink, nodeModulesLink, process.platform === 'win32' ? 'junction' : 'dir')
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    let wrapperPath: string | undefined
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      wrapperPath = target
      return { config: {}, path: target, dependencies: [target] }
    })

    await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(path.extname(String(wrapperPath))).toBe('.mts')
    await expect(fs.access(String(wrapperPath))).rejects.toThrow()
  })

  it('rewrites the temporary entry path in Vite diagnostics', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.mkdir(path.join(tempDir, 'node_modules'), { recursive: true })
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    let wrapperPath: string | undefined
    let logger: Logger | undefined
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string, _root, _level, customLogger) => {
      wrapperPath = target
      logger = customLogger
      return { config: {}, path: target, dependencies: [target] }
    })

    await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(wrapperPath).toBeDefined()
    expect(logger).toBeDefined()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      logger?.error(`failed to load config from ${String(wrapperPath)}`)
      const printed = String(errorSpy.mock.calls[0]?.[0])
      expect(printed).toContain(normalize(configFile))
      expect(printed).not.toContain(String(wrapperPath))
    }
    finally {
      errorSpy.mockRestore()
    }
  })

  it('rewrites the temporary entry path when the config path contains replacement patterns', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-$&-'))
    tempDirs.push(tempDir)
    await fs.mkdir(path.join(tempDir, 'node_modules'), { recursive: true })
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    let wrapperPath: string | undefined
    let logger: Logger | undefined
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string, _root, _level, customLogger) => {
      wrapperPath = target
      logger = customLogger
      return { config: {}, path: target, dependencies: [target] }
    })

    await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      logger?.error(`failed to load config from ${String(wrapperPath)}`)
      const printed = String(errorSpy.mock.calls[0]?.[0])
      expect(printed).toContain(normalize(configFile))
      expect(printed).not.toContain(String(wrapperPath))
    }
    finally {
      errorSpy.mockRestore()
    }
  })

  it('loads ESM projects from the original config path', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ type: 'module' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    loadConfigFromFileMock.mockResolvedValueOnce({
      config: {},
      path: configFile,
      dependencies: [configFile],
    })

    await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(loadConfigFromFileMock).toHaveBeenCalledWith(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
      undefined,
      undefined,
      'bundle',
    )
  })

  it('leaves missing config paths to Vite', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    const configFile = path.join(tempDir, 'missing.config.ts')

    loadConfigFromFileMock.mockResolvedValueOnce(null)

    await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(loadConfigFromFileMock).toHaveBeenCalledWith(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
      undefined,
      undefined,
      'bundle',
    )
  })

  it('leaves an absent implicit config path to Vite', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)

    loadConfigFromFileMock.mockResolvedValueOnce(null)

    await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      undefined,
      tempDir,
    )

    expect(loadConfigFromFileMock).toHaveBeenCalledWith(
      { command: 'build', mode: 'production' },
      undefined,
      tempDir,
      undefined,
      undefined,
      'bundle',
    )
  })

  it('reports the original config path when the temporary ESM entry fails', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    let wrapperPath: string | undefined
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      wrapperPath = target
      throw new Error(`failed to load config from ${target}`)
    })

    await expect(loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )).rejects.toThrow(normalize(configFile))
    expect(wrapperPath).toBeDefined()
    expect(wrapperPath).not.toBe(configFile)
    await expect(fs.access(String(wrapperPath))).rejects.toThrow()
  })

  it('filters the real path of the temporary entry from dependencies', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.mkdir(path.join(tempDir, 'node_modules'), { recursive: true })
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      return {
        config: {},
        path: target,
        dependencies: [await fs.realpath(target), configFile],
      }
    })

    const loaded = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(loaded?.dependencies).toEqual([configFile])
  })

  it('keeps frozen config errors intact when rewriting the temporary entry', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    const frozenError = Object.freeze(new Error('original config failure'))
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw frozenError
    })

    const failure = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    ).catch((error: unknown) => error)

    expect(failure).toBe(frozenError)
    expect((failure as Error).message).toBe('original config failure')
  })

  it('preserves non-error config failures from the temporary ESM entry', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    const configFailure = { code: 'CONFIG_FAILED' }
    loadConfigFromFileMock.mockImplementationOnce(() => {
      throw configFailure
    })

    await expect(loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )).rejects.toBe(configFailure)
  })

  it('keeps explicit CommonJS configs on their original path', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.mkdir(path.join(tempDir, 'node_modules'), { recursive: true })
    const configFile = path.join(tempDir, 'weapp-vite.config.cjs')
    await fs.writeFile(configFile, 'module.exports = {}')

    loadConfigFromFileMock.mockResolvedValueOnce({
      config: {},
      path: configFile,
      dependencies: [configFile],
    })

    await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(loadConfigFromFileMock).toHaveBeenCalledWith(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
      undefined,
      undefined,
      'bundle',
    )
  })

  it('keeps configs in an explicit CommonJS package on their original path', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.mkdir(path.join(tempDir, 'node_modules'), { recursive: true })
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ type: 'commonjs' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.js')
    await fs.writeFile(configFile, 'module.exports = {}')

    loadConfigFromFileMock.mockResolvedValueOnce({
      config: {},
      path: configFile,
      dependencies: [configFile],
    })

    await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )

    expect(loadConfigFromFileMock).toHaveBeenCalledWith(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
      undefined,
      undefined,
      'bundle',
    )
  })

  it('rewrites the temporary ESM entry inside error stacks', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    let wrapperPath: string | undefined
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      wrapperPath = target
      const error = new Error('failed to load config')
      error.stack = `Error: failed to load config\n    at ${target}:1:1`
      throw error
    })

    const failure = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    ).catch((error: unknown) => error)

    expect(wrapperPath).toBeDefined()
    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toBe('failed to load config')
    expect(String((failure as Error).stack)).toContain(normalize(configFile))
    expect(String((failure as Error).stack)).not.toContain(String(wrapperPath))
  })

  it('restores an existing native warning suppression env value after bundle loads', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')
    const suppressionKey = 'VITE_CONFIG_NATIVE_IGNORE_WARNING'
    process.env[suppressionKey] = 'preserved'

    try {
      loadConfigFromFileMock.mockResolvedValueOnce({
        config: {},
        path: configFile,
        dependencies: [configFile],
      })

      await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )

      expect(process.env[suppressionKey]).toBe('preserved')
    }
    finally {
      delete process.env[suppressionKey]
    }
  })

  it('suppresses selected warning codes carried by error instances', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    const configFile = path.join(tempDir, 'vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    const emitWarningSpy = vi.spyOn(process, 'emitWarning')
    try {
      loadConfigFromFileMock.mockImplementationOnce(async () => {
        process.emitWarning(Object.assign(new Error('typeless'), { code: TYPELESS_PACKAGE_JSON_WARNING_CODE }))
        return {
          config: {},
          path: configFile,
          dependencies: [configFile],
        }
      })

      await loadViteConfigFile(
        { command: 'serve', mode: 'development' },
        configFile,
        tempDir,
        undefined,
        undefined,
        'native',
        [TYPELESS_PACKAGE_JSON_WARNING_CODE],
      )

      expect(emitWarningSpy).not.toHaveBeenCalled()
    }
    finally {
      emitWarningSpy.mockRestore()
    }
  })
})
