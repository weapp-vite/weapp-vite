import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { StatefulHmrAuditClient } from './statefulAuditClient'

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function fixture(options: { legacy?: boolean, stale?: boolean, cancelled?: AbortController, graph?: string } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'audit-pull-'))
  roots.push(root)
  const control = { buildId: 'build', token: 'token', url: 'http://localhost/control' }
  const update = path.join(root, '__weapp_vite_hmr/update.js')
  await mkdir(path.dirname(update), { recursive: true })
  let epoch = 17
  const writeGraph = async (nextEpoch: number) => {
    epoch = nextEpoch
    await writeFile(path.join(root, 'app.js'), `
    __rolldown_runtime__.registerGraph({ids: ['page.js'], nums: [1], localCount: 1, edges: [[]], epoch: ${epoch}});
    throw new Error('Application code must never execute during artifact collection');
    `)
  }
  await writeGraph(epoch)
  const requests: Array<{ action: string, version: number, query?: string }> = []
  const client = new StatefulHmrAuditClient(async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as typeof requests[number]
    requests.push(body)
    let result: Record<string, unknown> = { type: 'acknowledged', version: body.version }
    if (body.action === 'register') {
      result = { type: 'registered', acknowledgement: 'explicit-v1' }
    }
    else if (body.action === 'poll') {
      await writeFile(update, `globalThis.__WEAPP_VITE_STATEFUL_HMR_CLIENT__.receiveBatch(${JSON.stringify({ buildId: control.buildId, targetVersion: 1, changedIds: ['page.js'] })}, () => { ${options.legacy ? 'updated();' : '__rolldown_runtime__.markStale(["page.js"], 1);'} });`)
      result = { type: 'batch-published', targetVersion: 1 }
    }
    else if (body.action === 'pull') {
      const query = new URLSearchParams(body.query)
      expect(query.get('s')).toBe(String(epoch))
      expect(query.get('u')).toBeTruthy()
      expect(query.has('e')).toBe(false)
      expect(query.has('f')).toBe(false)
      await writeFile(update, `globalThis.__WEAPP_VITE_STATEFUL_HMR_CLIENT__.receivePayload(${JSON.stringify({ buildId: options.stale ? 'retired' : control.buildId, sessionId: 'audit-session', query: body.query })}, () => { ${options.graph ?? ''} throw new Error('Do not execute patch factories'); });`)
      options.cancelled?.abort(new Error('collection cancelled'))
      result = { type: 'payload-published' }
    }
    return new Response(JSON.stringify(result))
  }, () => 'audit-session', root)
  await client.ensureRegistered(control, 1_000)
  return { client, control, requests, writeGraph }
}

describe('stateful artifact pull consumption', () => {
  it('pulls the emitted graph without executing app factories and confirms consumption before advancing', async () => {
    const { client, requests } = await fixture()
    await client.poll(1_000)
    expect(client.acknowledgedVersion).toBe(1)
    expect(requests.map(body => [body.action, body.version])).toEqual([
      ['register', 0],
      ['poll', 0],
      ['pull', 0],
      ['payload-executed', 0],
      ['release', 0],
    ])
    await client.acknowledgePublished(1_000)
    expect(requests.at(-1)).toMatchObject({ action: 'ack', version: 1 })
  })

  it('keeps legacy directly published batches on their original protocol', async () => {
    const { client, requests } = await fixture({ legacy: true })
    await client.poll(1_000)
    expect(requests.map(body => body.action)).toEqual(['register', 'poll'])
    expect(client.acknowledgedVersion).toBe(1)
  })

  it('rebuilds the graph codec when the server control changes', async () => {
    const { client, control, requests, writeGraph } = await fixture()
    await client.poll(1_000)
    await client.acknowledgePublished(1_000)
    await writeGraph(29)
    await client.ensureRegistered({ ...control, token: 'new-token' }, 1_000)
    expect(client.acknowledgedVersion).toBe(0)
    await client.poll(1_000)
    expect(requests.filter(body => body.action === 'pull').map(body => new URLSearchParams(body.query).get('s'))).toEqual(['17', '29'])
  })

  it('rejects a payload from a retired build without acknowledging or advancing', async () => {
    const { client, requests } = await fixture({ stale: true })
    await expect(client.poll(1_000)).rejects.toThrow('another request')
    expect(client.acknowledgedVersion).toBe(0)
    expect(requests.map(body => body.action)).toEqual(['register', 'poll', 'pull'])
  })

  it('rejects non-static graph arguments inside the payload before reporting execution', async () => {
    const { client, requests } = await fixture({ graph: '__rolldown_payload__.registerGraph({ ids: getIds() });' })
    await expect(client.poll(1_000)).rejects.toThrow('Cannot inspect emitted HMR registerGraph metadata')
    expect(requests.map(body => body.action)).toEqual(['register', 'poll', 'pull'])
    expect(client.acknowledgedVersion).toBe(0)
  })

  it('ignores graph text in strings and accepts static graphs inside the same payload', async () => {
    const { client, requests } = await fixture({
      graph: `const text = "a.registerGraph({ ids: getIds() })"; __rolldown_payload__.registerGraph({ ids: ['page.js'], nums: [1], localCount: 1, edges: [[]], epoch: 17 });`,
    })
    await client.poll(1_000)
    expect(requests.map(body => body.action)).toEqual(['register', 'poll', 'pull', 'payload-executed', 'release'])
  })

  it('preserves cancellation without advancing or confirming late publication', async () => {
    const cancelled = new AbortController()
    const { client, requests } = await fixture({ cancelled })
    await expect(client.poll(1_000, cancelled.signal)).rejects.toThrow('collection cancelled')
    expect(client.acknowledgedVersion).toBe(0)
    expect(requests.map(body => body.action)).toEqual(['register', 'poll', 'pull'])
  })
})
