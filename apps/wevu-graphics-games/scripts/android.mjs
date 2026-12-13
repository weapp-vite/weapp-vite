import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { access, lstat, mkdir, mkdtemp, open, readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { connect, createServer } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { androidToolchain, buildAndroid } from './androidBuild.mjs'
import { journeys } from './journeys.mjs'
import { verifyMonumentApp } from './monumentAppCheck.mjs'
import { resolveNativeGame } from './nativeGame.mjs'

const run = promisify(execFile)
const app = resolveNativeGame(process.argv.slice(2))
const { verify, appId } = app
const component = `${appId}/dev.wevu.dungeon.MainActivity`
const apkFile = `${app.appName}.apk`
const root = path.resolve(import.meta.dirname, '..')

async function freePort(port = 0) {
  const listener = createServer()
  await new Promise((resolve, reject) => {
    listener.once('error', reject)
    listener.listen(port, '127.0.0.1', resolve)
  })
  const address = listener.address()
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()))
  return address.port
}

async function emulatorPort() {
  for (let port = 5580; port < 5680; port += 2) {
    try {
      await freePort(port)
      await freePort(port + 1)
      return port
    }
    catch (error) {
      if (error.code !== 'EADDRINUSE') {
        throw error
      }
    }
  }
  throw new Error('No available Android emulator console and ADB port pair')
}

function canConnect(port) {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port })
    socket.setTimeout(500)
    function finish(ok) {
      socket.destroy()
      resolve(ok)
    }
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
    socket.once('timeout', () => finish(false))
  })
}

async function waitFor(description, check, signal, timeout = 8000) {
  const deadline = performance.now() + timeout
  do {
    signal.throwIfAborted()
    if (await check()) {
      return
    }
    await delay(170, undefined, { signal })
  } while (performance.now() < deadline)
  throw new Error(`Timed out waiting for ${description}`)
}

async function findAvdManager(sdk) {
  const tools = path.join(sdk, 'cmdline-tools')
  const versions = await readdir(tools).catch((error) => {
    if (error.code === 'ENOENT') {
      return []
    }
    throw error
  })
  for (const version of [...new Set(['latest', ...versions.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))])]) {
    const candidate = path.join(tools, version, 'bin/avdmanager')
    try {
      await access(candidate, 1)
      return candidate
    }
    catch (error) {
      if (error.code !== 'ENOENT') {
        throw error
      }
    }
  }
  // 有些 SDK 使用系统包管理器安装命令行工具，位置不在 ANDROID_HOME 内。
  return 'avdmanager'
}

async function startOwned(executable, argv, env, log) {
  const output = await open(log, 'w')
  try {
    const process = spawn(executable, argv, { env, stdio: ['ignore', output.fd, output.fd] })
    const closed = new Promise(resolve => process.once('close', resolve))
    let failure
    process.once('error', (error) => {
      failure = error
    })
    return {
      check() {
        if (failure || process.exitCode !== null || process.signalCode !== null) {
          throw failure ?? new Error(`${path.basename(executable)} exited before verification finished`)
        }
      },
      async stop() {
        if (process.pid && process.exitCode === null && process.signalCode === null) {
          process.kill('SIGTERM')
          if (!await Promise.race([closed.then(() => true), delay(3000, false, { ref: false })])) {
            process.kill('SIGKILL')
          }
        }
        await closed
      },
    }
  }
  finally {
    await output.close()
  }
}

function screenPixels({ width, height, data: bytes }) {
  assert.equal(width, 720)
  assert.equal(height, 1440)
  function pixelOffset(x, y) {
    return 4 * (y * width + x)
  }
  return {
    isColor([x, y], [r, g, b]) {
      const index = pixelOffset(x, y)
      return bytes[index] === r && bytes[index + 1] === g && bytes[index + 2] === b
    },
    hasTorch([x, y]) {
      for (let row = y - 18; row < y + 18; row++) {
        for (let col = x - 18; col < x + 18; col++) {
          const index = pixelOffset(col, row)
          if (bytes[index] >= 248 && bytes[index + 1] >= 235 && bytes[index + 2] <= 185) {
            return true
          }
        }
      }
      return false
    },
    hasRecord() {
      for (let row = 100; row < 144; row++) {
        for (let col = 360; col < 720; col++) {
          const i = pixelOffset(col, row)
          if (bytes[i] === 164 && bytes[i + 1] === 226 && bytes[i + 2] === 187) {
            return true
          }
        }
      }
      return false
    },
  }
}

async function launchGame(adb, signal) {
  await adb('shell', 'am', 'start', '-W', '-f', '0x20000000', '-n', component)
  await waitFor('Android input focus on the game', async () => {
    const windows = await adb('shell', 'dumpsys', 'window')
    return windows.toString().split('\n').some(line => line.includes('mCurrentFocus=') && line.includes(`${appId}/`))
  }, signal)
}

async function verifyJourney(adb, signal) {
  const { PNG } = await import('pngjs')
  // Android 示例铺满 360×720 逻辑窗口；同一条微信旅程不再保留顶部 64px 胶囊区。
  const point = ([x, y]) => [x * 2, (y - 64) * 2]
  const { play, restart } = journeys.dungeon
  const launch = () => launchGame(adb, signal)
  const tap = position => adb('shell', 'input', 'touchscreen', 'tap', ...point(position).map(String))
  const wall = point([48, 202])
  const replayButton = point([60, restart[1]])
  const torchBar = point([35, 164])
  async function waitForScreen(description, check, timeout) {
    await waitFor(description, async () => check(screenPixels(PNG.sync.read(await adb('exec-out', 'screencap', '-p')))), signal, timeout)
  }
  async function playTiles(tiles) {
    for (const tile of tiles) {
      await tap(tile)
      await waitForScreen(`the torch to move to ${tile.join(',')}`, screen => screen.hasTorch(point(tile)))
    }
  }
  const finished = screen => screen.isColor(replayButton, [129, 80, 50])
    && screen.isColor(torchBar, [249, 167, 74]) && screen.hasTorch(point(play.at(-1)))
  const spawnPoint = point([92, 246])

  await launch()
  await waitForScreen('board and packaged torch at spawn', screen => screen.isColor(wall, [32, 35, 48]) && screen.hasTorch(spawnPoint), 25_000)
  await waitForScreen('no existing record on a fresh install', screen => !screen.hasRecord())
  await adb('shell', 'input', 'touchscreen', 'swipe', ...[...spawnPoint, ...point(play[0])].map(String), '180')
  await waitForScreen('the torch to move one tile after a touchscreen swipe', screen => screen.hasTorch(point(play[0])))
  await adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
  await waitForScreen('Android home screen', screen => !screen.isColor(wall, [32, 35, 48]))
  await launch()
  await waitForScreen('same position after resuming Android', screen => screen.isColor(wall, [32, 35, 48]) && screen.hasTorch(point(play[0])))
  await playTiles(play.slice(1))
  await waitForScreen('victory at the exit', finished)
  await tap(restart)
  await waitForScreen('restart at the original tile', screen => !finished(screen) && screen.hasTorch(spawnPoint))
  await playTiles(play)
  await waitForScreen('a second win after restart', finished)
  await waitForScreen('record visible before closing Android', screen => screen.hasRecord())
  await adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
  await waitForScreen('Android home screen before restarting the process', screen => !screen.isColor(wall, [32, 35, 48]))
  await adb('shell', 'am', 'force-stop', appId)
  await launch()
  await waitForScreen('saved record restored in a new Android process', screen => !finished(screen) && screen.hasTorch(spawnPoint) && screen.hasRecord(), 25_000)
}

async function saveScreenshot(directory, bytes, name) {
  const output = path.resolve(directory)
  if (await realpath(output) !== output || !(await lstat(output)).isDirectory()) {
    throw new Error('Android screenshots require a real existing directory')
  }
  const file = path.join(output, name)
  const existing = await lstat(file).catch((error) => {
    if (error.code === 'ENOENT') {
      return undefined
    }
    throw error
  })
  if (existing && !existing.isFile()) {
    throw new Error('Refusing a linked or non-regular Android screenshot')
  }
  const staging = await mkdtemp(path.join(output, '.screenshot-'))
  const candidate = path.join(staging, 'frame.png')
  try {
    await writeFile(candidate, bytes)
    await rename(candidate, file)
  }
  finally {
    await rm(staging, { force: true, recursive: true })
  }
}

async function verifyAndroid(apk, scratch, { sdk, env: inherited }, signal) {
  const owned = path.join(scratch, 'device')
  const avdHome = path.join(owned, 'avd')
  const home = path.join(owned, 'home')
  const userHome = path.join(home, '.android')
  const avdName = `Wevu${app.appName}-${randomUUID()}`
  await mkdir(avdHome, { recursive: true })
  await mkdir(userHome, { recursive: true })
  const port = await freePort()
  const consolePort = await emulatorPort()
  const serial = `127.0.0.1:${consolePort + 1}`
  const env = {
    ...inherited,
    HOME: home,
    USERPROFILE: home,
    ANDROID_SDK_HOME: home,
    ANDROID_AVD_HOME: avdHome,
    ANDROID_USER_HOME: userHome,
    ANDROID_EMULATOR_HOME: userHome,
    ADB_VENDOR_KEYS: path.join(userHome, 'adbkey'),
    ADB_USB: '0',
    ADB_EMU: '0',
    ADB_MDNS: '0',
    ADB_MDNS_AUTO_CONNECT: '',
    ANDROID_ADB_SERVER_PORT: String(port),
    ADB_SERVER_SOCKET: `tcp:127.0.0.1:${port}`,
  }
  const androidArch = process.arch === 'arm64' ? 'arm64-v8a' : 'x86_64'
  const image = process.env.WEVU_ANDROID_IMAGE || `system-images;android-35;google_apis;${androidArch}`
  const log = path.join(owned, 'emulator.log')
  const adbPath = path.join(sdk, 'platform-tools', 'adb')
  const manager = await findAvdManager(sdk)
  await run(adbPath, ['keygen', env.ADB_VENDOR_KEYS], { env, signal, timeout: 10_000 })
  const createAvd = run(manager, ['create', 'avd', '-n', avdName, '-k', image, '-d', 'pixel_7'], { env, signal, timeout: 30_000 })
  createAvd.child.stdin.end('no\n')
  await createAvd
  const serverLog = path.join(owned, 'adb.log')
  // ADB 的服务端监听地址只接受端口，默认绑定回环；客户端仍显式指定主机。
  const server = await startOwned(adbPath, ['-L', `tcp:${port}`, 'nodaemon', 'server'], env, serverLog)
  const client = async (...args) => {
    server.check()
    const { stdout } = await run(adbPath, ['-H', '127.0.0.1', '-P', String(port), ...args], {
      env,
      signal,
      encoding: 'buffer',
      maxBuffer: 8 * 1024 * 1024,
      timeout: 12_000,
    })
    return stdout
  }
  let emulator
  let adb
  const screenshots = process.env.WEVU_GAME_SCREENSHOTS
  try {
    await waitFor('the private ADB server', () => {
      server.check()
      return canConnect(port)
    }, signal)
    const options = ['-avd', avdName, '-port', String(consolePort), '-no-window', '-no-snapshot', '-no-audio', '-no-boot-anim', '-gpu', 'swiftshader_indirect', '-camera-back', 'none', '-camera-front', 'none']
    emulator = await startOwned(path.join(sdk, 'emulator', 'emulator'), options, env, log)
    await waitFor('the owned emulator console and bridge', async () => {
      emulator.check()
      return (await canConnect(consolePort)) && (await canConnect(consolePort + 1))
    }, signal, 30_000)
    const ownedName = (await client('-s', `emulator-${consolePort}`, 'emu', 'avd', 'name')).toString().trim().split(/\r?\n/)[0]
    assert.equal(ownedName, avdName, 'Refusing to attach to an emulator with a different AVD identity')
    // 模拟器桥先监听端口，再等客体 adbd 启动，监听成功不代表已经能接入。
    await waitFor('the owned emulator guest ADB bridge', async () => {
      emulator.check()
      const connection = (await client('connect', serial)).toString().trim()
      if (connection.startsWith(`failed to connect to ${serial}`)) {
        await delay(750, undefined, { signal })
        return false
      }
      assert.ok(connection === `connected to ${serial}` || connection === `already connected to ${serial}`, connection)
      return true
    }, signal, 90_000)
    let transport
    await waitFor('the owned ADB transport', async () => {
      emulator.check()
      const devices = (await client('devices', '-l')).toString().split(/\r?\n/)
      const ownedDevice = devices.find(line => line.split(/\s+/, 2).join(' ') === `${serial} device`)
      transport = /\btransport_id:(\d+)\b/.exec(ownedDevice ?? '')?.[1]
      return transport !== undefined
    }, signal, 30_000)
    // 锁定 transport ID；即便端口后来被复用，也不会改动另一个模拟器。
    adb = (...args) => client('-t', transport, ...args)
    await waitFor('the owned Android emulator to boot', async () => {
      emulator.check()
      const boot = await adb('shell', 'getprop', 'sys.boot_completed').catch((error) => {
        const message = String(error.stderr || error.message)
        if (/device .*not found|device offline/i.test(message)) {
          return ''
        }
        throw error
      })
      return boot.toString().trim() === '1'
    }, signal, 180_000)
    await adb('shell', 'input', 'keyevent', '82')
    await adb('shell', 'wm', 'size', '720x1440')
    await adb('shell', 'wm', 'density', '320')
    // 只配置本次创建的虚拟设备，避免首次全屏的系统提示拦截游戏触摸。
    await adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed')
    await adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable')
    await adb('shell', 'svc', 'wifi', 'disable')
    assert.equal((await adb('shell', 'settings', 'get', 'global', 'airplane_mode_on')).toString().trim(), '1')
    await adb('install', apk)
    if (app.game === 'monument') {
      await verifyMonumentApp({
        launch: () => launchGame(adb, signal),
        background: () => adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'),
        capture: () => adb('exec-out', 'screencap', '-p'),
        tap: ([x, y]) => adb('shell', 'input', 'touchscreen', 'tap', String(2 * x), String(2 * y)),
        signal,
      })
      console.log('Android WebView: airplane-mode 3D touch crossed both bridges, resumed at the second, won, and replayed')
    }
    else {
      await verifyJourney(adb, signal)
      console.log('Android WebView: offline touch, resumed, won twice, and restored the record after a process restart')
    }
    if (screenshots) {
      await saveScreenshot(screenshots, await adb('exec-out', 'screencap', '-p'), `${app.game}-android-emulator.png`)
    }
  }
  catch (error) {
    const logs = await readFile(emulator ? log : serverLog, 'utf8')
    console.error(logs.split('\n').slice(-12).join('\n'))
    if (screenshots && adb && !signal.aborted) {
      try {
        await saveScreenshot(screenshots, await adb('exec-out', 'screencap', '-p'), `${app.game}-android-failure.png`)
      }
      catch (captureError) {
        console.error(`Could not capture the failing emulator: ${captureError.message}`)
      }
    }
    throw error
  }
  finally {
    try {
      await emulator?.stop()
    }
    finally {
      await server.stop()
    }
  }
}

const toolchain = androidToolchain()
if (verify) {
  const { withMachineE2ELease } = await import('../../../packages/devtools-runtime/src/lease/machine.ts')
  const { createSuiteSignalScope } = await import('../../../e2e/scripts/suiteRunner/signals.ts')
  const scope = createSuiteSignalScope()
  const scratch = await mkdtemp(path.join(os.tmpdir(), 'wevu-android-'))
  try {
    const apk = path.join(scratch, apkFile)
    await buildAndroid(apk, app, toolchain)
    await withMachineE2ELease(() => verifyAndroid(apk, scratch, toolchain, scope.signal))
  }
  finally {
    await rm(scratch, { force: true, recursive: true })
    scope.dispose()
  }
}
else {
  await buildAndroid(path.join(root, 'dist', 'android', apkFile), app, toolchain)
  console.log(`Android example: dist/android/${apkFile} (${appId})`)
}
