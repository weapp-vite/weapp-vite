import assert from 'node:assert/strict'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { tsImport } from 'tsx/esm/api'
import { compilerSession, deliveryCoordinator, nativeWatch, transport } from './hmrProbes.mjs'
import { devtoolsProjectOwnership, directoryLease, machineRecovery } from './leaseProbes.mjs'
import { connection, runtimeSessionManager, session } from './sessionProbes.mjs'
import { classicConfigWatcher, devWatcherSession, watcherService, watcherServiceSession } from './watcherProbes.mjs'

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
  const refresh = new StatefulHmrSnapshotScheduler({
    execute: async () => { throw new Error('已交接的刷新不应再次执行') },
  })
  let refreshState = machine.step(machine.initial, 'requestSnapshot', ['refresh'])
  refresh.request('refresh', ['page.tsx'])
  const stale = refresh.captureRefreshHandoff('page.tsx')
  refresh.request('refresh', ['page.tsx'])
  refreshState = machine.step(refreshState, 'requestSnapshot', ['refresh'])
  stale()
  refreshState = machine.step(refreshState, 'handoffRefresh', [false])
  assert.equal(refresh.isPending(), refreshState.timerActive)
  refresh.captureRefreshHandoff('page.tsx')()
  refreshState = machine.step(refreshState, 'handoffRefresh', [true])
  assert.equal(refresh.isPending(), refreshState.timerActive)
  await refresh.close()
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

async function snapshotSidecarHelpers(machine) {
  const { attachSidecarWatcherToWatcherClose } = await tsImport('../../packages/weapp-vite/src/runtime/buildPlugin/snapshotSidecarHelpers.ts', import.meta.url)
  const drain = Promise.withResolvers()
  const sidecarDone = Promise.withResolvers()
  const sidecarError = new Error('sidecar close failed')
  const resourceError = new Error('release resources failed')
  const sidecarWatcher = {
    close: async () => {
      await sidecarDone.promise
      throw sidecarError
    },
  }
  const replacementSidecar = { close: async () => {} }
  let originalCloseCalls = 0
  const watcher = {
    close: async () => {
      originalCloseCalls++
    },
  }
  const watcherService = {
    sidecarWatcherMap: new Map([['sidecar-root', sidecarWatcher]]),
    rollupWatcherMap: new Map([['watcher-root', watcher]]),
  }
  let markClosedCalls = 0
  let releaseCalls = 0

  attachSidecarWatcherToWatcherClose(watcherService, {
    watcher,
    registeredWatcher: watcher,
    watcherRoot: 'watcher-root',
    sidecarRoot: 'sidecar-root',
    ownedSidecarWatcher: sidecarWatcher,
    waitForPendingSnapshotBuilds: () => drain.promise,
    markClosed: () => {
      markClosedCalls++
    },
    releaseResources: async () => {
      releaseCalls++
      throw resourceError
    },
  })

  // 新代接管 sidecarWatcherMap，关闭旧代时绝不能误删
  watcherService.sidecarWatcherMap.set('sidecar-root', replacementSidecar)
  let state = machine.step(machine.initial, 'replaceSidecarMapOwner', [])

  const firstClose = watcher.close()
  state = machine.step(state, 'callClose', [])
  const secondClose = watcher.close()
  state = machine.step(state, 'callClose', [])
  assert.equal(secondClose, firstClose, '并发 close 必须复用同一个 Promise')

  state = machine.step(state, 'finishMarkClosed', [false])
  assert.equal(markClosedCalls, state.markClosedCalls)

  drain.resolve()
  state = machine.step(state, 'finishDrainPending', [false])
  sidecarDone.resolve()
  const [settled] = await Promise.allSettled([firstClose])
  state = machine.step(state, 'finishSidecarClose', [true])
  state = machine.step(state, 'finishOriginalClose', [false])
  state = machine.step(state, 'finishReleaseResources', [true])

  assert.equal(watcherService.sidecarWatcherMap.get('sidecar-root'), replacementSidecar, '不得误删新代 sidecar')
  assert.equal(watcherService.rollupWatcherMap.has('watcher-root'), false, '归属本代的 rollupWatcherMap 必须被清理')
  assert.equal(originalCloseCalls, state.originalCloseCalls)
  assert.equal(releaseCalls, state.releaseResourcesCalls)
  assert.equal(settled.status, 'rejected')
  assert(settled.reason instanceof AggregateError, '多个清理失败必须聚合为 AggregateError')
  assert.deepEqual(settled.reason.errors, [sidecarError, resourceError])
}

export const probes = new Map([
  ['packages/weapp-vite/src/runtime/buildPlugin/snapshotSidecarHelpers.tla.ts', snapshotSidecarHelpers],
  ['packages/agent-core/src/session.tla.ts', session],
  ['packages/devtools-runtime/src/lease/directoryLease.tla.ts', directoryLease],
  ['packages/devtools-runtime/src/lease/machineRecovery.tla.ts', machineRecovery],
  ['packages/hmr/src/deliveryCoordinator.tla.ts', deliveryCoordinator],
  ['packages/mcp/src/server/runtime/runtimeSessionManager.tla.ts', runtimeSessionManager],
  ['packages/miniprogram-automator/src/connection.tla.ts', connection],
  ['packages/weapp-ide-cli/src/devtoolsProjectOwnership/devtoolsProjectOwnership.tla.ts', devtoolsProjectOwnership],
  ['packages/weapp-vite/src/runtime/buildPlugin/classicConfigWatcher.tla.ts', classicConfigWatcher],
  ['packages/weapp-vite/src/runtime/buildPlugin/devWatcherSession.tla.ts', devWatcherSession],
  ['packages/weapp-vite/src/runtime/compilerSession/compilerSession.tla.ts', compilerSession],
  ['packages/weapp-vite/src/runtime/statefulHmr/transport.tla.ts', transport],
  ['packages/weapp-vite/src/runtime/watch/nativeWatch.tla.ts', nativeWatch],
  ['packages/weapp-vite/src/runtime/watcher/watcherService.tla.ts', watcherService],
  ['packages/weapp-vite/src/runtime/watcher/watcherServiceSession.tla.ts', watcherServiceSession],
  ['packages/weapp-vite/src/runtime/watch/assetSession.tla.ts', assetSession],
  ['packages-runtime/wevu/src/scheduler.tla.ts', scheduler],
  ['packages/weapp-vite/src/runtime/statefulHmr/snapshotScheduler.tla.ts', snapshotScheduler],
])

/** 只记录受控的模型动作，不将真实请求、路径或租约凭据写入报告。 */
export async function runProbe(probe, machine) {
  const actions = []
  let advanced = false
  try {
    await probe({
      initial: machine.initial,
      step(before, name, args) {
        const after = machine.step(before, name, args)
        advanced ||= !isDeepStrictEqual(before, after)
        actions.push(name)
        return after
      },
    })
  }
  catch (cause) {
    throw new Error(`${probe.name}: 生产行为对照失败，已执行 ${actions.length} 步：${actions.join(' → ')}`, { cause })
  }
  assert(advanced, `${probe.name}: 生产对照未推进任何模型状态`)
  return actions
}
