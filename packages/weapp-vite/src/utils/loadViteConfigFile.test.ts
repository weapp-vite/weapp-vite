import type { Logger } from 'vite'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { normalize } from 'pathe'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { getDefaultViteConfigLoader, isDefaultViteConfigBasename, loadViteConfigFile, TYPELESS_PACKAGE_JSON_WARNING_CODE } from './loadViteConfigFile'

const loadConfigFromFileMock = vi.hoisted(() => vi.fn())

function createEsmOnlyRequireError() {
  return new Error('Failed to resolve "esm-only". This package is ESM only but it was tried to load by `require`. See https://vite.dev/guide/troubleshooting.html#this-package-is-esm-only for more details.')
}

async function pathExists(target: string) {
  try {
    await fs.access(target)
    return true
  }
  catch {
    return false
  }
}

function blockIsolatedWrapperDirs() {
  const originalMkdir = fs.mkdir.bind(fs)
  return vi.spyOn(fs, 'mkdir').mockImplementation((async (target: Parameters<typeof fs.mkdir>[0], options?: Parameters<typeof fs.mkdir>[1]) => {
    if (String(target).includes('.weapp-vite-config-')) {
      throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' })
    }
    return originalMkdir(target, options as any)
  }) as typeof fs.mkdir)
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
    expect(resolvedWrapperPath).toContain(normalize(path.join(tempDir, '.weapp-vite-config-')))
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

  it('writes the temporary entry into an isolated directory with its own node_modules', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.mkdir(path.join(tempDir, 'node_modules'), { recursive: true })
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    let wrapperPath: string | undefined
    let wrapperDirHadNodeModules = false
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      wrapperPath = target
      wrapperDirHadNodeModules = await pathExists(path.join(path.dirname(target), 'node_modules'))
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
    // Vite 把最终 bundle 写在入口所在目录的 node_modules 旁：隔离入口自带空 node_modules，
    // 让 bundle 落在独立目录内，运行时导入再继续向上解析到项目依赖。
    expect(path.dirname(wrapperDir)).toBe(normalize(tempDir))
    expect(path.basename(wrapperDir)).toMatch(/^\.weapp-vite-config-/)
    expect(wrapperDirHadNodeModules).toBe(true)
    await expect(fs.access(resolvedWrapperPath)).rejects.toThrow()
    await expect(fs.access(wrapperDir)).rejects.toThrow()
  })

  it('falls back to the nearest dependency directory when the config directory is not writable', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-')))
    tempDirs.push(tempDir)
    await fs.mkdir(path.join(tempDir, 'node_modules'), { recursive: true })
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    const mkdirSpy = blockIsolatedWrapperDirs()
    let wrapperPath: string | undefined
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      wrapperPath = target
      return { config: {}, path: target, dependencies: [target] }
    })

    try {
      await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )
    }
    finally {
      mkdirSpy.mockRestore()
    }

    expect(wrapperPath).toBeDefined()
    const resolvedWrapperPath = String(wrapperPath)
    // 配置目录不可写时回退到依赖目录，Vite 本来也会把 bundle 写进它的 .vite-temp。
    expect(path.dirname(resolvedWrapperPath)).toBe(normalize(path.join(tempDir, 'node_modules', '.vite-temp')))
    expect(path.extname(resolvedWrapperPath)).toBe('.mts')
    await expect(fs.access(resolvedWrapperPath)).rejects.toThrow()
  })

  it('reports the isolated entry error when the dependency lookup finds nothing', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    const mkdirSpy = blockIsolatedWrapperDirs()
    const originalStat = fs.stat.bind(fs)
    // 让所有 node_modules 候选都无法读取，依赖查找必须向上走到根并放弃。
    const statSpy = vi.spyOn(fs, 'stat').mockImplementation((async (target: any, options?: any) => {
      if (path.basename(String(target)) === 'node_modules') {
        throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' })
      }
      return originalStat(target, options)
    }) as any)
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })

    try {
      await expect(loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )).rejects.toMatchObject({ code: 'EACCES' })
      expect(loadConfigFromFileMock).toHaveBeenCalledTimes(1)
    }
    finally {
      statSpy.mockRestore()
      mkdirSpy.mockRestore()
    }
  })

  it('skips dependency candidates that are not directories when falling back', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-')))
    tempDirs.push(tempDir)
    await fs.mkdir(path.join(tempDir, 'node_modules'), { recursive: true })
    const configDir = path.join(tempDir, 'deep')
    await fs.mkdir(configDir, { recursive: true })
    // 最近的 node_modules 是普通文件，依赖查找必须忽略它并继续向上。
    await fs.writeFile(path.join(configDir, 'node_modules'), 'not a directory')
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(configDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    const mkdirSpy = blockIsolatedWrapperDirs()
    let wrapperPath: string | undefined
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      wrapperPath = target
      return { config: {}, path: target, dependencies: [target] }
    })

    try {
      await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        configDir,
      )
    }
    finally {
      mkdirSpy.mockRestore()
    }

    expect(wrapperPath).toBeDefined()
    const resolvedWrapperPath = String(wrapperPath)
    expect(path.dirname(resolvedWrapperPath)).toBe(normalize(path.join(tempDir, 'node_modules', '.vite-temp')))
    await expect(fs.access(resolvedWrapperPath)).rejects.toThrow()
  })

  it('only removes isolated directories it created and whose process is gone', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    const uuid = (seed: string) => `${seed.repeat(8)}-${seed.repeat(4)}-4${seed.repeat(3)}-8${seed.repeat(3)}-${seed.repeat(12)}`
    const staleDir = path.join(tempDir, `.weapp-vite-config-31337-${uuid('1')}`)
    const liveDir = path.join(tempDir, `.weapp-vite-config-31338-${uuid('2')}`)
    const unmarkedDir = path.join(tempDir, `.weapp-vite-config-31339-${uuid('3')}`)
    const lstatFailDir = path.join(tempDir, `.weapp-vite-config-31342-${uuid('6')}`)
    const foreignDir = path.join(tempDir, '.weapp-vite-config-notapid')
    const userDir = path.join(tempDir, '.weapp-vite-config-31337-notes')
    const currentDir = path.join(tempDir, `.weapp-vite-config-${process.pid}-${uuid('4')}`)
    const userFile = path.join(tempDir, `.weapp-vite-config-31341-${uuid('5')}`)
    for (const dir of [staleDir, liveDir, unmarkedDir, lstatFailDir, foreignDir, userDir, currentDir]) {
      await fs.mkdir(dir, { recursive: true })
    }
    await fs.writeFile(path.join(staleDir, '.weapp-vite-owner'), '31337')
    await fs.writeFile(path.join(liveDir, '.weapp-vite-owner'), '31338')
    await fs.writeFile(path.join(lstatFailDir, '.weapp-vite-owner'), '31342')
    await fs.writeFile(path.join(currentDir, '.weapp-vite-owner'), String(process.pid))
    await fs.writeFile(userFile, 'user content')
    const originalLstat = fs.lstat.bind(fs)
    // 条目在 readdir 与 lstat 之间消失时视为无归属，清扫必须静默跳过。
    const lstatSpy = vi.spyOn(fs, 'lstat').mockImplementation((async (target: any, options?: any) => {
      if (String(target).endsWith(path.basename(lstatFailDir))) {
        throw Object.assign(new Error('ENOENT: gone'), { code: 'ENOENT' })
      }
      return originalLstat(target, options)
    }) as any)
    const killSpy = vi.spyOn(process, 'kill').mockImplementation(((pid: number) => {
      if (pid === 31338) {
        return true
      }
      throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' })
    }) as typeof process.kill)
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      return { config: {}, path: target, dependencies: [target] }
    })

    try {
      await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )
      await expect(fs.access(staleDir)).rejects.toThrow()
      for (const entry of [liveDir, unmarkedDir, lstatFailDir, foreignDir, userDir, currentDir, userFile]) {
        await expect(fs.access(entry)).resolves.toBeUndefined()
      }
      expect(await fs.readFile(userFile, 'utf8')).toBe('user content')
    }
    finally {
      killSpy.mockRestore()
      lstatSpy.mockRestore()
    }
  })

  it('removes the isolated directory when the wrapper write fails', async () => {
    const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-')))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    const originalWriteFile = fs.writeFile.bind(fs)
    const writeFileSpy = vi.spyOn(fs, 'writeFile').mockImplementation((async (file: any, data: any, options?: any) => {
      if (String(file).includes('.weapp-vite-config-')) {
        throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })
      }
      return originalWriteFile(file, data, options)
    }) as typeof fs.writeFile)
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })

    try {
      await expect(loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )).rejects.toMatchObject({ code: 'ENOSPC' })
      expect(loadConfigFromFileMock).toHaveBeenCalledTimes(1)
      const leftovers = (await fs.readdir(tempDir)).filter(name => name.startsWith('.weapp-vite-config-'))
      expect(leftovers).toEqual([])
    }
    finally {
      writeFileSpy.mockRestore()
    }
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

  it('rewrites the temporary bundle path in load failures', async () => {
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
      // 回退入口时 Vite 把 bundle 写进入口自带 node_modules 的 .vite-temp；
      // 找不到项目依赖时也可能直接在入口旁生成带时间戳的 bundle。
      const isolatedBundle = `${path.join(path.dirname(target), 'node_modules', '.vite-temp', `${path.basename(target)}.timestamp-1-abcd.mjs`)}`
      const suffixBundle = `${target}.timestamp-2-efgh.mjs`
      const failure = new Error(`Cannot find package 'missing-plugin' imported from ${isolatedBundle}`) as NodeJS.ErrnoException
      failure.code = 'ERR_MODULE_NOT_FOUND'
      failure.stack = [
        failure.message,
        `    at lazy (${suffixBundle}:1:1)`,
      ].join('\n')
      throw failure
    })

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
    expect(error?.message).toContain('missing-plugin')
    expect(error?.message).toContain(normalize(configFile))
    expect(error?.message).not.toContain('.weapp-vite-config-')
    expect(error?.message).not.toContain('timestamp-')
    expect(error?.stack).toContain(normalize(configFile))
    expect(error?.stack).not.toContain('.weapp-vite-config-')
    expect(error?.stack).not.toContain('timestamp-')
  })

  it('rewrites the complete temporary bundle path when the project path contains spaces', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite load config with spaces-'))
    tempDirs.push(tempDir)
    await fs.mkdir(path.join(tempDir, 'node_modules'), { recursive: true })
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      const bundle = `${path.join(path.dirname(target), 'node_modules', '.vite-temp', `${path.basename(target)}.timestamp-1-abcd.mjs`)}`
      const failure = new Error(`Cannot find package 'missing-plugin' imported from ${bundle}`) as NodeJS.ErrnoException
      failure.code = 'ERR_MODULE_NOT_FOUND'
      failure.stack = [
        failure.message,
        `    at lazy (${bundle}:1:1)`,
      ].join('\n')
      throw failure
    })

    const failure = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    ).catch((error: unknown) => error as NodeJS.ErrnoException)

    expect(failure?.code).toBe('ERR_MODULE_NOT_FOUND')
    expect(normalize(String(failure?.message))).toBe(`Cannot find package 'missing-plugin' imported from ${normalize(configFile)}`)
    const stack = String(failure?.stack)
    expect(normalize(stack)).toContain(normalize(configFile))
    expect(stack).not.toMatch(/timestamp-\d/)
    expect(stack).not.toContain('.weapp-vite-config-')
    expect(stack.split(normalize(configFile)).length - 1).toBe(2)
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

  it('treats a null package.json manifest as typeless', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), 'null')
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

    expect(loadConfigFromFileMock).toHaveBeenCalledTimes(1)
    expect(loadConfigFromFileMock.mock.calls[0]?.[1]).toBe(configFile)
  })

  it('forwards unrelated errors logged before the ESM retry', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, _target, _root, _level, customLogger) => {
      customLogger.error('unrelated bundle failure')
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
      expect(errorSpy.mock.calls.map(call => String(call[0]))).toContain('unrelated bundle failure')
    }
    finally {
      errorSpy.mockRestore()
    }
  })

  it('flushes the buffered original failure when the retry is skipped', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    const failure = new Error('failed to bundle config')
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, _target, _root, _level, customLogger) => {
      customLogger.error(`failed to load config from ${configFile}`)
      throw failure
    })

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await expect(loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )).rejects.toBe(failure)
      expect(errorSpy.mock.calls.map(call => String(call[0]))).toContain(`failed to load config from ${configFile}`)
    }
    finally {
      errorSpy.mockRestore()
    }
  })

  it('rewrites diagnostics from info, warn and warnOnce of the temporary entry', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    let wrapperPath: string | undefined
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string, _root, _level, customLogger: Logger) => {
      wrapperPath = target
      customLogger.info(`info ${target}`)
      customLogger.warn(`warn ${target}`)
      customLogger.warnOnce(`warnOnce ${target}`)
      return { config: {}, path: target, dependencies: [target] }
    })

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )
      expect(logSpy.mock.calls.map(call => String(call[0]))).toContain(`info ${normalize(configFile)}`)
      expect(warnSpy.mock.calls.map(call => String(call[0]))).toContain(`warn ${normalize(configFile)}`)
      expect(warnSpy.mock.calls.map(call => String(call[0]))).toContain(`warnOnce ${normalize(configFile)}`)
      expect([...logSpy.mock.calls, ...warnSpy.mock.calls].map(call => String(call[0])).join('\n')).not.toContain(String(wrapperPath))
    }
    finally {
      logSpy.mockRestore()
      warnSpy.mockRestore()
    }
  })

  it('propagates non-error failures from the temporary ESM entry', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    const configFailure = 'plain failure'
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw configFailure
    })

    await expect(loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )).rejects.toBe('plain failure')
  })

  it('rewrites the temporary entry message when the error has no stack', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    let wrapperPath: string | undefined
    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      wrapperPath = target
      const error = new Error(`failed to load config from ${target}`)
      delete (error as { stack?: string }).stack
      throw error
    })

    const failure = await loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    ).catch((error: unknown) => error)

    expect(wrapperPath).toBeDefined()
    expect((failure as Error).message).toBe(`failed to load config from ${normalize(configFile)}`)
  })

  it('returns an empty retry result when the temporary entry loads no config', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockResolvedValueOnce(undefined)

    await expect(loadViteConfigFile(
      { command: 'build', mode: 'production' },
      configFile,
      tempDir,
    )).resolves.toBeUndefined()
  })

  it('selects the bundle loader on Bun', () => {
    Object.defineProperty(process.versions, 'bun', { value: '1.4.5', configurable: true })
    try {
      expect(getDefaultViteConfigLoader()).toBe('bundle')
    }
    finally {
      delete (process.versions as { bun?: string }).bun
    }
  })

  it('identifies default Vite config basenames', () => {
    expect(isDefaultViteConfigBasename('/project/vite.config.ts')).toBe(true)
    expect(isDefaultViteConfigBasename('/project/weapp-vite.config.ts')).toBe(false)
  })

  it('survives a failing realpath lookup for the temporary entry', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      return { config: {}, path: target, dependencies: [target] }
    })

    const realpathSpy = vi.spyOn(fs, 'realpath').mockRejectedValueOnce(new Error('EPERM: realpath failed'))
    try {
      const loaded = await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )
      expect(loaded?.path).toBe(configFile)
    }
    finally {
      realpathSpy.mockRestore()
    }
  })

  it('survives a failing cleanup of the temporary entry', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(tempDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default {}')

    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      return { config: {}, path: target, dependencies: [target] }
    })

    // 只让第一次清理失败；afterEach 仍能正常删除临时目录。
    const rmSpy = vi.spyOn(fs, 'rm').mockRejectedValueOnce(new Error('EPERM: cleanup failed'))
    try {
      const loaded = await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )
      expect(loaded?.path).toBe(configFile)
    }
    finally {
      rmSpy.mockRestore()
    }
  })

  it('survives a failing cleanup of the fallback temporary entry', async () => {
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
      return { config: {}, path: target, dependencies: [target] }
    })

    const mkdirSpy = blockIsolatedWrapperDirs()
    const rmSpy = vi.spyOn(fs, 'rm').mockRejectedValueOnce(new Error('EPERM: cleanup failed'))
    try {
      const loaded = await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )
      expect(loaded?.path).toBe(configFile)
    }
    finally {
      rmSpy.mockRestore()
      mkdirSpy.mockRestore()
    }
  })

  it('rewrites temporary bundle URLs in errors thrown from the config function', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-load-config-'))
    tempDirs.push(tempDir)
    const configDir = path.join(tempDir, 'config with spaces')
    await fs.mkdir(configDir, { recursive: true })
    await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({ name: 'fixture' }))
    const configFile = path.join(configDir, 'weapp-vite.config.ts')
    await fs.writeFile(configFile, 'export default () => ({})\n')

    loadConfigFromFileMock.mockImplementationOnce(async () => {
      throw createEsmOnlyRequireError()
    })
    loadConfigFromFileMock.mockImplementationOnce(async (_configEnv, target: string) => {
      // Vite 在 loadConfigFromFile 内部调用配置函数；Node 的 ESM 调用帧
      // 以带百分号编码的 file URL 报告 bundle 路径。
      const bundleUrl = pathToFileURL(`${target}.timestamp-1700000000000-abc123.mjs`).href
      throw Object.assign(new Error('config callback failed'), {
        stack: `Error: config callback failed\n    at ${bundleUrl}:3:9`,
      })
    })

    let thrown: Error | undefined
    try {
      await loadViteConfigFile(
        { command: 'build', mode: 'production' },
        configFile,
        tempDir,
      )
    }
    catch (error) {
      thrown = error as Error
    }

    expect(thrown?.message).toBe('config callback failed')
    const stack = normalize(String(thrown?.stack))
    expect(stack).toContain(normalize(configFile))
    for (const text of [stack]) {
      expect(text).not.toContain('.weapp-vite-config-')
      expect(text).not.toContain('%20')
      expect(text).not.toMatch(/timestamp-\d+/)
    }
  })
})
