import { access, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
// 保留 Windows 原生崩溃的退出码和 stderr，不让子进程中断其他对照。
// eslint-disable-next-line e18e/ban-dependencies
import { execa } from 'execa'
import { build, createServer } from 'vite'
import { afterEach, expect, it } from 'vitest'

const fixtureRoot = path.resolve(import.meta.dirname, '../../../e2e-apps/react-runtime-spike')
const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

it('resolves React runtime with native Vite through linked packages', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vite-react-resolution-'))
  roots.push(root)
  const manifest = JSON.parse(await readFile(path.join(fixtureRoot, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>
  }
  await writeFile(path.join(root, 'package.json'), JSON.stringify({ type: 'module', dependencies: manifest.dependencies }))
  for (const name of Object.keys(manifest.dependencies)) {
    const target = path.join(root, 'node_modules', name)
    await mkdir(path.dirname(target), { recursive: true })
    await symlink(await realpath(path.join(fixtureRoot, 'node_modules', name)), target, 'junction')
  }
  await access(path.join(root, 'node_modules/@weapp-vite/react/dist/index.mjs'))
  const entry = path.join(root, 'index.ts')
  await writeFile(entry, 'export { createReactMiniProgramRoot } from "@weapp-vite/react"')
  // 不安装 weapp 插件，以区分原生宿主解析与小程序编译契约。
  const output = await build({
    root,
    configFile: false,
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: { lib: { entry, formats: ['es'] }, write: false, minify: false },
  })
  const bundles = Array.isArray(output) ? output : [output]
  expect(bundles.flatMap(bundle => 'output' in bundle
    ? bundle.output.flatMap(file => file.type === 'chunk' ? file.exports : [])
    : [])).toContain('createReactMiniProgramRoot')
}, 30_000)

// 外层测试等待子进程退出后，再由 afterEach 回收临时目录。
it('observes a native filesystem event using the canonical temporary path', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vite-native-watch-'))
  roots.push(root)
  const watchedRoot = await realpath(root)
  const source = path.join(watchedRoot, 'source.txt')
  await writeFile(source, 'initial')
  const result = await execa(process.execPath, ['--input-type=module', '-e', `
    import { watch, writeFileSync } from 'node:fs'
    const source = process.argv[1]
    let sequence = 0
    const timer = setTimeout(() => {
      clearInterval(registration)
      watcher.close()
      process.exitCode = 2
    }, 5000)
    const watcher = watch(source, () => {
      clearInterval(registration)
      clearTimeout(timer)
      watcher.close()
      console.log('observed')
    })
    // 文件级 fs.watch 在目录事件不可用的平台仍可作为原生通知对照。
    const registration = setInterval(() => {
      writeFileSync(source, String(++sequence))
    }, 20)
  `, source], { reject: false, timeout: 10_000 })
  expect({ exitCode: result.exitCode, stderr: result.stderr, stdout: result.stdout }).toEqual({
    exitCode: 0,
    stderr: '',
    stdout: 'observed',
  })
}, 15_000)

it('counts missing env paths once before declaring the root watcher ready', async () => {
  const result = await execa(process.execPath, [path.resolve(import.meta.dirname, 'viteNativeReadiness/fixture.mjs')], {
    reject: false,
    timeout: 10_000,
  })
  expect({ exitCode: result.exitCode, stderr: result.stderr }).toEqual({ exitCode: 0, stderr: '' })
  expect(JSON.parse(result.stdout)).toEqual({ missingCount: 4, readyBeforeRelease: false, registeredAtReady: true })
}, 15_000)

// Vite 对照覆盖平台默认后端，并使用框架 watcher 的真实 ready 边界。
it('observes one Vite file creation after readiness using the canonical temporary path', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vite-native-watch-'))
  roots.push(root)
  const watchedRoot = await realpath(root)
  const probe = path.join(watchedRoot, 'probe.txt')
  const ready = Promise.withResolvers<void>()
  const observed: string[] = []
  const errors: unknown[] = []
  const rawEvents: { event: string, file: string }[] = []
  const usePolling = process.platform === 'darwin'
  const pendingServer = createServer({
    root: watchedRoot,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: { usePolling } },
    plugins: [{
      name: 'native-watch-control',
      configureServer(server) {
        server.watcher.once('ready', ready.resolve)
        server.watcher.on('error', (error) => {
          errors.push(error)
          ready.reject(error)
        })
        server.watcher.on('add', file => observed.push(path.resolve(file)))
        server.watcher.on('raw', (event, file) => {
          if (rawEvents.length < 20) {
            rawEvents.push({ event, file })
          }
        })
      },
    }],
  })
  try {
    const [server] = await Promise.all([pendingServer, ready.promise])
    expect(server.watcher.options.usePolling).toBe(usePolling)
    // ready 后只写入一次，不增加等待时长或重复保存。
    await writeFile(probe, 'changed')
    try {
      await expect.poll(() => observed, { timeout: 5000 }).toContain(probe)
    }
    catch (error) {
      // eslint-disable-next-line no-console -- 仅失败时保留原生事件与框架订阅，区分系统丢事件和 watcher 过滤。
      console.error('Vite watcher delivery failed', {
        node: process.version,
        platform: process.platform,
        watched: server.watcher.getWatched(),
        rawEvents,
        observed,
        errors,
      })
      throw error
    }
    expect(await readFile(probe, 'utf8')).toBe('changed')
    expect(errors).toEqual([])
  }
  finally {
    await pendingServer.then(server => server.close(), () => {})
  }
}, 15_000)
