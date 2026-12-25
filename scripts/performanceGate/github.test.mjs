import { afterEach, expect, it, vi } from 'vitest'
import { pages, request } from './github.mjs'

vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn() }))
afterEach(() => vi.unstubAllGlobals())

it('retries only the interrupted page after a gateway error or truncated response', async () => {
  const jobs = Array.from({ length: 100 }, (_, id) => ({ id }))
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ jobs }))
    .mockResolvedValueOnce(new Response('', { status: 502 }))
    .mockResolvedValueOnce(new Response('{"jobs":'))
    .mockResolvedValueOnce(Response.json({ jobs: [{ id: 100 }] }))
  vi.stubGlobal('fetch', fetch)
  expect(await pages('/actions/runs/123/jobs?filter=latest', request, 'jobs')).toEqual([...jobs, { id: 100 }])
  expect(fetch.mock.calls.map(([url]) => new URL(url).searchParams.get('page'))).toEqual(['1', '2', '2', '2'])
})

it.each([
  ['GET', 403, 1],
  ['GET', 503, 3],
  ['POST', 502, 1],
  ['PATCH', 504, 1],
])('bounds %s responses with HTTP %i to %i attempts', async (method, status, attempts) => {
  const fetch = vi.fn().mockResolvedValue(new Response('', { status }))
  vi.stubGlobal('fetch', fetch)
  await expect(request('/example', undefined, method)).rejects.toThrow(`GitHub API ${status}`)
  expect(fetch).toHaveBeenCalledTimes(attempts)
})
