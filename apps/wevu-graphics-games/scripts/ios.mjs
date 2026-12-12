import { execFile, execFileSync } from 'node:child_process'
import { cp, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { journeys } from './journeys.mjs'
import { verifyMonumentApp } from './monumentAppCheck.mjs'
import { resolveNativeGame } from './nativeGame.mjs'

const exec = promisify(execFile)
const root = path.resolve(import.meta.dirname, '..')
const { game, verify, appName, appId: bundleId, webBuild } = resolveNativeGame(process.argv.slice(2))
const input = path.join(root, 'dist', 'web', game)
const appFile = `${appName}.app`
const sources = path.join(root, 'ios')
if (process.platform !== 'darwin' || (process.arch !== 'arm64' && process.arch !== 'x64')) {
  throw new Error('The iOS example requires macOS with Xcode and an iOS Simulator runtime')
}
async function realDirectory(directory) {
  if (!(await lstat(directory)).isDirectory()) {
    throw new Error(`Expected a real directory, not a link: ${directory}`)
  }
}

const outputRoot = path.join(root, 'dist')
try {
  for (const directory of [outputRoot, path.dirname(input), input]) {
    await realDirectory(directory)
  }
  if (!(await lstat(path.join(input, 'index.html'))).isFile()) {
    throw new Error('The H5 entry must be a regular index.html file')
  }
}
catch (error) {
  if (error.code !== 'ENOENT') {
    throw error
  }
  throw new Error(`Run pnpm --filter wevu-graphics-games ${webBuild} before building the iOS example`)
}

function run(command, args, timeout = 30_000) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout }).trim()
}

function simctl(args, timeout) {
  return run('xcrun', ['simctl', ...args], timeout)
}

async function buildApp(app) {
  const sdk = run('xcrun', ['--sdk', 'iphonesimulator', '--show-sdk-path'])
  await mkdir(app)
  const plist = path.join(app, 'Info.plist')
  await cp(path.join(sources, 'Info.plist'), plist)
  if (game !== 'dungeon') {
    run('plutil', ['-replace', 'CFBundleIdentifier', '-string', bundleId, plist])
    run('plutil', ['-replace', 'CFBundleName', '-string', appName, plist])
  }
  const bundledGame = path.join(app, 'Game')
  await cp(input, bundledGame, {
    recursive: true,
    async filter(source) {
      const stat = await lstat(source)
      if (!stat.isFile() && !stat.isDirectory()) {
        throw new Error(`iOS game assets must be regular files and directories: ${source}`)
      }
      return true
    },
  })
  const files = [path.join(sources, 'main.swift')]
  if (verify && game === 'dungeon') {
    const { play, restart, expected } = journeys.dungeon
    await cp(path.join(sources, 'verify-game.mjs'), path.join(bundledGame, 'verify-game.mjs'))
    await cp(path.join(import.meta.dirname, 'journeys.mjs'), path.join(bundledGame, 'journeys.mjs'))
    await writeFile(path.join(app, 'verify-journey.json'), JSON.stringify({ play, restart, spawn: [92, 246], score: expected.score }))
    files.push('-D', 'WEVU_VERIFY', path.join(sources, 'Verify.swift'))
  }
  const arch = process.arch === 'x64' ? 'x86_64' : 'arm64'
  const target = `${arch}-apple-ios17.0-simulator`
  run('xcrun', ['--sdk', 'iphonesimulator', 'swiftc', '-swift-version', '5', '-sdk', sdk, '-target', target, ...files, '-o', path.join(app, 'Dungeon')], 75_000)
  run('codesign', ['--force', '--sign', '-', app])
}

function selectDevice() {
  const { runtimes } = JSON.parse(simctl(['list', 'runtimes', '-j']))
  const requested = process.env.WEVU_IOS_RUNTIME
  const available = runtimes.filter(runtime => runtime.isAvailable && runtime.platform === 'iOS')
  const runtime = requested
    ? available.find(runtime => runtime.identifier === requested)
    : available.find(runtime => runtime.supportedDeviceTypes?.some(device => device.productFamily === 'iPhone'))
  const phone = runtime?.supportedDeviceTypes?.find(device => device.productFamily === 'iPhone')
  if (!phone) {
    throw new Error(`No available iPhone simulator runtime${requested ? ` matching ${requested}` : ''}`)
  }
  return [phone.identifier, runtime.identifier]
}

async function waitForLog(file, marker, signal) {
  const deadline = Date.now() + 18_000
  let logs = ''
  do {
    logs = await readFile(file, 'utf8').catch((error) => {
      if (error.code === 'ENOENT') {
        return ''
      }
      throw error
    })
    const error = /WEVU_(?:IOS|VERIFY)_FAIL[^\n]*/.exec(logs)
    if (error) {
      throw new Error(error[0])
    }
    if (logs.includes(marker)) {
      return
    }
    await delay(150, undefined, { signal })
  } while (Date.now() < deadline)
  throw new Error(`iOS game did not report ${marker}\n${logs}`)
}

async function capturePrimaryDisplay(device, directory, name) {
  await mkdir(directory, { recursive: true })
  console.log(simctl(['io', device, 'screenshot', '--display=primary', path.join(directory, name)]))
}

async function verifyApp(app, scratch, signal) {
  signal.throwIfAborted()
  const device = simctl(['create', `Wevu ${appName} integration`, ...selectDevice()])
  const consoleOutput = path.join(scratch, 'app.log')
  const stderr = path.join(scratch, 'app.err')
  const screenshots = process.env.WEVU_GAME_SCREENSHOTS
  try {
    simctl(['boot', device])
    await exec('xcrun', ['simctl', 'bootstatus', device, '-b'], { signal, timeout: 180_000 })
    simctl(['install', device, app], 45_000)
    if (game === 'monument') {
      const frameFile = path.join(scratch, 'monument-frame.png')
      await verifyMonumentApp({
        launch: () => simctl(['launch', device, bundleId]),
        background: () => simctl(['launch', device, 'com.apple.Preferences']),
        async capture() {
          signal.throwIfAborted()
          simctl(['io', device, 'screenshot', '--display=primary', frameFile], 15_000)
          return readFile(frameFile)
        },
        signal,
      })
      console.log('iOS WKWebView: offline 3D scene rendered and restored after backgrounding')
      if (screenshots) {
        await capturePrimaryDisplay(device, screenshots, 'monument-ios-simulator.png')
      }
      return
    }
    const appData = simctl(['get_app_container', device, bundleId, 'data'])
    const stdout = path.join(appData, 'Library/Caches/wevu-game-verification.log')
    simctl(['launch', `--stdout=${consoleOutput}`, `--stderr=${stderr}`, device, bundleId])
    await waitForLog(stdout, 'WEVU_IOS_STEP await-background', signal)
    simctl(['launch', device, 'com.apple.Preferences'])
    await waitForLog(stdout, 'WEVU_IOS_STEP observed-background', signal)
    simctl(['launch', device, bundleId])
    await waitForLog(stdout, 'WEVU_IOS_PASS:', signal)
    console.log(await readFile(stdout, 'utf8'))
    if (screenshots) {
      await capturePrimaryDisplay(device, screenshots, 'dungeon-ios-simulator.png')
    }
    simctl(['terminate', device, bundleId])
    simctl(['launch', device, bundleId, '--wevu-verify-restored-score'])
    await waitForLog(stdout, 'WEVU_IOS_RESTORE_PASS:', signal)
    const verification = await readFile(stdout, 'utf8')
    console.log(verification.split('\n').find(line => line.startsWith('WEVU_IOS_RESTORE_PASS:')))
  }
  catch (error) {
    const log = await readFile(stderr, 'utf8').catch(() => '')
    if (log) {
      console.error(log)
    }
    if (screenshots) {
      try {
        await capturePrimaryDisplay(device, screenshots, `${game}-ios-failure.png`)
      }
      catch (captureError) {
        console.error(`Could not capture the failing simulator: ${captureError.message}`)
      }
    }
    throw error
  }
  finally {
    try {
      simctl(['shutdown', device])
    }
    finally {
      simctl(['delete', device])
    }
  }
}

const scratch = await mkdtemp(path.join(os.tmpdir(), 'wevu-ios-'))
try {
  const app = path.join(scratch, appFile)
  await buildApp(app)
  if (verify) {
    const { withMachineE2ELease } = await import('../../../packages/devtools-runtime/src/lease/machine.ts')
    const { createSuiteSignalScope } = await import('../../../e2e/scripts/suiteRunner/signals.ts')
    const scope = createSuiteSignalScope()
    try {
      await withMachineE2ELease(() => verifyApp(app, scratch, scope.signal))
    }
    finally {
      scope.dispose()
    }
  }
  else {
    await realDirectory(outputRoot)
    const parent = path.join(outputRoot, 'ios')
    await mkdir(parent, { recursive: true })
    await realDirectory(parent)
    const output = path.join(parent, appFile)
    const staging = await mkdtemp(path.join(parent, '.staging-'))
    try {
      const candidate = path.join(staging, appFile)
      await cp(app, candidate, { recursive: true })
      try {
        await realDirectory(output)
        await rm(output, { recursive: true })
      }
      catch (error) {
        if (error.code !== 'ENOENT') {
          throw error
        }
      }
      await rename(candidate, output)
    }
    finally {
      await rm(staging, { recursive: true, force: true })
    }
    console.log(`iOS Simulator: dist/ios/${appFile} (${bundleId})`)
  }
}
finally {
  await rm(scratch, { force: true, recursive: true })
}
