import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, lstat, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'
import { releaseNightly } from 'repoctl'
import { verifyNativeArtifactReceipt } from './nativeAddonPublication/artifactReceipt.mjs'
import { nativeTargets } from './nativeAddonPublication/targets.mjs'

const repositoryRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)))

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

async function copyRegularFile(source, destination) {
  const stats = await lstat(source)
  if (!stats.isFile() || stats.isSymbolicLink()) {
    throw new Error(`Nightly native artifact must be a regular file: ${source}`)
  }
  await mkdir(path.dirname(destination), { recursive: true })
  await copyFile(source, destination)
}

/** 校验临时目录中的平台回执后，仅把 native 二进制加入 repoctl 的 Git archive。 */
export async function prepareNativeArtifacts(sourceRoot, context, options) {
  const verificationRoot = await mkdtemp(path.join(tmpdir(), 'repoctl-nightly-native-'))
  try {
    await copyRegularFile(
      path.join(options.publicationRoot, 'packages/ast-native/package.json'),
      path.join(verificationRoot, 'packages/ast-native/package.json'),
    )
    const artifacts = []
    for (const target of nativeTargets) {
      const packageDirectory = path.join(sourceRoot, ...target.packageDirectory.split('/'))
      const binaryPath = path.join(packageDirectory, target.binaryName)
      const verificationPackage = path.join(verificationRoot, ...target.packageDirectory.split('/'))
      for (const filename of ['package.json', target.binaryName, 'repoctl-native-artifact.json']) {
        await copyRegularFile(path.join(packageDirectory, filename), path.join(verificationPackage, filename))
      }
      await verifyNativeArtifactReceipt({
        root: verificationRoot,
        targetId: target.id,
        sourceSha: options.sourceSha,
      })
      artifacts.push({ target, binaryPath })
    }

    const files = []
    for (const { target, binaryPath } of artifacts) {
      const relativePath = path.posix.join(target.packageDirectory, target.binaryName)
      const bytes = await readFile(binaryPath)
      const destinationPath = path.join(context.directory, ...relativePath.split('/'))
      await mkdir(path.dirname(destinationPath), { recursive: true })
      await copyFile(binaryPath, destinationPath)
      files.push({ path: relativePath, sha256: sha256(bytes) })
    }
    return {
      files,
      metadata: {
        source: 'release.yml native-addon-build artifacts',
        targets: nativeTargets.map(target => target.id).join(','),
      },
    }
  }
  finally {
    await rm(verificationRoot, { recursive: true, force: true })
  }
}

function optionValue(args, name) {
  const index = args.indexOf(name)
  return index === -1 ? undefined : args[index + 1]
}

async function main() {
  const args = process.argv.slice(2)
  if (!args.includes('--publish')) {
    throw new Error('Nightly native artifact entry requires --publish.')
  }
  const artifactRoot = process.env.REPOCTL_NIGHTLY_NATIVE_ARTIFACT_ROOT
  if (!artifactRoot) {
    throw new Error('Nightly native artifact staging root is required.')
  }
  const configPath = path.join(repositoryRoot, 'repoctl.config.ts')
  const configModule = await createJiti(import.meta.url).import(configPath, { default: true })
  const config = configModule.commands?.release
  if (!config) {
    throw new Error('repoctl release configuration is missing.')
  }
  const report = await releaseNightly({
    cwd: repositoryRoot,
    config,
    publish: true,
    dryRun: args.includes('--dry-run'),
    outputDirectory: optionValue(args, '--output'),
    prepareSource: context => prepareNativeArtifacts(path.resolve(artifactRoot), context, {
      publicationRoot: repositoryRoot,
      sourceSha: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repositoryRoot, encoding: 'utf8' }).trim(),
    }),
  })
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  if (report.status === 'failed') {
    process.exitCode = 1
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main()
  }
  catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}
