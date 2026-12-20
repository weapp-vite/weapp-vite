import assert from 'node:assert/strict'
import path from 'node:path'
import { tsImport } from 'tsx/esm/api'

/** 两条历史反例按真实异步边界推进，不用 sleep，也不把模型私有状态写进生产对象。 */
async function assetSession(machine) {
  const { createAssetSourceSession } = await tsImport('../../packages/weapp-vite/src/runtime/watch/assetSession.ts', import.meta.url)
  const cwd = path.resolve('.tmp/tla')
  for (const late of [true, false]) {
    const forwarded = []
    const session = createAssetSourceSession({ cwd, absoluteSrcRoot: path.join(cwd, 'src'), outDir: path.join(cwd, 'dist'), inlineConfig: {} }, {
      onChange: () => assert.fail('关闭后发布变更'),
      onError: error => forwarded.push(error),
    })
    const failure = new Error('asset failure')
    let state = machine.step(machine.initial, 'callClose', [])
    const closing = session.close()
    if (!late) {
      state = machine.step(state, 'callFail', [])
      session.fail(failure)
    }
    const [result] = await Promise.allSettled([closing])
    state = machine.step(state, 'finishClose', [])
    assert.equal(result.status === 'rejected', state.closeReportedFailure, 'finishClose: 错误归属漂移')
    if (result.status === 'rejected') {
      assert.equal(result.reason, failure)
    }
    if (late) {
      state = machine.step(state, 'callFail', [])
      session.fail(failure)
    }
    assert.equal(await session.ready, state.readyState)
    assert.equal(state.lateErrorForwarded, late)
    assert.equal(forwarded.length, Number(state.lateErrorForwarded), 'callFail: 迟到错误转发漂移')
    if (late) {
      assert.equal(forwarded[0], failure)
    }
  }
}

async function scheduler(machine) {
  const { queueJob, nextTick } = await tsImport('../../packages-runtime/wevu/src/scheduler.ts', import.meta.url)
  for (const reject of [true, false]) {
    let state = machine.step(machine.initial, 'queueJob', ['j1'])
    let runs = 0
    const pending = Promise.withResolvers()
    const failure = new Error('async job failure')
    function job() {
      runs++
      if (runs === 1) {
        state = machine.step(state, 'startFlush', [])
        state = machine.step(state, 'runAsyncJob', ['j1'])
        state = machine.step(state, 'queueJob', ['j1'])
        queueJob(job)
        return pending.promise
      }
    }
    queueJob(job)
    const tick = nextTick()
    await Promise.resolve()
    state = machine.step(state, 'finishSyncSweep', [])
    assert.equal(runs, 1, 'finishSyncSweep: 重入任务提前执行')
    assert.equal(state.flushPhase, 'awaitPending')
    state = machine.step(state, reject ? 'rejectPendingJobs' : 'resolvePendingJobs', [])
    if (reject) {
      pending.reject(failure)
      await assert.rejects(tick, error => error === failure)
    }
    else {
      pending.resolve()
      await tick
    }
    assert.equal(state.flushPhase, 'sync')
    assert.equal(runs, 1 + Number(state.j1InQueue), '延迟任务排空行为漂移')
    state = machine.step(state, 'runSyncJob', ['j1', false])
    state = machine.step(state, 'finishSyncSweep', [])
    assert.equal(state.currentFlushOwner, 'none')
    queueJob(job)
    await nextTick()
    assert.equal(runs, 3, '后续刷新被阻塞')
  }
}

/** 由 execute 本身发出开始信号，关闭前不放行，避免依靠固定延时猜测去抖窗口。 */
async function snapshotScheduler(machine) {
  const { StatefulHmrSnapshotScheduler } = await tsImport('../../packages/weapp-vite/src/runtime/statefulHmr/snapshotScheduler.ts', import.meta.url)
  for (const sameCause of [true, false]) {
    const started = Promise.withResolvers()
    const pending = Promise.withResolvers()
    const cause = new Error('close cause')
    const failure = sameCause ? cause : new Error('write failed')
    const scheduler = new StatefulHmrSnapshotScheduler({
      debounceMs: 0,
      execute(batch) {
        started.resolve(batch)
        return pending.promise
      },
    })
    let state = machine.initial
    for (const mode of ['full', 'refresh']) {
      scheduler.request(mode)
      state = machine.step(state, 'requestSnapshot', [mode])
    }
    const batch = await started.promise
    state = machine.step(state, 'fireDebounceTimer', [])
    assert.equal(batch.mode, state.runningMode, 'full 批次被降级')
    const closing = scheduler.close({ cause })
    state = machine.step(state, 'callClose', [true])
    assert.equal(batch.isSuperseded(), state.closed)
    pending.reject(failure)
    state = machine.step(state, 'finishRunningBatch', [sameCause ? 'sameCauseError' : 'otherError'])
    const [result] = await Promise.allSettled([closing])
    state = machine.step(state, 'finishClose', [])
    assert.equal(result.status === 'rejected', state.closeReportedFailure, '快照关闭错误归属漂移')
    if (result.status === 'rejected') {
      assert.equal(result.reason, failure)
    }
    assert.equal(scheduler.isPending(), state.timerActive || state.runningMode !== 'none')
  }
}

export const probes = new Map([
  ['packages/weapp-vite/src/runtime/watch/assetSession.tla.ts', assetSession],
  ['packages-runtime/wevu/src/scheduler.tla.ts', scheduler],
  ['packages/weapp-vite/src/runtime/statefulHmr/snapshotScheduler.tla.ts', snapshotScheduler],
])
