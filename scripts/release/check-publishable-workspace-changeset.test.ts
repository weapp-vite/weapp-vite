import type { PublishableWorkspacePackageEntry } from '../check-publishable-workspace-changeset'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { bundleRequire } from 'bundle-require'
import { it } from 'vitest'
import { discoverPackageSkills } from '../../skills/scripts/package-skills.mjs'
import {
  collectChangesetPackages as collectChangesetPackagesFromUtils,
  extractChangesetPackages,
  hasNonReleaseArtifactTemplateChange,
  hasReleaseArtifactsForPackage,
} from '../changeset-utils'
import {
  collectConstantsDependentReleaseIssues,
  collectPublishableWorkspaceChangesetIssues,
  collectPublishableWorkspacePackages,
  isCurrentModuleEntry,
  isPublishableWorkspaceManifestPath,
  isReleaseWorthyWorkspaceFile,
} from '../check-publishable-workspace-changeset'
import { collectWorkspaceProtocolViolations } from '../check-publishable-workspace-dependency-protocols'
import { collectConstantsReleaseVersionIssues } from '../check-weapp-core-constants-release-version'

it('extractChangesetPackages reads package names from frontmatter', () => {
  const packages = extractChangesetPackages([
    '---',
    '"weapp-vite": patch',
    '"@weapp-core/init": patch',
    '---',
    '',
    'summary',
  ].join('\n'))

  assert.deepEqual(packages, ['weapp-vite', '@weapp-core/init'])
})

it('collectChangesetPackages ignores deleted changeset files', async () => {
  const existingFile = path.resolve(process.cwd(), '.changeset/__codex-existing-changeset__.md')
  await fs.writeFile(existingFile, [
    '---',
    '"weapp-vite": patch',
    '---',
    '',
    'summary',
  ].join('\n'))

  try {
    const packages = await collectChangesetPackagesFromUtils([
      existingFile,
      path.resolve(process.cwd(), '.changeset/__codex-missing-changeset__.md'),
    ])

    assert.deepEqual([...packages], ['weapp-vite'])
  }
  finally {
    await fs.rm(existingFile, { force: true })
  }
})

it('hasReleaseArtifactsForPackage detects release-generated package files', () => {
  assert.equal(
    hasReleaseArtifactsForPackage([
      'packages/create-weapp-vite/package.json',
      'templates/weapp-vite-lib-template/package.json',
    ], 'packages/create-weapp-vite'),
    true,
  )
  assert.equal(
    hasReleaseArtifactsForPackage([
      'templates/weapp-vite-lib-template/package.json',
    ], 'packages/create-weapp-vite'),
    false,
  )
})

it('hasNonReleaseArtifactTemplateChange ignores release-only template artifacts', () => {
  assert.equal(
    hasNonReleaseArtifactTemplateChange([
      'templates/weapp-vite-lib-template/package.json',
      'templates/weapp-vite-lib-template/CHANGELOG.md',
    ]),
    false,
  )
  assert.equal(
    hasNonReleaseArtifactTemplateChange([
      'templates/weapp-vite-lib-template/src/index.ts',
    ]),
    true,
  )
})

it('isCurrentModuleEntry resolves relative argv paths without throwing', () => {
  const entryArg = path.relative(process.cwd(), path.resolve(process.cwd(), 'scripts/check-publishable-workspace-changeset.ts'))
  const moduleUrl = pathToFileURL(path.resolve(process.cwd(), entryArg)).href

  assert.equal(isCurrentModuleEntry(entryArg, moduleUrl), true)
  assert.equal(isCurrentModuleEntry('scripts/other-script.ts', moduleUrl), false)
  assert.equal(isCurrentModuleEntry(undefined, moduleUrl), false)
})

it('isPublishableWorkspaceManifestPath keeps @mpcore/test and drops nested fixtures', () => {
  assert.equal(isPublishableWorkspaceManifestPath('mpcore/packages/test/package.json'), true)
  assert.equal(isPublishableWorkspaceManifestPath('packages/weapp-vite/package.json'), true)
  assert.equal(
    isPublishableWorkspaceManifestPath('packages/weapp-vite/test/fixtures/app/package.json'),
    false,
  )
  assert.equal(
    isPublishableWorkspaceManifestPath('extensions/vscode/scripts/fixtures/vscode-vsix-test-harness/package.json'),
    false,
  )
})

it('collectPublishableWorkspacePackages includes @mpcore/test and excludes vscode fixtures', async () => {
  const names = (await collectPublishableWorkspacePackages()).map(pkg => pkg.name)
  assert.equal(names.includes('@mpcore/test'), true)
  assert.equal(names.includes('weapp-vite-vscode-vsix-test-harness'), false)
})

it('isReleaseWorthyWorkspaceFile ignores test and docs noise', () => {
  assert.equal(isReleaseWorthyWorkspaceFile('packages/demo/src/index.ts', 'packages/demo'), true)
  assert.equal(isReleaseWorthyWorkspaceFile('packages/demo/bin/cli.js', 'packages/demo'), true)
  assert.equal(isReleaseWorthyWorkspaceFile('packages/demo/test/index.test.ts', 'packages/demo'), false)
  assert.equal(isReleaseWorthyWorkspaceFile('packages/demo/README.md', 'packages/demo'), false)
  assert.equal(isReleaseWorthyWorkspaceFile('packages/demo/vitest.config.ts', 'packages/demo'), false)
  assert.equal(isReleaseWorthyWorkspaceFile('packages/demo/vitest/partition.ts', 'packages/demo'), false)
  assert.equal(isReleaseWorthyWorkspaceFile('packages/demo/src/vitest/partition.ts', 'packages/demo'), true)
  // 包根 scripts/ 只是仓库工具入口，不进入发布产物；src 内同名目录仍是源码。
  assert.equal(isReleaseWorthyWorkspaceFile('packages/demo/scripts/build.mjs', 'packages/demo'), false)
  assert.equal(isReleaseWorthyWorkspaceFile('packages/demo/src/scripts/build.mjs', 'packages/demo'), true)
})

it('keeps the scripts exemption valid: no publishable package ships scripts', async () => {
  const packages = await collectPublishableWorkspacePackages()
  for (const pkg of packages) {
    const hasScriptsDir = await fs.stat(path.join(pkg.dir, 'scripts')).then(() => true, () => false)
    if (!hasScriptsDir) {
      continue
    }
    const manifest = JSON.parse(await fs.readFile(path.join(pkg.dir, 'package.json'), 'utf8'))
    assert.equal(Array.isArray(manifest.files), true, `${pkg.name} 有 scripts/ 时必须显式声明 files`)
    assert.equal(manifest.files.some((entry: string) => entry === 'scripts' || entry.startsWith('scripts/')), false, pkg.name)
  }
})

it('requires a changeset for packaged skill instructions but not package-root contributor instructions', () => {
  const packages = [
    { dir: 'packages/dashboard', name: '@weapp-vite/dashboard', localWorkspaceDependencies: [] },
    { dir: 'packages/weapp-vite', name: 'weapp-vite', localWorkspaceDependencies: [] },
  ]
  const agentGuides = ['packages/dashboard/AGENTS.md', 'packages/weapp-vite/AGENTS.md', 'packages/weapp-vite/CLAUDE.md']
  const changesetPackages = new Set<string>()
  assert.deepEqual(collectPublishableWorkspaceChangesetIssues({
    packages,
    changedFiles: agentGuides,
    changesetPackages,
  }), [])
  const issues = collectPublishableWorkspaceChangesetIssues({
    packages,
    changedFiles: [...agentGuides, 'packages/weapp-vite/skills/demo/AGENTS.md'],
    changesetPackages,
  })
  assert.equal(issues.length, 1)
  assert.match(issues[0]!, /Missing in changesets: weapp-vite$/)
})

it('isReleaseWorthyWorkspaceFile excludes package-root Vitest variant configs without hiding source or build config changes', () => {
  for (const file of [
    'vitest.e2e.config.ts',
    'vitest.bench.config.mts',
    'vitest.watch-native.config.cts',
    'vitest.web.config.js',
    'vitest.e2e.ci.build-only.config.mjs',
    'vitest.compat.config.cjs',
  ]) {
    assert.equal(isReleaseWorthyWorkspaceFile(`packages/demo/${file}`, 'packages/demo'), false, file)
  }
  for (const file of [
    'src/vitest.e2e.config.ts',
    'src/vitestAdapter.ts',
    'vite.e2e.config.ts',
    'tsdown.config.ts',
    'package.json',
    'vitest.e2e.config.ts.backup',
    'vitest.e2e.config.d.ts',
  ]) {
    assert.equal(isReleaseWorthyWorkspaceFile(`packages/demo/${file}`, 'packages/demo'), true, file)
  }
})

it('collectPublishableWorkspaceChangesetIssues reports missing changed packages and releasing dependents', () => {
  const packages: PublishableWorkspacePackageEntry[] = [
    {
      dir: '@weapp-core/init',
      name: '@weapp-core/init',
      localWorkspaceDependencies: [],
    },
    {
      dir: 'packages/weapp-vite',
      name: 'weapp-vite',
      localWorkspaceDependencies: ['@weapp-core/init'],
    },
  ]

  const issues = collectPublishableWorkspaceChangesetIssues({
    packages,
    changedFiles: ['@weapp-core/init/src/index.ts', 'packages/weapp-vite/README.md'],
    changesetPackages: new Set(['weapp-vite']),
  })

  assert.equal(issues.length, 2)
  assert.match(issues[0]!, /Missing changeset/)
  assert.match(issues[0]!, /@weapp-core\/init/)
  assert.match(issues[1]!, /weapp-vite -> @weapp-core\/init/)
})

it('collectPublishableWorkspaceChangesetIssues accepts complete release sets', () => {
  const packages: PublishableWorkspacePackageEntry[] = [
    {
      dir: '@weapp-core/init',
      name: '@weapp-core/init',
      localWorkspaceDependencies: [],
    },
    {
      dir: 'packages/weapp-vite',
      name: 'weapp-vite',
      localWorkspaceDependencies: ['@weapp-core/init'],
    },
  ]

  const issues = collectPublishableWorkspaceChangesetIssues({
    packages,
    changedFiles: ['@weapp-core/init/src/index.ts', 'packages/weapp-vite/src/index.ts'],
    changesetPackages: new Set(['weapp-vite', '@weapp-core/init']),
  })

  assert.deepEqual(issues, [])
})

it('requires the owning release for package-local skill bodies, references and metadata', async () => {
  const owners = await discoverPackageSkills()
  assert.ok(owners.length > 0)
  const packages = owners.map(pkg => ({ dir: pkg.directory, name: pkg.name, localWorkspaceDependencies: [] }))
  for (const pkg of owners) {
    for (const skill of pkg.skills) {
      const skillDirectory = path.resolve(process.cwd(), pkg.directory, 'skills', skill)
      const entries = await fs.readdir(skillDirectory, { recursive: true, withFileTypes: true })
      for (const entry of entries.filter(entry => entry.isFile())) {
        const file = `${pkg.directory}/skills/${skill}/${path.relative(skillDirectory, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')}`
        const options = { packages, changedFiles: [file], changesetPackages: new Set<string>() }
        assert.deepEqual(collectPublishableWorkspaceChangesetIssues(options), [
          `Missing changeset for releasable publishable workspace packages.\nChanged packages: ${pkg.name}\nMissing in changesets: ${pkg.name}`,
        ], file)
        assert.deepEqual(collectPublishableWorkspaceChangesetIssues({ ...options, changesetPackages: new Set([pkg.name]) }), [], file)
      }
    }
  }
  assert.deepEqual(collectPublishableWorkspaceChangesetIssues({ packages, changedFiles: ['skills/release-and-changeset-best-practices/SKILL.md'], changesetPackages: new Set() }), [])
})

it('accepts a frozen changed-file list for shallow lightweight checkouts', async () => {
  const run = (files?: string) => promisify(execFile)(process.execPath, ['--import', 'tsx', 'scripts/check-publishable-workspace-changeset.ts', ...(files === undefined ? [] : ['--changed-files', files])], { cwd: process.cwd() })
  await run('[]')
  await run(JSON.stringify(['skills/release-and-changeset-best-practices/SKILL.md', 'AGENTS.md']))
  const rejected = async (files: string, message: RegExp) => {
    await assert.rejects(run(files), (error: NodeJS.ErrnoException & { stderr?: string }) => error.code === 1 && message.test(error.stderr ?? ''))
  }
  await rejected(JSON.stringify(['packages/weapp-vite/skills/weapp-vite-best-practices/SKILL.md']), /Missing changeset for releasable publishable workspace packages\.\r?\nChanged packages: weapp-vite\r?\nMissing in changesets: weapp-vite/u)
  await rejected('{}', /--changed-files must be a JSON array of repository-relative paths/u)
}, 60_000)

it('collectPublishableWorkspaceChangesetIssues requires constants dependents when constants releases', () => {
  const packages: PublishableWorkspacePackageEntry[] = [
    {
      dir: '@weapp-core/constants',
      name: '@weapp-core/constants',
      localWorkspaceDependencies: [],
    },
    {
      dir: 'packages-runtime/wevu',
      name: 'wevu',
      localWorkspaceDependencies: ['@weapp-core/constants'],
    },
    {
      dir: 'packages/weapp-vite',
      name: 'weapp-vite',
      localWorkspaceDependencies: ['@weapp-core/constants', 'wevu'],
    },
  ]

  const issues = collectPublishableWorkspaceChangesetIssues({
    packages,
    changedFiles: ['@weapp-core/constants/src/index.ts'],
    changesetPackages: new Set(['@weapp-core/constants']),
  })

  assert.equal(issues.length, 1)
  assert.match(issues[0]!, /public direct dependents/)
  assert.match(issues[0]!, /weapp-vite/)
  assert.match(issues[0]!, /wevu/)
})

it('collectConstantsDependentReleaseIssues accepts complete constants release sets', () => {
  const issues = collectConstantsDependentReleaseIssues({
    packages: [
      {
        dir: '@weapp-core/constants',
        name: '@weapp-core/constants',
        localWorkspaceDependencies: [],
      },
      {
        dir: 'packages-runtime/wevu',
        name: 'wevu',
        localWorkspaceDependencies: ['@weapp-core/constants'],
      },
    ],
    changesetPackages: new Set(['@weapp-core/constants', 'wevu']),
  })

  assert.deepEqual(issues, [])
})

it('repoctl release lifecycle keeps PR-only intent guards outside main push checks', async () => {
  const configPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../repoctl.config.ts',
  )
  const { mod } = await bundleRequire<{
    default: {
      commands: {
        release: {
          hooks: {
            beforeVersion: string[]
            afterVersion: string[]
            beforePublish: string[]
            afterPublish: Array<{ script: string, continueOnError?: boolean }>
          }
          qualityScripts: string[]
        }
      }
    }
  }>({ filepath: configPath })
  const config = mod.default
  const releaseConfig = config.commands.release

  assert.deepEqual(releaseConfig.qualityScripts, [
    'test:release',
    'check:changeset:frontmatter',
    'check:weapp-core-constants-dependency-range',
    'check:rolldown:single-version',
    'lint',
    'ci:release',
    'test:packages',
    'test:types',
  ])
  assert.equal(releaseConfig.qualityScripts.includes('check:publishable-workspace-dependency-protocols'), false)
  assert.equal(releaseConfig.qualityScripts.includes('check:publishable-workspace-changeset'), false)
  assert.equal(releaseConfig.qualityScripts.includes('check:weapp-core-constants-changeset'), false)
  assert.deepEqual(releaseConfig.hooks, {
    beforeVersion: ['catalog:sync:create-weapp-vite'],
    afterVersion: ['check:weapp-core-constants-release-version'],
    beforePublish: ['check:weapp-core-constants-release-version'],
    afterPublish: [
      { script: 'release:vscode-marketplace' },
    ],
  })
})

it('ci:release keeps release build concurrency bounded', async () => {
  const packageJsonPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../package.json',
  )
  const content = await fs.readFile(packageJsonPath, 'utf8')
  const packageJson = JSON.parse(content) as {
    scripts?: Record<string, string>
  }

  const releaseBuildScript = packageJson.scripts?.['ci:release'] ?? ''

  assert.match(releaseBuildScript, /turbo run --concurrency=2\b/)
})

it('collectConstantsReleaseVersionIssues reports unchanged versions with changed constants sources', () => {
  const issues = collectConstantsReleaseVersionIssues({
    changedFiles: ['@weapp-core/constants/src/index.ts'],
    packageName: '@weapp-core/constants',
    tagExists: true,
    version: '0.1.7',
  })

  assert.equal(issues.length, 1)
  assert.match(issues[0]!, /@weapp-core\/constants is still at 0\.1\.7/)
})

it('collectConstantsReleaseVersionIssues accepts constants versions without an existing tag', () => {
  const issues = collectConstantsReleaseVersionIssues({
    changedFiles: ['@weapp-core/constants/src/index.ts'],
    packageName: '@weapp-core/constants',
    tagExists: false,
    version: '0.1.8',
  })

  assert.deepEqual(issues, [])
})

it('collectWorkspaceProtocolViolations allows compatible ranges for internal peer dependencies', () => {
  const workspacePackageNames = new Set(['@weapp-core/constants', 'wevu'])
  const workspacePackageVersions = new Map([
    ['@weapp-core/constants', '0.1.7'],
    ['wevu', '7.15.0'],
  ])

  assert.deepEqual(
    collectWorkspaceProtocolViolations({
      file: 'packages-runtime/wevu/package.json',
      packageJson: {
        name: 'wevu',
        dependencies: {
          '@weapp-core/constants': 'workspace:*',
        },
      },
      workspacePackageNames,
      workspacePackageVersions,
    }),
    [],
  )

  const violations = collectWorkspaceProtocolViolations({
    file: 'packages-runtime/wevu/package.json',
    packageJson: {
      name: 'wevu',
      dependencies: {
        '@weapp-core/constants': 'workspace:^',
      },
    },
    workspacePackageNames,
    workspacePackageVersions,
  })

  assert.equal(violations.length, 1)
  assert.match(violations[0]!, /workspace:\^/)

  for (const spec of ['workspace:^', 'workspace:~', '^7.14.0']) {
    assert.deepEqual(
      collectWorkspaceProtocolViolations({
        file: 'packages-runtime/bloub/package.json',
        packageJson: {
          name: '@wevu/bloub',
          peerDependencies: { wevu: spec },
        },
        workspacePackageNames,
        workspacePackageVersions,
      }),
      [],
    )
  }

  const peerViolations = collectWorkspaceProtocolViolations({
    file: 'packages-runtime/wevu-test-utils/package.json',
    packageJson: {
      name: '@wevu/test-utils',
      peerDependencies: {
        wevu: '<7.15.0',
      },
    },
    workspacePackageNames,
    workspacePackageVersions,
  })

  assert.equal(peerViolations.length, 1)
  assert.match(peerViolations[0]!, /peerDependencies\.wevu=<7\.15\.0/)
})

it('collectWorkspaceProtocolViolations ignores private package manifests', () => {
  const violations = collectWorkspaceProtocolViolations({
    file: 'apps/demo/package.json',
    packageJson: {
      name: 'demo',
      private: true,
      dependencies: {
        wevu: 'workspace:^',
      },
    },
    workspacePackageNames: new Set(['wevu']),
    workspacePackageVersions: new Map([['wevu', '7.15.0']]),
  })

  assert.deepEqual(violations, [])
})
