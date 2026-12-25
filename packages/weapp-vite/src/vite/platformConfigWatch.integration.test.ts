import { Buffer } from 'node:buffer'
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'vite'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { weapp } from './index'

let root: string
let server: Awaited<ReturnType<typeof createServer>> | undefined

beforeEach(async () => {
  root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'weapp-vite-platform-watch-')))
})

afterEach(async () => {
  await server?.close()
  server = undefined
  await rm(root, { recursive: true, force: true })
})

async function writeFixture(files: Record<string, string>) {
  for (const [name, contents] of Object.entries({
    'package.json': '{"name":"platform-watch-fixture","type":"module"}',
    'config/weapp/project.config.json': '{"miniprogramRoot":"code"}',
    'src/app.js': 'App({})',
    'src/app.json': '{"pages":["workbench/pages/home/index"]}',
    'src/workbench/pages/home/index.js': 'Page({})',
    'src/workbench/pages/home/index.json': '{}',
    'src/workbench/pages/home/index.wxml': '<view>Platform watch</view>',
    ...files,
  })) {
    const file = path.join(root, name)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, contents)
  }
}

function start(outDir: string, envDir: string | false) {
  const publications: Map<string, string>[] = []
  return createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    envDir,
    publicDir: false,
    build: { outDir },
    weapp: {
      srcRoot: 'src',
      platform: 'weapp',
      multiPlatform: { enabled: true, targets: ['weapp'] },
      autoRoutes: false,
      vue: { enable: false },
      hmr: { runtime: 'classic' },
    },
    server: { middlewareMode: true, watch: { usePolling: true, interval: 25, binaryInterval: 25 } },
    plugins: [weapp(), {
      name: 'observe-platform-app-publication',
      writeBundle: {
        order: 'post',
        sequential: true,
        handler(_output, bundle) {
          if (!Object.hasOwn(bundle, 'app.json')) {
            return
          }
          const assets = new Map<string, string>()
          for (const item of Object.values(bundle)) {
            if (item.type === 'asset' && item.fileName.startsWith('workbench/branding/')) {
              assets.set(item.fileName, Buffer.from(item.source).toString('utf8'))
            }
          }
          publications.push(assets)
        },
      },
    }],
  }).then(host => ({ host, publications }))
}

it('returns to idle after a full native snapshot synchronizes assets beside watched source', async () => {
  await writeFixture({ 'config/weapp/branding/logo.png': 'platform logo' })
  const syncRoot = path.join(root, 'src/workbench')
  const { host, publications } = await start('src/workbench/code', false)
  server = host
  const logo = path.join(syncRoot, 'branding/logo.png')
  const copiedLogo = path.join(syncRoot, 'code/workbench/branding/logo.png')
  expect(await readFile(logo, 'utf8')).toBe('platform logo')
  const neighbor = path.join(syncRoot, 'branding/source.png')
  // 平台目录和构建目录都在监听范围内。先确认当前编辑进入完整发布，再独立核对落盘结果。
  async function writeAndVerifyAsset(file: string, content: string) {
    const asset = `workbench/branding/${path.basename(file)}`
    const before = publications.length
    await writeFile(file, content)
    await expect.poll(() => publications.slice(before).some(snapshot => snapshot.get(asset) === content), {
      timeout: 5_000,
      message: `Missing full publication of ${asset} after edit`,
    }).toBe(true)
    expect(await readFile(path.join(syncRoot, 'code', asset), 'utf8')).toBe(content)
  }
  await writeAndVerifyAsset(neighbor, 'new real source asset')
  // 覆盖轮询、资产合批和输出回流窗口，确认本轮发布后没有自触发的快照。
  await delay(500)
  expect(publications).toHaveLength(2)
  await expect(stat(copiedLogo)).rejects.toMatchObject({ code: 'ENOENT' })

  await rm(path.join(root, 'config/weapp/branding/logo.png'))
  await writeAndVerifyAsset(neighbor, 'force another full snapshot')
  await expect(stat(logo)).rejects.toMatchObject({ code: 'ENOENT' })
  await writeAndVerifyAsset(logo, 'real source after the generated output is retired')
}, 20_000)

it('excludes the preceding command’s platform output from the first asset scan of a new command', async () => {
  await writeFixture({ 'config/weapp/branding/logo.png': 'platform logo' })
  const outDir = 'src/workbench/code'
  const logo = path.join(root, 'src/workbench/branding/logo.png')
  const copiedLogo = path.join(root, outDir, 'workbench/branding/logo.png')
  server = (await start(outDir, false)).host
  await server.close()
  server = undefined
  expect(await readFile(logo, 'utf8')).toBe('platform logo')

  await writeFile(path.join(root, 'src/workbench/branding/source.png'), 'authored after close')
  server = (await start(outDir, false)).host
  expect(await readFile(path.join(root, outDir, 'workbench/branding/source.png'), 'utf8')).toBe('authored after close')
  await expect(stat(copiedLogo)).rejects.toMatchObject({ code: 'ENOENT' })
}, 20_000)

it('restarts the Vite host on edits to an environment file below the platform sync root', async () => {
  const env = 'dist/weapp/env/.env.development'
  await writeFixture({ [env]: 'VITE_PLATFORM_WATCH=first\n' })
  const { host } = await start('dist/weapp/code', 'dist/weapp/env')
  server = host
  expect(server.config.env.VITE_PLATFORM_WATCH).toBe('first')
  await writeFile(path.join(root, env), 'VITE_PLATFORM_WATCH=after-restart\n')
  await expect.poll(() => server!.config.env.VITE_PLATFORM_WATCH, { timeout: 4_000 }).toBe('after-restart')
}, 20_000)
