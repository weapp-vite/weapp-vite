import type { BindingPatchResponse, DevEngine } from 'rolldown/experimental'
import path from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { expect, it, onTestFinished, vi } from 'vitest'
import * as viteDevEngine from '../../packages/weapp-vite/src/runtime/statefulHmr/viteDevEngine'
import { BuildSequenceSession } from './build'
import { createSequenceProject } from './project'

async function setup() {
  const project = await createSequenceProject()
  const session = new BuildSequenceSession('stateful-experimental', project.root, path.join(project.root, 'dist'))
  const create = vi.spyOn(viteDevEngine, 'createViteDevEngine')
  onTestFinished(async () => {
    try {
      if (session.observeSession().engines) {
        await session.close()
      }
    }
    finally {
      vi.restoreAllMocks()
      await project.close()
    }
  })
  const signal = AbortSignal.timeout(3000)
  const files = { 'main.js': 'export function snapshot() { return globalThis.edits ?? "" }\nif (import.meta.hot) import.meta.hot.accept();' }
  const initial = await session.observe({ files, step: 0, signal })
  expect(initial.published?.semantics).toBe('')
  const engine = await create.mock.results[0]!.value as DevEngine
  const { onOutput, onHmrUpdates: notify } = create.mock.calls[0]![2]!
  if (!notify || !onOutput) {
    throw new Error('Expected native edit-sequence callbacks')
  }
  const changed = (gen: number) => notify({ changedFiles: ['main.js'], update: { type: 'Changed', changedIds: ['main.js'], staleIds: ['main.js'], gen } })
  const render = vi.spyOn(engine, 'renderPatch')
  return { session, signal, engine, render, notify, onOutput, changed, observe: () => session.observe({ files, step: 1, signal }) }
}

function patch(query: string): BindingPatchResponse {
  const params = new URLSearchParams(query)
  const gen = Number(params.get('g'))
  return {
    type: 'Patch',
    code: `__rolldown_runtime__.beginPayload(${gen}, ${Number(params.get('n'))}).registerFactory('main.js', id => {
      globalThis.edits = (globalThis.edits ?? '') + '${gen}';
      __rolldown_runtime__.registerModule(id, { exports: { snapshot: () => globalThis.edits } });
      __rolldown_runtime__.createModuleHotContext(id).accept();
    });`,
  }
}

it('pulls and applies overlapping updates in native notification order', async () => {
  const { changed, render, observe } = await setup()
  const first = Promise.withResolvers<void>()
  const started = Promise.withResolvers<void>()
  render.mockImplementationOnce(async (query) => {
    started.resolve()
    await first.promise
    return patch(query)
  }).mockImplementationOnce(async query => patch(query))
  changed(1)
  await started.promise
  changed(2)
  try {
    await setImmediate()
    expect(render).toHaveBeenCalledOnce()
  }
  finally {
    first.resolve()
  }
  expect((await observe()).published?.semantics).toBe('12')
})

it('rejects both settlement boundaries on a failed pull even after an earlier publication', async () => {
  const { session, signal, changed, render, observe } = await setup()
  const failure = new Error('failed to pull second patch')
  render.mockImplementationOnce(async query => patch(query)).mockRejectedValueOnce(failure)
  const intermediate = session.waitForPublication(value => value.semantics === '1', signal)
  const rejected = expect(intermediate).rejects.toBe(failure)
  changed(1)
  changed(2)
  await rejected
  await expect(observe()).rejects.toBe(failure)
  await expect(session.close()).rejects.toBe(failure)
  expect(session.observeSession().engines).toBe(0)
})

it('interrupts a pending intermediate save when applying the patch fails before consumption', async () => {
  const { session, signal, changed, render } = await setup()
  const publication = session.waitForPublication(value => value.semantics === '1', signal)
  render.mockResolvedValueOnce({ type: 'Patch', code: 'throw new Error("patch execution failed")' })
  changed(1)
  await expect(publication).rejects.toThrow('patch execution failed')
  await expect(session.close()).rejects.toThrow('patch execution failed')
  expect(session.observeSession().engines).toBe(0)
})

it('preserves native diagnostics delivered behind a pending patch and recovers on the next update', async () => {
  const { session, signal, changed, render, notify, observe } = await setup()
  render.mockImplementation(async query => patch(query))
  changed(1)
  notify(new Error('invalid source'))
  await session.waitForPublication(value => value.semantics === '1', signal)
  expect((await observe()).diagnostics).toMatchObject([{ message: 'invalid source' }])
  changed(2)
  expect((await observe()).published?.semantics).toBe('12')
})

it('treats a native full reload diagnostic as recoverable rather than a failed client pull', async () => {
  const { engine, changed, render, notify, onOutput, observe } = await setup()
  const failure = new Error('invalid full build')
  vi.spyOn(engine, 'triggerFullBuild').mockImplementationOnce(() => {
    void onOutput(failure)
  })
  vi.spyOn(engine, 'ensureLatestBuildOutput').mockRejectedValueOnce(failure)
  notify({ changedFiles: ['main.js'], update: { type: 'FullReload' } })
  expect((await observe()).diagnostics).toMatchObject([{ message: 'invalid full build' }])
  render.mockImplementationOnce(async query => patch(query))
  changed(1)
  expect((await observe()).published?.semantics).toBe('1')
})

it('returns from a reload notification before the native transaction finishes and drains it before closing', async () => {
  const { session, engine, notify, changed, render } = await setup()
  const transaction = Promise.withResolvers<void>()
  const entered = Promise.withResolvers<void>()
  vi.spyOn(engine, 'ensureCurrentBuildFinish').mockImplementationOnce(() => {
    entered.resolve()
    return transaction.promise
  })
  const close = vi.spyOn(engine, 'close')
  const callback = notify({ changedFiles: ['main.js'], update: { type: 'FullReload' } })
  try {
    await callback
    await entered.promise
    const closing = session.close()
    changed(1)
    await setImmediate()
    expect(close).not.toHaveBeenCalled()
    transaction.resolve()
    await closing
    expect(close).toHaveBeenCalledOnce()
    expect(render).not.toHaveBeenCalled()
  }
  finally {
    transaction.resolve()
  }
})
