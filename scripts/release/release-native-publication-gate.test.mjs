import { spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { Worker } from 'node:worker_threads'
import { afterEach, expect, it, vi } from 'vitest'
import { stringify } from 'yaml'
import { resolveNativePublicationGate } from '../../.github/scripts/release-native-publication-gate.mjs'
import { nativeTargets } from '../nativeAddonPublication/targets.mjs'

const fixtures = new Set()
const wrapper = '@weapp-vite/ast-native'
const ordinary = '@release-fixture/library'
const nativeNames = [wrapper, ...nativeTargets.map(target => target.packageName)]

afterEach(async () => {
  await Promise.all([...fixtures].map(root => rm(root, { force: true, recursive: true })))
  fixtures.clear()
})

async function createFixture({ pending, branch = 'main', versionRegistry } = {}) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'release-native-gate-')))
  fixtures.add(root)
  const version = branch === 'beta' ? '0.4.0-beta.0' : '0.4.0'
  const names = [...nativeNames, ordinary]
  const repository = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
  const write = async (file, content) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true })
    await writeFile(path.join(root, file), content)
  }
  await write('package.json', JSON.stringify({ private: true, packageManager: repository.packageManager }))
  await write('.gitignore', 'node_modules/\n')
  await write('pnpm-workspace.yaml', stringify({
    packages: ['packages/*'],
    ...(versionRegistry ? { registries: { 'default': versionRegistry, '@weapp-vite': versionRegistry } } : {}),
    versioning: {
      fixed: [nativeNames],
      changelog: { storage: 'repository' },
      ...(branch === 'beta' ? { lanes: Object.fromEntries(names.map(name => [name, 'beta'])) } : {}),
    },
  }))
  const manifestPath = name => `packages/${name.split('/').at(-1)}/package.json`
  for (const name of names) {
    await write(manifestPath(name), JSON.stringify({ name, version }))
  }
  if (pending) {
    await write('.changeset/update.md', `---\n"${pending}": patch\n---\n\n发布测试。\n`)
  }
  const commands = []
  const spawn = (command, args, options) => {
    commands.push([command, ...args])
    if (command !== 'git' && !(command === 'pnpm' && args[0].startsWith('--config.'))) {
      throw new Error(`Gate must not execute ${command} ${args.join(' ')}`)
    }
    return spawnSync(command, args, {
      ...options,
      ...(process.platform === 'win32' && command === 'pnpm' ? { shell: true } : {}),
    })
  }
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' })
    if (result.status !== 0) {
      throw new Error(result.stderr)
    }
    return result.stdout.trim()
  }
  git('init', '-q', '-b', branch)
  git('config', 'user.name', 'Release fixture')
  git('config', 'user.email', 'release@example.test')
  git('config', 'core.hooksPath', path.join(root, 'no-hooks'))
  git('config', 'commit.gpgsign', 'false')
  git('add', '.')
  git('commit', '-qm', 'chore: initial fixture')
  git('remote', 'add', 'origin', 'https://github.com/weapp-vite/weapp-vite.git')
  git('update-ref', `refs/remotes/origin/${branch}`, 'HEAD')
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_REF: `refs/heads/${branch}`,
    GITHUB_REF_NAME: branch,
    GITHUB_REPOSITORY: 'weapp-vite/weapp-vite',
    GITHUB_SHA: git('rev-parse', 'HEAD'),
    GITHUB_RUN_ID: '123',
    GITHUB_RUN_ATTEMPT: '1',
  }
  const unexpectedWrite = vi.fn(async () => {
    throw new Error('Gate must not write GitHub state')
  })
  const github = { readReleaseState: vi.fn(async () => undefined), writeReleaseState: unexpectedWrite }
  const queries = []
  let registry = async pkg => Response.json(pkg)
  const registryFetch = async (url, options) => {
    const parsed = new URL(url)
    expect(parsed.origin).toBe('https://registry.npmjs.org')
    expect(options.signal).toBeInstanceOf(AbortSignal)
    const [name, version] = parsed.pathname.slice(1).split('/').map(decodeURIComponent)
    const pkg = { name, version }
    queries.push(pkg)
    return registry(pkg)
  }
  return {
    root,
    write,
    git,
    env,
    github,
    commands,
    queries,
    version,
    registry(handler) { registry = handler },
    async prepare(names) {
      for (const name of names) {
        await write(manifestPath(name), JSON.stringify({ name, version: '0.4.1' }))
        await write(`packages/${name.split('/').at(-1)}/CHANGELOG.md`, '# Changelog\n\n## 0.4.1\n\n发布测试。\n')
      }
      git('add', '.')
      git('commit', '-qm', 'chore(release): version packages')
      const source = git('rev-parse', 'HEAD')
      await write('README.md', 'Newer source must remain untouched.\n')
      git('add', '.')
      git('commit', '-qm', 'docs: update readme')
      git('update-ref', 'refs/remotes/origin/main', 'HEAD')
      env.GITHUB_SHA = git('rev-parse', 'HEAD')
      env.REPO_RELEASE_RECOVERY_SOURCE_SHA = source
      env.REPO_RELEASE_MODE = 'publish'
      return source
    },
    run(overrides = {}) {
      return resolveNativePublicationGate({ root, env, config: {}, github, spawn, registryFetch, ...overrides })
    },
  }
}

it('keeps stable preparation and non-publishing modes independent of registry availability', async () => {
  const fixture = await createFixture({ pending: wrapper })
  fixture.registry(() => {
    throw new Error('Registry unavailable')
  })
  for (const mode of ['auto', 'prepare', 'reconcile', 'oidc-audit', 'bootstrap']) {
    fixture.env.REPO_RELEASE_MODE = mode
    await expect(fixture.run()).resolves.toMatchObject({ required: false, build: false })
  }
  expect(fixture.queries).toEqual([])
  expect(fixture.github.writeReleaseState).not.toHaveBeenCalled()
})

it('honors the official automatic release trigger skip', async () => {
  const fixture = await createFixture()
  await fixture.write('README.md', 'Documentation only.\n')
  fixture.git('add', '.')
  fixture.git('commit', '-qm', 'docs: update readme')
  fixture.env.GITHUB_EVENT_NAME = 'push'
  fixture.env.GITHUB_SHA = fixture.git('rev-parse', 'HEAD')
  await expect(fixture.run()).resolves.toMatchObject({ required: false, build: false, reason: expect.stringContaining('skip') })
  expect(fixture.queries).toEqual([])
})

it('builds all targets only when an exact native platform candidate is absent', async () => {
  const fixture = await createFixture()
  fixture.env.REPO_RELEASE_MODE = 'publish'
  fixture.registry(pkg => pkg.name === nativeTargets[2].packageName ? new Response('', { status: 404 }) : Response.json(pkg))
  await expect(fixture.run()).resolves.toMatchObject({ required: true, build: true })
  expect(fixture.queries).toHaveLength(6)
  expect(fixture.queries.every(pkg => pkg.version === '0.4.0' && pkg.name !== wrapper)).toBe(true)
  fixture.registry(pkg => Response.json(pkg))
  await expect(fixture.run()).resolves.toMatchObject({ required: false, build: false })
})

it('uses pnpm fixed-group propagation from a wrapper intent and queries the future prerelease versions', async ({ onTestFinished }) => {
  const worker = new Worker(new URL('./versionRegistryWorker.mjs', import.meta.url), {
    workerData: { names: nativeNames, version: '0.4.0-beta.0' },
  })
  onTestFinished(async () => {
    await worker.terminate()
  })
  const [versionRegistry] = await once(worker, 'message')
  const lookups = new Set()
  worker.on('message', name => lookups.add(name))
  const fixture = await createFixture({ pending: wrapper, branch: 'beta', versionRegistry })
  fixture.registry(() => new Response('', { status: 404 }))
  await expect(fixture.run()).resolves.toMatchObject({ required: true, build: true })
  expect(fixture.queries).toHaveLength(6)
  expect(fixture.queries.every(pkg => pkg.version === '0.4.0-beta.1')).toBe(true)
  await expect.poll(() => lookups).toEqual(new Set(nativeNames))
  fixture.registry(pkg => Response.json(pkg))
  await expect(fixture.run()).resolves.toMatchObject({ required: false, build: false })
  expect(JSON.parse(await readFile(path.join(fixture.root, 'packages/ast-native/package.json'), 'utf8')).version).toBe(fixture.version)
  expect(await readFile(path.join(fixture.root, '.changeset/update.md'), 'utf8')).toContain(wrapper)
}, 30_000)

it('limits publish-unpublished to its officially validated exact platform selection', async () => {
  const fixture = await createFixture()
  fixture.env.REPO_RELEASE_MODE = 'publish-unpublished'
  fixture.env.REPO_RELEASE_VERSION = '0.4.0'
  fixture.env.REPO_RELEASE_PACKAGE = wrapper
  await expect(fixture.run()).resolves.toMatchObject({ required: false, build: false })
  expect(fixture.queries).toEqual([])
  fixture.env.REPO_RELEASE_PACKAGE = nativeTargets[0].packageName
  fixture.registry(() => new Response('', { status: 404 }))
  await expect(fixture.run()).resolves.toMatchObject({ required: true, build: true })
  expect(fixture.queries).toEqual([{ name: nativeTargets[0].packageName, version: '0.4.0' }])
  fixture.env.REPO_RELEASE_VERSION = '99.0.0'
  await expect(fixture.run()).rejects.toThrow('matching workspace package and exact version')
})

it.each(['network', 'timeout', '401', '429', '500', 'json', 'mismatch'])('fails the gate on uncertain npm state (%s)', async (failure) => {
  const fixture = await createFixture()
  fixture.env.REPO_RELEASE_MODE = 'publish'
  fixture.registry(() => {
    if (failure === 'network') {
      throw new Error('Network unavailable')
    }
    if (failure === 'timeout') {
      throw new DOMException('Timed out', 'TimeoutError')
    }
    if (failure === 'json') {
      return new Response('not json')
    }
    if (failure === 'mismatch') {
      return Response.json({ name: wrapper, version: '99.0.0' })
    }
    return new Response('', { status: Number(failure) })
  })
  await expect(fixture.run()).rejects.toThrow()
})

it.each([false, true])('keeps source recovery candidates exact with artifact reuse %s', async (reuse) => {
  const fixture = await createFixture()
  await fixture.prepare(nativeNames)
  if (reuse) {
    fixture.env.REPO_RELEASE_NATIVE_RUN_ID = '456'
  }
  fixture.registry(() => new Response('', { status: 404 }))
  await expect(fixture.run()).resolves.toMatchObject({ required: true, build: !reuse })
  expect(fixture.queries).toHaveLength(6)
  expect(fixture.queries.every(pkg => pkg.version === '0.4.1')).toBe(true)
  expect(fixture.github.writeReleaseState).not.toHaveBeenCalled()
  fixture.registry(pkg => Response.json(pkg))
  await expect(fixture.run()).resolves.toMatchObject({ required: false, build: false })
}, 30_000)

it('does not query or require native artifacts for an ordinary-package source recovery', async () => {
  const fixture = await createFixture()
  await fixture.prepare([ordinary])
  fixture.env.REPO_RELEASE_NATIVE_RUN_ID = '456'
  fixture.registry(() => {
    throw new Error('Native versions are outside this recovery')
  })
  await expect(fixture.run()).resolves.toMatchObject({ required: false, build: false })
  expect(fixture.queries).toEqual([])
}, 30_000)

it('honors the legacy full-workspace recovery checkpoint selected by repoctl', async () => {
  const fixture = await createFixture()
  const source = await fixture.prepare([ordinary])
  fixture.github.readReleaseState.mockResolvedValue({ state: { packages: [{ name: ordinary, version: '0.4.1', target: source }] } })
  fixture.registry(() => new Response('', { status: 404 }))
  await expect(fixture.run()).resolves.toMatchObject({ required: true, build: true })
  expect(fixture.queries).toHaveLength(6)
  expect(fixture.queries.every(pkg => pkg.version === '0.4.0')).toBe(true)
}, 30_000)

it('rejects invalid artifact recovery input before any planning or registry request', async () => {
  const fixture = await createFixture()
  fixture.env.REPO_RELEASE_NATIVE_RUN_ID = '456'
  await expect(fixture.run()).rejects.toThrow('Native artifact recovery requires')
  expect(fixture.commands).toEqual([])
  expect(fixture.queries).toEqual([])
})

it.each(['schedule', 'workflow_dispatch'])('preserves all six nightly builds for %s', async (event) => {
  const fixture = await createFixture()
  fixture.env.GITHUB_EVENT_NAME = event
  if (event === 'workflow_dispatch') {
    fixture.env.REPO_RELEASE_MODE = 'nightly'
  }
  await expect(fixture.run()).resolves.toMatchObject({ required: true, build: true })
  expect(fixture.queries).toEqual([])
})
