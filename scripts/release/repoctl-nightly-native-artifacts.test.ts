import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { writeNativeArtifactReceipt } from '../nativeAddonPublication/artifactReceipt.mjs'
import { nativeTargets } from '../nativeAddonPublication/targets.mjs'
import { prepareNativeArtifacts } from '../repoctl-nightly-native-artifacts.mjs'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true })))
})

describe('nightly native artifact preparation', () => {
  async function createFixture() {
    const root = await mkdtemp(path.join(tmpdir(), 'repoctl-nightly-native-'))
    temporaryDirectories.push(root)
    const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
    const publicationRoot = path.join(root, 'checkout')
    const sourceRoot = path.join(root, 'download')
    const isolatedRoot = path.join(root, 'isolated')
    const sourceSha = 'a'.repeat(40)

    await mkdir(path.join(publicationRoot, 'packages/ast-native'), { recursive: true })
    await copyFile(
      path.join(repositoryRoot, 'packages/ast-native/package.json'),
      path.join(publicationRoot, 'packages/ast-native/package.json'),
    )
    await mkdir(path.join(sourceRoot, 'packages/ast-native'), { recursive: true })
    await copyFile(
      path.join(repositoryRoot, 'packages/ast-native/package.json'),
      path.join(sourceRoot, 'packages/ast-native/package.json'),
    )

    for (const target of nativeTargets) {
      const relative = path.posix.join(target.packageDirectory, target.binaryName)
      const packageManifest = path.join(repositoryRoot, target.packageDirectory, 'package.json')
      const checkoutManifest = path.join(publicationRoot, target.packageDirectory, 'package.json')
      const downloadedManifest = path.join(sourceRoot, target.packageDirectory, 'package.json')
      await mkdir(path.dirname(checkoutManifest), { recursive: true })
      await mkdir(path.dirname(downloadedManifest), { recursive: true })
      await copyFile(packageManifest, checkoutManifest)
      await copyFile(packageManifest, downloadedManifest)
      const source = path.join(sourceRoot, ...relative.split('/'))
      await writeFile(source, `binary:${target.id}`)
      await writeNativeArtifactReceipt({ root: sourceRoot, targetId: target.id, sourceSha })
    }

    execFileSync('git', ['init', '-q'], { cwd: publicationRoot })
    execFileSync('git', ['config', 'user.name', 'Release Test'], { cwd: publicationRoot })
    execFileSync('git', ['config', 'user.email', 'release-test@example.invalid'], { cwd: publicationRoot })
    execFileSync('git', ['add', '-A'], { cwd: publicationRoot })
    execFileSync('git', ['commit', '-qm', 'fixture'], { cwd: publicationRoot })

    return { publicationRoot, sourceRoot, isolatedRoot, sourceSha }
  }

  it('validates every receipt, adds only binaries to the release archive and keeps the checkout clean', async () => {
    const fixture = await createFixture()
    const receipt = await prepareNativeArtifacts(fixture.sourceRoot, { directory: fixture.isolatedRoot }, {
      publicationRoot: fixture.publicationRoot,
      sourceSha: fixture.sourceSha,
    })

    expect(receipt.files).toHaveLength(nativeTargets.length)
    expect(receipt.metadata).toEqual({
      source: 'release.yml native-addon-build artifacts',
      targets: nativeTargets.map(target => target.id).join(','),
    })
    for (const target of nativeTargets) {
      const relative = path.posix.join(target.packageDirectory, target.binaryName)
      const destination = path.join(fixture.isolatedRoot, ...relative.split('/'))
      const bytes = await readFile(destination)
      expect(bytes.toString('utf8')).toBe(`binary:${target.id}`)
      expect(receipt.files).toContainEqual({
        path: relative,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      })
      await expect(readFile(path.join(fixture.isolatedRoot, target.packageDirectory, 'repoctl-native-artifact.json'))).rejects.toMatchObject({ code: 'ENOENT' })
    }
    expect(execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: fixture.publicationRoot, encoding: 'utf8' })).toBe('')
  })

  it('rejects a mismatched source receipt before adding any binary to the archive', async () => {
    const fixture = await createFixture()
    const target = nativeTargets.at(-1)!
    const receiptPath = path.join(fixture.sourceRoot, target.packageDirectory, 'repoctl-native-artifact.json')
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8')) as { sourceSha: string }
    receipt.sourceSha = 'b'.repeat(40)
    await writeFile(receiptPath, `${JSON.stringify(receipt)}\n`)

    await expect(prepareNativeArtifacts(fixture.sourceRoot, { directory: fixture.isolatedRoot }, {
      publicationRoot: fixture.publicationRoot,
      sourceSha: fixture.sourceSha,
    })).rejects.toThrow('does not match recovery source')
    for (const nativeTarget of nativeTargets) {
      await expect(readFile(path.join(fixture.isolatedRoot, nativeTarget.packageDirectory, nativeTarget.binaryName))).rejects.toMatchObject({ code: 'ENOENT' })
    }
  })
})
