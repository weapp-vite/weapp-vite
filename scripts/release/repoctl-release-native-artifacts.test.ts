import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { restoreNativeArtifacts } from '../../.github/scripts/release-native-run.mjs'
import { writeNativeArtifactReceipt } from '../nativeAddonPublication/artifactReceipt.mjs'
import { nativeTargets, packageManifestForTarget } from '../nativeAddonPublication/targets.mjs'
import { validateNativePublication } from '../nativeAddonPublication/validate.mjs'
import {
  getStagedReleaseSourceCheckoutPath,
  prepareReleaseNativeArtifacts,
} from '../repoctl-release-native-artifacts.mjs'

const temporaryDirectories: string[] = []
const releaseVersion = '0.3.3'

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map(directory => rm(directory, { recursive: true, force: true })),
  )
})

function git(cwd: string, args: string[]) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

async function createReleaseFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'repoctl-release-native-'))
  temporaryDirectories.push(root)
  const sourceRoot = path.join(root, 'workspace')
  const temporaryRoot = path.join(root, 'tmp')
  await mkdir(path.join(sourceRoot, 'packages/ast-native'), { recursive: true })
  await mkdir(temporaryRoot, { recursive: true })

  const rootManifest = {
    name: '@weapp-vite/ast-native',
    version: releaseVersion,
    optionalDependencies: Object.fromEntries(
      nativeTargets.map(target => [target.packageName, 'workspace:*']),
    ),
  }
  await writeFile(
    path.join(sourceRoot, 'packages/ast-native/package.json'),
    `${JSON.stringify(rootManifest, null, 2)}\n`,
  )
  for (const target of nativeTargets) {
    const manifestPath = path.join(sourceRoot, target.packageDirectory, 'package.json')
    await mkdir(path.dirname(manifestPath), { recursive: true })
    await writeFile(
      manifestPath,
      `${JSON.stringify(packageManifestForTarget(target, releaseVersion), null, 2)}\n`,
    )
  }
  await writeFile(path.join(sourceRoot, '.gitignore'), 'packages/ast-native-*/**/*.node\n')

  git(sourceRoot, ['init'])
  git(sourceRoot, ['config', 'user.name', 'Release Test'])
  git(sourceRoot, ['config', 'user.email', 'release-test@example.invalid'])
  git(sourceRoot, ['add', '-A'])
  git(sourceRoot, ['commit', '-m', 'test fixture'])
  const sourceSha = git(sourceRoot, ['rev-parse', 'HEAD'])
  const runId = '54321'
  const runAttempt = '2'
  const checkoutRoot = await getStagedReleaseSourceCheckoutPath({
    sourceRoot,
    sourceSha,
    runId,
    runAttempt,
    temporaryRoot,
  })

  await mkdir(path.dirname(checkoutRoot), { recursive: true })
  git(sourceRoot, ['clone', '--shared', '--no-checkout', sourceRoot, checkoutRoot])
  git(checkoutRoot, ['checkout', '--detach', sourceSha])
  const gitDirectory = git(sourceRoot, ['rev-parse', '--git-dir'])
  const stageDirectory = path.resolve(sourceRoot, gitDirectory, 'repoctl-release-ci')
  await mkdir(stageDirectory, { recursive: true })
  await writeFile(
    path.join(stageDirectory, 'receipt.json'),
    `${JSON.stringify({
      schemaVersion: 1,
      action: 'publish',
      publish: true,
      done: ['plan', 'verify', 'prepare'],
      candidates: nativeTargets.map(target => ({
        name: target.packageName,
        version: releaseVersion,
      })),
    })}\n`,
  )

  for (const target of nativeTargets) {
    const binaryPath = path.join(sourceRoot, target.packageDirectory, target.binaryName)
    await writeFile(binaryPath, `fixture native binary for ${target.id}`)
    await writeNativeArtifactReceipt({
      root: sourceRoot,
      targetId: target.id,
      sourceSha,
    })
  }

  return { sourceRoot, temporaryRoot, sourceSha, runId, runAttempt, checkoutRoot }
}

describe('release recovery native artifacts', () => {
  it('injects all six validated binaries into the exact repoctl recovery checkout', async () => {
    const fixture = await createReleaseFixture()
    await expect(
      validateNativePublication({ root: fixture.checkoutRoot, requireBinaries: true }),
    ).rejects.toThrow()

    const result = await prepareReleaseNativeArtifacts(fixture)

    expect(result).toMatchObject({
      sourceSha: fixture.sourceSha,
      sourceVersion: releaseVersion,
      releaseVersion,
    })
    expect(result.files.map(file => file.path)).toEqual(
      nativeTargets.map(target => path.posix.join(target.packageDirectory, target.binaryName)),
    )
    expect(result.files.every(file => /^[a-f0-9]{64}$/.test(file.sha256))).toBe(true)
    for (const target of nativeTargets) {
      const relativePath = path.posix.join(target.packageDirectory, target.binaryName)
      const sourceBytes = await readFile(path.join(fixture.sourceRoot, ...relativePath.split('/')))
      const isolatedBytes = await readFile(
        path.join(fixture.checkoutRoot, ...relativePath.split('/')),
      )
      expect(isolatedBytes).toEqual(sourceBytes)
    }

    await expect(prepareReleaseNativeArtifacts(fixture)).resolves.toEqual(result)
  })

  it('validates the whole download before restoring only binaries and receipts', async () => {
    const { sourceRoot, checkoutRoot, temporaryRoot, sourceSha } = await createReleaseFixture()
    const downloadRoot = path.join(temporaryRoot, 'download')
    for (const { packageDirectory } of nativeTargets) {
      await cp(path.join(sourceRoot, packageDirectory), path.join(downloadRoot, packageDirectory), { recursive: true })
    }
    const first = nativeTargets[0]!
    const last = nativeTargets.at(-1)!
    const binary = path.join(checkoutRoot, first.packageDirectory, first.binaryName)
    const lastBinary = path.join(last.packageDirectory, last.binaryName)
    const args = { root: checkoutRoot, downloadRoot, sourceSha }
    await writeFile(path.join(downloadRoot, lastBinary), 'corrupt')
    await expect(restoreNativeArtifacts(args)).rejects.toThrow(/digest/)
    await expect(readFile(binary)).rejects.toMatchObject({ code: 'ENOENT' })

    await rm(path.join(downloadRoot, 'packages/ast-native'), { recursive: true })
    await cp(path.join(sourceRoot, lastBinary), path.join(downloadRoot, lastBinary))
    const firstPackage = path.join(downloadRoot, first.packageDirectory)
    const savedPackage = path.join(temporaryRoot, 'saved-package')
    if (process.platform === 'win32') {
      // Windows 普通用户无法创建文件符号链接，使用目录 junction 覆盖同一 symlink 拒绝路径。
      await cp(firstPackage, savedPackage, { recursive: true })
      await rm(firstPackage, { recursive: true })
      await symlink(savedPackage, firstPackage, 'junction')
      await expect(restoreNativeArtifacts(args)).rejects.toThrow(/real directory/)
      await expect(readFile(binary)).rejects.toMatchObject({ code: 'ENOENT' })
      await rm(firstPackage, { recursive: true })
      await cp(savedPackage, firstPackage, { recursive: true })
    }
    else {
      const firstReceipt = path.join(firstPackage, 'repoctl-native-artifact.json')
      const savedReceipt = path.join(temporaryRoot, 'saved-receipt.json')
      await cp(firstReceipt, savedReceipt)
      await rm(firstReceipt)
      await symlink(savedReceipt, firstReceipt)
      await expect(restoreNativeArtifacts(args)).rejects.toThrow(/regular file/)
      await expect(readFile(binary)).rejects.toMatchObject({ code: 'ENOENT' })
      await rm(firstReceipt)
      await cp(savedReceipt, firstReceipt)
    }
    await writeFile(path.join(downloadRoot, first.packageDirectory, 'unexpected.js'), 'unexpected')
    await restoreNativeArtifacts(args)
    await expect(readFile(binary, 'utf8')).resolves.toBe(`fixture native binary for ${first.id}`)
    await expect(readFile(path.join(checkoutRoot, first.packageDirectory, 'unexpected.js'))).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(path.join(checkoutRoot, last.packageDirectory, 'repoctl-native-artifact.json'), 'utf8')).resolves.toContain(sourceSha)
  })

  it('runs native injection only before a source-recovery upload', async () => {
    const workflowScript = fileURLToPath(
      new URL('../../.github/scripts/release-stage.sh', import.meta.url),
    )
    const content = await readFile(workflowScript, 'utf8')
    const injection = 'node scripts/repoctl-release-native-artifacts.mjs'
    const upload = 'pnpm exec repo release ci --stage "$1"'

    expect(content).toMatch(
      /if \[\[ "\$1" == upload && -n "\$\{REPO_RELEASE_RECOVERY_SOURCE_SHA:-\}" && "\$\{REPO_RELEASE_NATIVE_REQUIRED:-false\}" == true \]\]; then/,
    )
    expect(content.indexOf('if [[ "$1" == upload')).toBeLessThan(content.indexOf(injection))
    expect(content.indexOf(injection)).toBeLessThan(content.indexOf(upload))
  })

  it('rejects a recovery source that does not identify the staged checkout', async () => {
    const fixture = await createReleaseFixture()
    await expect(
      prepareReleaseNativeArtifacts({ ...fixture, sourceSha: 'a'.repeat(40) }),
    ).rejects.toThrow()
  })

  it('rejects a native artifact receipt from a different release source', async () => {
    const fixture = await createReleaseFixture()
    const receiptPath = path.join(
      fixture.sourceRoot,
      nativeTargets[0].packageDirectory,
      'repoctl-native-artifact.json',
    )
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8')) as { sourceSha: string }
    receipt.sourceSha = 'a'.repeat(40)
    await writeFile(receiptPath, `${JSON.stringify(receipt)}\n`)

    await expect(prepareReleaseNativeArtifacts(fixture)).rejects.toThrow('does not match recovery source')
  })
})
