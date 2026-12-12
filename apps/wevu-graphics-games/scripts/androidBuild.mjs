import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { access, copyFile, cp, lstat, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const root = path.resolve(import.meta.dirname, '..')
const dist = path.join(root, 'dist')
const web = path.join(dist, 'web')
const sources = path.join(root, 'android')
const buildToolsVersion = '35.0.0'
const platformVersion = 'android-35'
const minApi = '26'

export function androidToolchain() {
  const sdkSetting = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT
    ?? (process.platform === 'darwin' ? path.join(homedir(), 'Library/Android/sdk') : undefined)
  if (!sdkSetting) {
    throw new Error('Set ANDROID_HOME or ANDROID_SDK_ROOT to an installed Android SDK')
  }
  if (!process.env.JAVA_HOME) {
    throw new Error('Set JAVA_HOME to an installed JDK before building the Android APK')
  }
  const sdk = path.resolve(sdkSetting)
  const javaHome = path.resolve(process.env.JAVA_HOME)
  return {
    sdk,
    javaHome,
    env: {
      ...process.env,
      ANDROID_HOME: sdk,
      ANDROID_SDK_ROOT: sdk,
      JAVA_HOME: javaHome,
      PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH ?? '/usr/bin:/bin'}`,
    },
  }
}

async function requireDirectory(directory) {
  if (!(await lstat(directory)).isDirectory()) {
    throw new Error(`Expected a real directory, not a symlink: ${directory}`)
  }
}

async function requireFile(file) {
  if (!(await lstat(file)).isFile()) {
    throw new Error(`Expected a regular file, not a symlink: ${file}`)
  }
}

async function requireToolchainFile(file, mode, hint) {
  try {
    await access(file, mode)
  }
  catch (cause) {
    throw new Error(`Cannot use ${file}. ${hint}`, { cause })
  }
}

async function run(command, args, cwd, env) {
  try {
    await exec(command, args, { cwd, env })
  }
  catch (cause) {
    const tool = path.basename(command)
    if (cause.code === 'ENOENT') {
      throw new Error(`Cannot find ${tool}: ${command}. Check the Android SDK, JAVA_HOME and that zip is on PATH.`, { cause })
    }
    throw new Error(`${tool} failed: ${cause.stderr?.trim() || cause.stdout?.trim() || cause.message}`, { cause })
  }
}

async function publishApk(signed, destination, tempRoot, canonicalTempRoot) {
  const parent = path.dirname(destination)
  if (parent === path.join(dist, 'android')) {
    await requireDirectory(dist)
    try {
      await mkdir(parent)
    }
    catch (error) {
      if (error.code !== 'EEXIST') {
        throw error
      }
    }
  }
  await requireDirectory(parent)
  const canonicalParent = await realpath(parent)
  // macOS 的系统临时目录可能从 /var 指向 /private/var；只接受该根的别名。
  const tempRelative = path.relative(tempRoot, parent)
  const underTemp = tempRelative !== '..' && !tempRelative.startsWith(`..${path.sep}`) && !path.isAbsolute(tempRelative)
  const expectedParent = underTemp ? path.join(canonicalTempRoot, tempRelative) : parent
  if (canonicalParent !== expectedParent) {
    throw new Error(`Android APK output parent must not traverse symlinks: ${parent}`)
  }
  const output = path.join(canonicalParent, path.basename(destination))
  try {
    await requireFile(output)
  }
  catch (error) {
    if (error.code !== 'ENOENT') {
      throw error
    }
  }

  // 编译暂存与目标可能不在同一文件系统；在目标同目录原子替换已校验的 APK。
  const staging = await mkdtemp(path.join(canonicalParent, '.wevu-android-'))
  try {
    const candidate = path.join(staging, path.basename(output))
    await copyFile(signed, candidate)
    await rename(candidate, output)
  }
  finally {
    await rm(staging, { force: true, recursive: true })
  }
}

export async function buildAndroid(destination, { game: gameId, appName, appId, webBuild }, toolchain) {
  const game = path.join(web, gameId)
  const output = path.resolve(destination)
  try {
    for (const directory of [dist, web, game]) {
      await requireDirectory(directory)
    }
    await requireFile(path.join(game, 'index.html'))
  }
  catch (cause) {
    if (cause.code !== 'ENOENT') {
      throw cause
    }
    throw new Error(`Run pnpm --filter wevu-graphics-games ${webBuild} before packaging the Android APK`, { cause })
  }

  const manifest = path.join(sources, 'AndroidManifest.xml')
  const activity = path.join(sources, 'MainActivity.java')
  await requireDirectory(sources)
  await requireFile(manifest)
  await requireFile(activity)

  const { sdk, javaHome, env } = toolchain
  const tools = path.join(sdk, 'build-tools', buildToolsVersion)
  const androidJar = path.join(sdk, 'platforms', platformVersion, 'android.jar')
  const javaBin = path.join(javaHome, 'bin')
  await requireToolchainFile(androidJar, constants.R_OK, `Install Android SDK Platform ${platformVersion} in the configured SDK.`)
  for (const tool of ['aapt2', 'd8', 'zipalign', 'apksigner']) {
    await requireToolchainFile(path.join(tools, tool), constants.X_OK, `Install Android SDK Build Tools ${buildToolsVersion} in the configured SDK.`)
  }
  for (const tool of ['java', 'javac', 'keytool']) {
    await requireToolchainFile(path.join(javaBin, tool), constants.X_OK, 'Point JAVA_HOME to an installed JDK, not a JRE.')
  }

  const tempRoot = path.resolve(tmpdir())
  const canonicalTempRoot = await realpath(tempRoot)
  const scratch = await mkdtemp(path.join(canonicalTempRoot, 'wevu-android-'))
  try {
    const assets = path.join(scratch, 'assets')
    const classes = path.join(scratch, 'classes')
    const dex = path.join(scratch, 'dex')
    const unsigned = path.join(scratch, 'unsigned.apk')
    const aligned = path.join(scratch, 'aligned.apk')
    const signed = path.join(scratch, 'signed.apk')
    const keyStore = path.join(scratch, 'signing.p12')

    await cp(game, path.join(assets, 'Game'), {
      recursive: true,
      async filter(source) {
        const stat = await lstat(source)
        if (!stat.isFile() && !stat.isDirectory()) {
          throw new Error(`Android game assets must be regular files and directories: ${source}`)
        }
        // AAPT2 会跳过隐藏条目；拒绝输入而不是悄悄漏打包。
        if (path.basename(source).startsWith('.')) {
          throw new Error(`AAPT2 cannot package hidden entries in Android game assets: ${source}`)
        }
        return true
      },
    })
    await mkdir(classes)
    await mkdir(dex)

    const sdkRun = (tool, args, childEnv = env) => run(path.join(tools, tool), args, scratch, childEnv)
    let packageManifest = manifest
    const applicationId = []
    if (gameId !== 'dungeon') {
      packageManifest = path.join(scratch, 'AndroidManifest.xml')
      const manifestXml = await readFile(manifest, 'utf8')
      await writeFile(packageManifest, manifestXml.replace('android:label="Dungeon"', `android:label="${appName}"`))
      applicationId.push('--rename-manifest-package', appId)
    }
    await sdkRun('aapt2', ['link', '-I', androidJar, '--manifest', packageManifest, ...applicationId, '-A', assets, '-o', unsigned])
    await run(path.join(javaBin, 'javac'), [
      '-source',
      '8',
      '-target',
      '8',
      '-encoding',
      'UTF-8',
      '-bootclasspath',
      androidJar,
      '-classpath',
      classes,
      '-proc:none',
      '-d',
      classes,
      activity,
    ], scratch, env)
    const activityClasses = path.join(classes, 'dev', 'wevu', 'dungeon')
    const classFiles = (await readdir(activityClasses)).map(file => path.join(activityClasses, file))
    await sdkRun('d8', ['--min-api', minApi, '--lib', androidJar, '--output', dex, ...classFiles])
    await run('zip', ['-q', '-0', '-MM', unsigned, 'classes.dex'], dex, { ...env, ZIP: '', ZIPOPT: '' })
    await sdkRun('zipalign', ['4', unsigned, aligned])

    const signingEnv = { ...env, WEVU_ANDROID_KEY_PASSWORD: randomBytes(24).toString('hex') }
    const password = 'WEVU_ANDROID_KEY_PASSWORD'
    await run(path.join(javaBin, 'keytool'), [
      '-genkeypair',
      '-noprompt',
      '-keystore',
      keyStore,
      '-storetype',
      'PKCS12',
      '-storepass:env',
      password,
      '-keypass:env',
      password,
      '-alias',
      'dungeon',
      '-keyalg',
      'RSA',
      '-keysize',
      '2048',
      '-validity',
      '365',
      '-dname',
      'CN=Wevu Dungeon Android Sample',
    ], scratch, signingEnv)
    await sdkRun('apksigner', [
      'sign',
      '--ks',
      keyStore,
      '--ks-key-alias',
      'dungeon',
      '--ks-pass',
      `env:${password}`,
      '--v4-signing-enabled',
      'false',
      '--out',
      signed,
      aligned,
    ], signingEnv)
    await sdkRun('apksigner', ['verify', signed])
    await publishApk(signed, output, tempRoot, canonicalTempRoot)
  }
  finally {
    await rm(scratch, { force: true, recursive: true })
  }
}
