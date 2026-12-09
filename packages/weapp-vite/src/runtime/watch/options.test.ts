import path from 'node:path'
import process from 'node:process'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDevOutputMatcher, createDevWatchIgnored, createViteWatchIgnored, resolvePollingWatchOptions } from './options'

describe('runtime sidecar watch options', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('defaults to polling on macOS', () => {
    const config = { inlineConfig: {} } as any

    if (process.platform === 'darwin') {
      expect(resolvePollingWatchOptions(config)).toEqual({ usePolling: true, interval: 100, binaryInterval: undefined })
      return
    }

    expect(resolvePollingWatchOptions(config)).toEqual({ usePolling: undefined, interval: undefined, binaryInterval: undefined })
  })

  it('inherits polling options from build.watch.chokidar', () => {
    expect(resolvePollingWatchOptions({
      inlineConfig: {
        build: {
          watch: {
            chokidar: {
              usePolling: true,
              interval: 100,
              binaryInterval: 200,
            },
          },
        },
      },
    } as any)).toEqual({ usePolling: true, interval: 100, binaryInterval: 200 })
  })

  it('prefers canonical backend options within each source and build options over server options', () => {
    const config = {
      inlineConfig: {
        build: { watch: { chokidar: { backend: 'native-recursive', usePolling: true, pollingInterval: 25, interval: 50 } } },
        server: { watch: { backend: 'polling', pollingInterval: 100, pollingBinaryInterval: 200 } },
      },
    } as any
    expect(resolvePollingWatchOptions(config)).toEqual({ usePolling: false, interval: 25, binaryInterval: 200 })
  })

  it('maps explicit legacy native options and preserves canonical auto', () => {
    vi.stubEnv('CHOKIDAR_USEPOLLING', '1')
    expect(resolvePollingWatchOptions({ inlineConfig: { server: { watch: { usePolling: false } } } } as any))
      .toEqual({ usePolling: false, interval: undefined, binaryInterval: undefined })
    const automatic = { inlineConfig: { server: { watch: { backend: 'auto', usePolling: true } } } } as any
    expect(resolvePollingWatchOptions(automatic)).toMatchObject({ usePolling: false })
  })

  it('inherits polling options from chokidar environment variables', () => {
    vi.stubEnv('CHOKIDAR_USEPOLLING', '1')
    vi.stubEnv('CHOKIDAR_INTERVAL', '120')
    vi.stubEnv('CHOKIDAR_BINARY_INTERVAL', '240')

    expect(resolvePollingWatchOptions({ inlineConfig: {} } as any))
      .toEqual({ usePolling: true, interval: 120, binaryInterval: 240 })
  })
})

describe('Vite watch ignored', () => {
  it.each(['.', '..', '/'])('refuses an output directory containing the root: %s', (outDir) => {
    expect(() => createViteWatchIgnored('/project', outDir)).toThrow('输出目录 outDir')
  })

  it('ignores only generated platform paths while retaining source and config dependencies', () => {
    const config = {
      cwd: '/project',
      multiPlatform: { enabled: true, targets: [], projectConfigRoot: 'configs' },
      absoluteSrcRoot: '/project/src',
      absolutePluginOutputRoot: undefined,
      configFilePath: '/project/configs/vite.config.ts',
      projectConfigPath: '/project/configs/weapp/project.config.json',
      configFileDependencies: ['/project/project.private.config.json'],
      inlineConfig: {},
    }
    const isolated = createDevOutputMatcher('/project', 'dist/weapp/code', [], config)
    expect(isolated('dist/weapp/resources/asset.png')).toBe(true)
    expect(isolated('configs/.weapp-vite/lease.json')).toBe(true)
    expect(isolated('.weapp-vite/lease.json')).toBe(true)
    expect(isolated('configs/.weapp-vite-user/lease.json')).toBe(false)
    expect(isolated('dist/weapp-extra/resources/asset.png')).toBe(false)
    const shared = createDevOutputMatcher('/project', 'code', [], config)
    expect(shared('/project')).toBe(false)
    expect(shared('project.config.json')).toBe(true)
    expect(shared('project.private.config.json')).toBe(false)
    expect(shared(config.projectConfigPath)).toBe(false)
    expect(shared('src/app.ts')).toBe(false)
    for (const input of [config.absoluteSrcRoot, '/project/configs/weapp']) {
      const overlapping = createDevOutputMatcher('/project', path.join(input, 'code'), [], config)
      expect(overlapping(path.join(input, 'input.ts'))).toBe(false)
    }
    const disabledPublic = createDevOutputMatcher('/project', 'dist/weapp/code', [], {
      ...config,
      inlineConfig: { publicDir: 'dist/weapp/public', build: { copyPublicDir: false } },
    })
    expect(disabledPublic('dist/weapp/public/logo.svg')).toBe(true)
  })

  it('does not apply build watch filters to the Vite module graph watcher', () => {
    const root = path.resolve('dev-watch-config-fixture')
    const ignored = createDevWatchIgnored(root, path.join(root, 'dist'), undefined) as Array<(file: string) => boolean>
    const isIgnored = (file: string) => ignored.some(match => match(file))

    expect(isIgnored(path.join(root, 'src/page.ts'))).toBe(false)
    expect(isIgnored(path.join(root, 'shared/message.ts'))).toBe(false)
    expect(isIgnored(path.join(root, 'dist/app.js'))).toBe(true)
    expect(isIgnored(path.join(root, '.weapp-vite/ide-asset-watch.json'))).toBe(true)
    expect(isIgnored(path.join(root, '.weapp-vite/mini-program.html-data.json'))).toBe(true)
    expect(isIgnored(path.join(root, '.weapp-vite-other/generated.json'))).toBe(false)
  })

  it('ignores an external plugin output root without matching sibling directories', () => {
    const root = path.resolve('dev-watch-plugin-fixture')
    const ignored = createDevWatchIgnored(
      root,
      path.join(root, 'dist'),
      undefined,
      [path.join(root, 'dist-plugin')],
    ) as Array<(file: string) => boolean>
    const isIgnored = (file: string) => ignored.some(match => match(file))

    expect(isIgnored(path.join(root, 'dist-plugin/pages/hello/index.js'))).toBe(true)
    expect(isIgnored(path.join(root, 'dist-plugin-extra/app.js'))).toBe(false)
    expect(isIgnored(path.join(root, 'dist-other/app.js'))).toBe(false)
    expect(isIgnored(path.join(root, 'shared/message.ts'))).toBe(false)
  })

  it('keeps user ignores and excludes generated output across Windows path formats', () => {
    const userMatcher = (id: string) => id.endsWith('.generated.ts')
    const ignored = createViteWatchIgnored(
      'C:\\project',
      'C:\\project\\dist',
      ['**/.cache/**', /ignored-package/, userMatcher],
    ) as Array<string | RegExp | ((id: string) => boolean)>

    expect(ignored.slice(0, 3)).toEqual(['**/.cache/**', /ignored-package/, userMatcher])
    const outDirMatcher = ignored[3] as (id: string) => boolean
    expect(outDirMatcher('dist\\miniprogram_npm\\@vant\\weapp\\field\\index.json')).toBe(true)
    expect(outDirMatcher('C:\\project\\dist\\pages\\index.js')).toBe(true)
    expect(outDirMatcher('C:/project/dist-other/app.json')).toBe(false)
    expect(outDirMatcher('C:\\project\\pages\\index.ts')).toBe(false)
  })

  it('resolves relative output directories from POSIX and Windows roots', () => {
    const posixIgnored = createViteWatchIgnored('/', 'dist') as Array<(id: string) => boolean>
    const windowsIgnored = createViteWatchIgnored('C:\\', 'dist') as Array<(id: string) => boolean>

    expect(posixIgnored[0]!('/dist/app.js')).toBe(true)
    expect(posixIgnored[0]!('/dist-other/app.js')).toBe(false)
    expect(windowsIgnored[0]!('C:\\dist\\app.js')).toBe(true)
    expect(windowsIgnored[0]!('C:\\dist-other\\app.js')).toBe(false)
  })
})
