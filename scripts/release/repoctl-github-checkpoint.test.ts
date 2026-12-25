import type { ReleaseLifecycleState } from 'repoctl'
import { Buffer } from 'node:buffer'
import { GitHubClient } from 'repoctl'
import { expect, it, vi } from 'vitest'

const key = 'a'.repeat(64)
const pkg = { name: 'fixture', version: '1.0.0' }
const current: ReleaseLifecycleState = {
  schemaVersion: 1,
  repository: 'release-fixture/repository',
  writer: 'release-run',
  candidates: [pkg],
  packages: [{ ...pkg, target: 'b'.repeat(40) }],
  accepted: [pkg],
  npm: 'complete',
  metadata: [],
  hooks: { marketplace: 'pending' },
  complete: false,
}
const next = { ...current, metadata: ['fixture@1.0.0'] }

function createConflictClient(revision: string, stored: ReleaseLifecycleState) {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ message: 'is at new-head but expected old-head' }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({
      sha: revision,
      content: Buffer.from(JSON.stringify(stored)).toString('base64'),
    }))
    .mockResolvedValueOnce(Response.json({ content: { sha: 'next-blob' } }))
  const client = new GitHubClient({
    repository: current.repository,
    token: 'fixture-token',
    apiUrl: 'https://api.example.test',
    fetch: request,
    retryAttempts: 2,
    sleep: async () => {},
  })
  return { client, request }
}

it('retries finalize after a branch conflict only when the original checkpoint blob is unchanged', async () => {
  const { client, request } = createConflictClient('old-blob', current)
  await expect(client.writeReleaseState(key, next, 'old-blob')).resolves.toBe('next-blob')

  const url = `https://api.example.test/repos/${current.repository}/contents/.repoctl-release/${key}.json`
  expect(request.mock.calls.map(([input, init]) => [init?.method, input])).toEqual([
    ['PUT', url],
    ['GET', `${url}?ref=repoctl-release-state`],
    ['PUT', url],
  ])
  const body = request.mock.calls[2]![1]!.body
  expect(body).toBe(request.mock.calls[0]![1]!.body)
  expect(JSON.parse(String(body))).toMatchObject({
    branch: 'repoctl-release-state',
    sha: 'old-blob',
    content: Buffer.from(JSON.stringify(next)).toString('base64'),
  })
})

it('stops after a 409 when another writer advanced the release checkpoint', async () => {
  const { client, request } = createConflictClient('other-blob', { ...current, writer: 'other-run' })
  await expect(client.writeReleaseState(key, next, 'old-blob')).rejects.toThrow('another publisher advanced')
  expect(request.mock.calls.map(([, init]) => init?.method)).toEqual(['PUT', 'GET'])
})
