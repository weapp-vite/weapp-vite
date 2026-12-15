import { performance } from 'node:perf_hooks'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanupReleaseFixtures, packages, withReleaseFixture } from '../repoctl-release/fixtures'

afterEach(cleanupReleaseFixtures)

it('does not republish acknowledged uploads while npm metadata is delayed after an OIDC failure', ({ signal }) => withReleaseFixture(signal, async (fixture) => {
  fixture.setPublish((args, attempt) => {
    if (attempt === 1) {
      // pnpm 12.5.1 在递归发布失败时没有写入部分成功的 summary。
      return { status: 1, stdout: `\u001B[32m✅ Published package ${packages[0].name}@1.0.0\u001B[0m\r\n`, stderr: 'ERR_PNPM_ID_TOKEN_GITHUB_INVALID_RESPONSE: HTTP 503\nFailed to publish package: 404 Not Found' }
    }
    expect(args.filter((_, index) => args[index - 1] === '--filter')).toEqual([packages[1].name])
    fixture.summary([packages[1]])
    packages.forEach(pkg => fixture.visible.add(pkg.name))
    return { status: 0, stdout: '', stderr: '' }
  })

  expect(await fixture.run()).toEqual(expect.arrayContaining(packages))
  expect(fixture.publishes).toHaveLength(2)
}))

it('uses partial summaries and keeps them when a later retry fails permanently', ({ signal }) => withReleaseFixture(signal, async (fixture) => {
  fixture.setPublish((args, attempt) => {
    if (attempt === 1) {
      fixture.summary([packages[0]])
      return { status: 1, stdout: '', stderr: 'HTTP 503 Service Unavailable' }
    }
    expect(args.filter((_, index) => args[index - 1] === '--filter')).toEqual([packages[1].name])
    fixture.summary([])
    return { status: 1, stdout: '', stderr: 'E403 Forbidden' }
  })

  await expect(fixture.run()).rejects.toThrow('command failed:')
  expect(await fixture.readSummary()).toEqual({ publishedPackages: [packages[0]] })
  expect(fixture.publishes).toHaveLength(2)
  expect(await fixture.progress()).toMatchObject({
    status: 'failed',
    acceptedPackages: [packages[0]],
    confirmedPackages: [],
  })
}))

it('fails immediately on a staged conflict and preserves earlier accepted uploads', ({ signal }) => withReleaseFixture(signal, async (fixture) => {
  fixture.setPublish(() => {
    fixture.summary([packages[0]])
    return {
      status: 1,
      stdout: '',
      stderr: `Failed to publish package ${packages[1].name}@${packages[1].version} (status 409 Conflict): Cannot publish over previously staged version "${packages[1].version}".`,
    }
  })

  const publishing = fixture.run()
  await expect(publishing).rejects.toThrow(/staged version conflict.*npm stage reject <stage-id>/)
  await expect(publishing).rejects.toThrow(`${packages[1].name}@${packages[1].version}`)
  expect(fixture.publishes).toHaveLength(1)
  expect(fixture.sleep).not.toHaveBeenCalled()
  expect(fixture.registryQueries).toHaveLength(0)
  expect(await fixture.readSummary()).toEqual({ publishedPackages: [packages[0]] })
  expect(await fixture.progress()).toMatchObject({
    status: 'failed',
    acceptedPackages: [packages[0]],
    confirmedPackages: [],
  })
}))

it('waits for acknowledged uploads to become visible without uploading them again', ({ signal }) => withReleaseFixture(signal, async (fixture) => {
  fixture.setPublish(() => ({ status: 1, stdout: packages.map(pkg => `✅ Published package ${pkg.name}@${pkg.version}`).join('\n'), stderr: 'HTTP 503' }))
  fixture.sleep.mockImplementation(async () => {
    packages.forEach(pkg => fixture.visible.add(pkg.name))
  })

  expect(await fixture.run()).toEqual(expect.arrayContaining(packages))
  expect(fixture.publishes).toHaveLength(1)
  expect(fixture.sleep).toHaveBeenCalledTimes(1)
}))

it('fails explicitly if acknowledged uploads never become visible', ({ signal }) => withReleaseFixture(signal, async (fixture) => {
  vi.spyOn(performance, 'now').mockReturnValue(0)
  fixture.setPublish(() => ({ status: 1, stdout: packages.map(pkg => `✅ Published package ${pkg.name}@${pkg.version}`).join('\n'), stderr: 'HTTP 503' }))

  await expect(fixture.run()).rejects.toThrow(/visibility confirmation timed out.*pending versions:/)
  expect(fixture.publishes).toHaveLength(1)
  expect(fixture.sleep.mock.calls.reduce((total, [milliseconds]) => total + milliseconds, 0)).toBe(900_000)
  expect(await fixture.readSummary()).toEqual({ publishedPackages: packages })
  expect(await fixture.progress()).toMatchObject({
    status: 'failed',
    acceptedPackages: packages,
    confirmedPackages: [],
  })
}))

for (const stderr of ['E403 Forbidden', '404 Not Found']) {
  it(`does not retry permanent failures: ${stderr}`, ({ signal }) => withReleaseFixture(signal, async (fixture) => {
    fixture.setPublish(() => ({ status: 1, stdout: '', stderr }))

    await expect(fixture.run()).rejects.toThrow('command failed:')
    expect(fixture.publishes).toHaveLength(1)
    expect(fixture.sleep).not.toHaveBeenCalled()
  }))
}

for (const stderr of ['npm error code E503\nnpm error 503 Service Unavailable', '']) {
  it(`does not retry uploads when registry state is unknown: ${JSON.stringify(stderr)}`, ({ signal }) => withReleaseFixture(signal, async (fixture) => {
    fixture.setRegistry(() => ({ status: 1, stdout: '', stderr }))
    fixture.setPublish(() => {
      fixture.summary([packages[0]])
      return { status: 1, stdout: '', stderr: 'HTTP 503 Service Unavailable' }
    })

    await expect(fixture.run()).rejects.toThrow(`npm registry state is unknown; refusing to retry uploads for: ${packages[1].name}@${packages[1].version}`)
    expect(fixture.publishes).toHaveLength(1)
    // 新版 registry 会有界重试查询；状态未知始终不能重传已接受的版本。
    for (const pkg of packages) {
      const queries = fixture.registryQueries.filter(query => query.name === pkg.name)
      expect(queries.length).toBeGreaterThanOrEqual(3)
      expect(queries.length).toBeLessThanOrEqual(6)
    }
    const wait = fixture.sleep.mock.calls.reduce((total, [milliseconds]) => total + milliseconds, 0)
    expect(wait).toBeGreaterThan(0)
    expect(wait).toBeLessThan(900_000)
    expect(await fixture.readSummary()).toEqual({ publishedPackages: [packages[0]] })
    expect(await fixture.progress()).toMatchObject({
      status: 'failed',
      acceptedPackages: [packages[0]],
      confirmedPackages: [],
    })
  }))
}

it('does not accept another version or an attempted upload as an acknowledgement', ({ signal }) => withReleaseFixture(signal, async (fixture) => {
  fixture.setPublish(() => ({
    status: 1,
    stdout: `✅ Published package ${packages[0].name}@0.9.0\n📦 ${packages[1].name}@2.0.0 → registry\n`,
    stderr: 'HTTP 503 Service Unavailable',
  }))

  await expect(fixture.run()).rejects.toThrow('command failed after 5 publish attempts')
  expect(fixture.publishes).toHaveLength(5)
  const expectedPackages = packages.map(pkg => pkg.name)
  for (const args of fixture.publishes.slice(1)) {
    expect(args.filter((_, index) => args[index - 1] === '--filter')).toEqual(expectedPackages)
  }
  expect(await fixture.progress()).toMatchObject({
    status: 'failed',
    acceptedPackages: [],
    confirmedPackages: [],
  })
}))

it('preserves ordinary successful publishing and its summary', ({ signal }) => withReleaseFixture(signal, async (fixture) => {
  fixture.setPublish(() => {
    fixture.summary()
    packages.forEach(pkg => fixture.visible.add(pkg.name))
    return { status: 0, stdout: '', stderr: '' }
  })

  expect(await fixture.run()).toEqual(packages)
  expect(fixture.publishes).toHaveLength(1)
  expect(fixture.sleep).not.toHaveBeenCalled()
}))

it('confirms delayed metadata after an otherwise successful upload', ({ signal }) => withReleaseFixture(signal, async (fixture) => {
  fixture.setPublish(() => {
    fixture.summary()
    return { status: 0, stdout: '', stderr: '' }
  })
  fixture.sleep.mockImplementation(async () => {
    expect(await fixture.progress()).toMatchObject({
      status: 'confirming',
      acceptedPackages: packages,
      confirmedPackages: [],
    })
    packages.forEach(pkg => fixture.visible.add(pkg.name))
  })

  expect(await fixture.run()).toEqual(packages)
  expect(fixture.publishes).toHaveLength(1)
  expect(fixture.sleep).toHaveBeenCalled()
  expect(await fixture.progress()).toEqual({
    schemaVersion: 1,
    status: 'complete',
    candidates: packages,
    acceptedPackages: packages,
    confirmedPackages: packages,
  })
}))
