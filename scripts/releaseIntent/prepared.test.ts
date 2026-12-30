import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Worker } from 'node:worker_threads'
// eslint-disable-next-line e18e/ban-dependencies -- 测试使用跨平台 pnpm.cmd 解析。
import { execa } from 'execa'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { collectPreparedReleasePackages } from '../check-publishable-workspace-changeset'
import { assertStableReleaseInputs } from '../release/stableInputs'
import { FixtureLifecycle } from '../verification/fixtureLifecycle'
import { readWorkflowFixture } from '../workflowFixture.mjs'

const fixtureTasks = new Set<FixtureLifecycle>()

afterEach(async () => {
  try {
    await Promise.all([...fixtureTasks].map(fixture => fixture.close()))
  }
  finally {
    fixtureTasks.clear()
    vi.unstubAllEnvs()
  }
})

describe('repoctl release preparation integration', () => {
  it.for([false, true])('checks native fixed/dependent preparation against earlier main edits (omitted source: %s)', { timeout: 60_000 }, (omitted, { signal }) => {
    const lifecycle = new FixtureLifecycle(signal)
    fixtureTasks.add(lifecycle)
    return lifecycle.run(async () => {
      const cwd = await mkdtemp(path.join(tmpdir(), 'weapp-release-validation-'))
      const names = ['core', 'fixed', 'consumer']
      const requests: { method: string | undefined, path: string | undefined, host: string | undefined }[] = []
      const expectFixtureRequests = async (start: number, registryUrl: URL) => {
        await expect.poll(() => new Set(requests.slice(start).map(request => request.path))).toEqual(new Set(names.map(name => `/${name}`)))
        expect(requests.slice(start).every(request => request.method === 'GET' && request.host === registryUrl.host)).toBe(true)
      }
      const registry = new Worker(new URL('../release/versionRegistryWorker.mjs', import.meta.url), {
        workerData: { names, version: '1.0.0', distTag: 'latest', reportRequestMetadata: true },
      })
      const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
      const write = async (file: string, text: string) => {
        await mkdir(path.dirname(path.join(cwd, file)), { recursive: true })
        await writeFile(path.join(cwd, file), text)
      }
      const errors: unknown[] = []
      try {
        const [address] = await once(registry, 'message')
        if (typeof address !== 'string') {
          throw new TypeError('Missing fixture registry address')
        }
        const registryUrl = new URL(address)
        registry.on('message', request => requests.push(request))
        // 原生校验会同步重放 pnpm，并有意剔除候选配置；独立线程和局部环境保证两阶段都只访问 fixture。
        vi.stubEnv('npm_config_registry', registryUrl.href)
        vi.stubEnv('NPM_CONFIG_REGISTRY', registryUrl.href)
        vi.stubEnv('pnpm_config_registry', registryUrl.href)
        vi.stubEnv('PNPM_CONFIG_REGISTRY', registryUrl.href)
        const root = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')) as { packageManager: string }
        await write('package.json', JSON.stringify({ name: 'fixture', private: true, packageManager: root.packageManager }))
        await write('pnpm-workspace.yaml', 'packages: [packages/*]\nverifyDepsBeforeRun: false\nversioning:\n  fixed: [[core, fixed]]\n  changelog: {storage: repository}\n')
        await write('.changeset/change.md', '---\ncore: major\n---\n\nfeat!: 调整接口\n')
        for (const name of names) {
          await write(`packages/${name}/package.json`, JSON.stringify({
            name,
            version: '1.0.0',
            scripts: { preversion: 'node -e "throw new Error(\'must not execute candidate hooks\')"' },
            ...(name === 'consumer' ? { dependencies: { core: 'workspace:*' } } : {}),
          }))
        }
        await write('packages/automator/package.json', JSON.stringify({ name: 'automator', version: '1.0.0' }))
        git('init', '--quiet')
        git('config', 'user.name', 'Fixture')
        git('config', 'user.email', 'fixture@example.invalid')
        git('config', 'core.hooksPath', '.git/disabled-hooks')
        git('add', '.')
        git('commit', '--quiet', '-m', 'fixture')
        git('tag', 'automator@1.0.0')
        await write('packages/automator/src/connection.test.ts', 'export {}\n')
        if (omitted) {
          await write('packages/automator/src/Connection.ts', 'export const compatibility = true\n')
        }
        git('add', '.')
        git('commit', '--quiet', '-m', 'prior main change without a changeset')
        const base = git('rev-parse', 'HEAD')
        const planned = assertStableReleaseInputs(cwd, { mode: 'plan' })
        if (omitted) {
          await expect(planned).rejects.toThrow('packages/automator/src/Connection.ts')
        }
        else {
          await expect(planned).resolves.toBeUndefined()
        }
        await execa('pnpm', [
          '--config.verify-deps-before-run=false',
          '--config.manage-package-manager-versions=false',
          '--config.pm-on-fail=ignore',
          '--config.runtime-on-fail=ignore',
          `--config.registry=${registryUrl.href}`,
          '--ignore-scripts',
          'version',
          '-r',
          '--json',
          '--no-git-checks',
        ], { cwd, timeout: 60_000, cancelSignal: lifecycle.signal })
        await expectFixtureRequests(0, registryUrl)
        git('add', '.')
        git('commit', '--quiet', '-m', 'prepare')
        const options = { cwd, base, head: git('rev-parse', 'HEAD'), headRef: 'release/pnpm-version' }
        const replayStart = requests.length
        if (omitted) {
          await expect(collectPreparedReleasePackages(options)).rejects.toThrow('packages/automator/src/Connection.ts')
        }
        else {
          expect(await collectPreparedReleasePackages(options)).toEqual(new Set(['consumer', 'core', 'fixed']))
        }
        await expectFixtureRequests(replayStart, registryUrl)
        const publish = assertStableReleaseInputs(cwd, { mode: 'publish' })
        if (omitted) {
          await expect(publish).rejects.toThrow('packages/automator/src/Connection.ts')
        }
        else {
          await expect(publish).resolves.toBeUndefined()
        }
        await write('packages/core/src/index.ts', 'export const feature = true\n')
        git('add', '.')
        git('commit', '--quiet', '-m', 'unexpected source')
        const rejectionStart = requests.length
        await expect(collectPreparedReleasePackages({ ...options, head: git('rev-parse', 'HEAD') })).rejects.toThrow('packages/core/src/index.ts')
        await expectFixtureRequests(rejectionStart, registryUrl)
        expect(await collectPreparedReleasePackages({ ...options, headRef: 'feature' })).toEqual(new Set())
      }
      catch (error) {
        errors.push(error)
      }
      finally {
        const cleanup = await Promise.allSettled([registry.terminate(), rm(cwd, { recursive: true, force: true })])
        errors.push(...cleanup.filter(result => result.status === 'rejected').map(result => result.reason))
      }
      if (errors.length === 1) {
        throw errors[0]
      }
      if (errors.length > 1) {
        throw new AggregateError(errors, 'Release preparation fixture failed')
      }
    })
  })

  it('keeps the package completeness check inside the existing gated policy jobs', () => {
    const workflow = readWorkflowFixture('validate-ci-policy.yml') as { jobs: Record<string, { with?: { main_command?: string } }> }
    for (const job of ['policy']) {
      expect(workflow.jobs[job]!.with?.main_command).toContain('pnpm check:publishable-workspace-changeset')
    }
  })
})
