import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { ServerResponse } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { tsImport } from 'tsx/esm/api'

/** 发布失败后重试同一任务，再让 reset 抢在下一次 prepare 的续体之前。 */
export async function deliveryCoordinator(machine) {
  const { HmrDeliveryCoordinator } = await tsImport('../../packages/hmr/src/deliveryCoordinator.ts', import.meta.url)
  const publication = new Error('publish failed')
  const cleanup = new Error('stale disposal failed')
  const errors = []
  const queue = new HmrDeliveryCoordinator(error => errors.push(error), undefined, 2)
  let prepared = 0
  let commits = 0
  let attempts = 0
  let published = 0
  let disposed = 0
  const task = {
    async prepare() {
      prepared++
      return {
        async commit() { commits++ },
        async publish() {
          if (++attempts === 1) {
            throw publication
          }
          published++
        },
        dispose() {
          if (++disposed === 2) {
            throw cleanup
          }
        },
      }
    },
  }
  let state = machine.step(machine.initial, 'enqueueTask', [])
  function checkCounts(phase) {
    assert.equal(prepared, state.totalEnqueued, `${phase}: 准备次数漂移`)
    assert.equal(commits, state.totalCommits, `${phase}: 提交次数漂移`)
    assert.equal(published, state.totalPublishes, `${phase}: 发布次数漂移`)
    assert.equal(disposed, state.totalEnqueued - state.pendingCount - state.disposalsPending, `${phase}: 释放次数漂移`)
  }
  let closing
  try {
    queue.enqueue(task)
    await assert.rejects(queue.whenSettled(), error => error === publication)
    state = machine.step(state, 'finishPrepare', [true])
    state = machine.step(state, 'finishCommit', [true])
    state = machine.step(state, 'finishPublish', [false])
    assert.equal(errors.length, Number(state.failed))
    checkCounts('finishPublish(false)')

    queue.retry()
    await queue.whenSettled()
    state = machine.step(state, 'callRetry', [])
    state = machine.step(state, 'finishPrepare', [true])
    state = machine.step(state, 'finishPublish', [true])
    state = machine.step(state, 'finishOneDisposal', [true])
    checkCounts('retry')

    queue.enqueue(task)
    queue.reset()
    state = machine.step(state, 'enqueueTask', [])
    state = machine.step(state, 'callReset', [])
    state = machine.step(state, 'finishPrepare', [true])
    await assert.rejects(queue.whenSettled(), error => error === cleanup)
    state = machine.step(state, 'finishOneDisposal', [false])
    queue.enqueue(task)
    state = machine.step(state, 'enqueueTask', [])
    checkCounts('reset')
    assert.deepEqual(errors, [publication, cleanup])
  }
  finally {
    closing = await Promise.allSettled([queue.close()])
  }
  state = machine.step(state, 'callClose', [])
  state = machine.step(state, 'finishClose', [])
  assert.equal(closing[0].status === 'rejected', state.closeReportedDisposalFailure)
  assert.equal(closing[0].reason, cleanup)
}

/** 只替代 Vite 的中间件挂载与写盘边界，客户端报告走完整 POST 处理。 */
export async function transport(machine) {
  const { StatefulHmrTransport } = await tsImport('../../packages/weapp-vite/src/runtime/statefulHmr/transport.ts', import.meta.url)
  let handle
  const server = {
    middlewares: { use(_route, handler) { handle = handler } },
    config: { server: { port: 0 }, logger: {} },
  }
  const started = Promise.withResolvers()
  const release = Promise.withResolvers()
  let writes = 0
  const channel = new StatefulHmrTransport(server, async (buildId) => {
    if (++writes === 1) {
      started.resolve(buildId)
      await release.promise
      throw new Error('publication failed')
    }
  }, () => assert.fail('不应请求全量构建'))
  channel.install()
  const control = channel.createControl()
  async function post(action, sessionId, version = 0, extra = {}) {
    const body = JSON.stringify({ ...control, action, sessionId, version, ...extra })
    const request = Object.assign(Readable.from([body]), { method: 'POST' })
    const response = new ServerResponse(request)
    let reply
    response.end = (data) => {
      reply = JSON.parse(data)
    }
    await handle(request, response)
    return { status: response.statusCode, ...reply }
  }

  let publishing
  try {
    let state = machine.step(machine.initial, 'clientRegister', ['c1', 1, true])
    const registration = await post('register', 'c1', 0, { initialReady: false, page: 'index', payloads: ['app.js', 'index.js'] })
    assert.equal(registration.ready, state.initialReady)
    assert.equal(channel.hasLoadedPage, state.pageSession === state.activeSession)
    const delivery = channel.addDelta('first()', [])
    state = machine.step(state, 'addDelta', [])
    assert.equal(channel.retainedDeltaCount, state.hostVersion)
    async function ack(sessionId, status) {
      const reply = await post('ack', sessionId, 1)
      state = machine.step(state, 'clientAck', [sessionId, 1, 1])
      assert.equal(reply.status, status)
      assert.equal(reply.type === 'publishing', state.inFlightTargetVersion === 1)
      assert.equal(reply.version ?? 0, state.clientExecutedVersion)
      // 回执处理已返回；与已完成的 Promise 竞速，区分已执行与仍在等待，无需超时猜测。
      const pending = await Promise.race([delivery, Promise.resolve('pending')])
      assert.equal(Number(pending === 'pending'), state.pendingExecutions, '执行回执提前或遗漏')
    }
    state = machine.step(state, 'startPublishBatch', [])
    publishing = post('poll', 'c1')
    assert.equal(await Promise.race([started.promise, publishing]), control.buildId)
    await ack('c1', 202)
    release.resolve()
    assert.equal((await publishing).type, 'publish-failed')
    state = machine.step(state, 'finishPublishBatch', [false])
    await ack('c1', 409)

    state = machine.step(state, 'startPublishBatch', [])
    const retry = await post('poll', 'c1')
    state = machine.step(state, 'finishPublishBatch', [true])
    assert.equal(retry.targetVersion, state.publishedVersion)
    assert.equal(writes, 2)
    state = machine.step(state, 'clientRegister', ['c2', 1, false])
    const replacement = await post('register', 'c2', 0, { initialReady: false })
    assert.equal(replacement.ready, state.initialReady)
    assert.equal(channel.hasLoadedPage, state.pageSession === state.activeSession)
    await ack('c1', 410)
    await ack('c2', 200)

    const second = channel.addDelta('second()', [])
    state = machine.step(state, 'addDelta', [])
    channel.commitFullBuild(channel.createBuildId())
    state = machine.step(state, 'commitNextFullBuild', [])
    await assert.rejects(second, /cancelled by full synchronization/)
    assert.equal(channel.retainedDeltaCount, state.hostVersion)
    assert.equal((await post('register', 'c1')).status, 410)
    state = machine.step(state, 'clientRegister', ['c1', 1, false])
    assert.equal(channel.hasCurrentClient, state.activeSession !== 'none')
  }
  finally {
    release.resolve()
    channel.close()
    await publishing
  }
}

/** 比较每步实际传给宿主的增删集合，包括借用、重叠保护、已释放子根恢复和 unlink 后重新登记。 */
export async function nativeWatch(machine) {
  const { addHostWatchTargets, releaseHostWatchTargets } = await tsImport('../../packages/weapp-vite/src/runtime/watch/nativeWatch.ts', import.meta.url)
  const paths = { parent: '/tla/parent', child: '/tla/parent/child' }
  const owners = { a: Symbol('a'), b: Symbol('b') }
  for (const protectedRoot of [false, true]) {
    const added = []
    const removed = []
    const watcher = Object.assign(new EventEmitter(), {
      add: files => added.push(...files),
      unwatch: files => removed.push(...files),
    })
    const server = { watcher, config: { root: protectedRoot ? '/tla/parent/project' : '/tla/project' } }
    let state = protectedRoot ? machine.step(machine.initial, 'markParentHostProtected', []) : machine.initial
    const operations = {
      addTarget: (owner, target) => addHostWatchTargets(server, [paths[target]], owners[owner]),
      releaseOwner: owner => releaseHostWatchTargets(server, owners[owner]),
      unlinkParentDir: () => watcher.emit('unlinkDir', paths.parent),
    }
    function step(action, ...args) {
      added.length = 0
      removed.length = 0
      operations[action](...args)
      const next = machine.step(state, action, args)
      const gained = field => Object.keys(paths)
        .filter(key => next[key + field] && !state[key + field])
        .map(key => paths[key])
        .sort()
      assert.deepEqual(added.sort(), gained('Watched'), `${action}: add 目标漂移`)
      assert.deepEqual(removed.sort(), gained('Released'), `${action}: unwatch 目标漂移`)
      assert.equal(watcher.listenerCount('unlinkDir'), Number(next.unlinkListenerAttached), action)
      state = next
    }
    try {
      step('addTarget', 'a', 'child')
      step('addTarget', 'b', 'parent')
      step('releaseOwner', 'b')
      step('releaseOwner', 'a')
      step('addTarget', 'b', 'parent')
      step('unlinkParentDir')
      step('addTarget', 'a', 'parent')
      step('addTarget', 'b', 'child')
      step('releaseOwner', 'a')
      step('releaseOwner', 'b')
      step('unlinkParentDir')
    }
    finally {
      watcher.removeAllListeners()
    }
  }
}

/** 使用独立临时工程完成真实初始化，不给会话手动设置 ready。 */
export async function compilerSession(machine) {
  const { CompilerSession } = await tsImport('../../packages/weapp-vite/src/runtime/compilerSession/index.ts', import.meta.url)
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'weapp-tla-session-'))
  try {
    await writeFile(path.join(cwd, 'package.json'), '{"name":"tla-session"}')
    await writeFile(path.join(cwd, 'project.config.json'), '{"miniprogramRoot":"dist"}')
    for (const cancelInit of [true, false]) {
      const session = new CompilerSession()
      const pending = Promise.withResolvers()
      const cleanup = new Error('session cleanup failed')
      const order = []
      try {
        const initializing = session.initialize({
          cwd,
          hostConfig: { config: { weapp: { autoRoutes: false, vue: { enable: false } } } },
          syncSupportFiles: false,
          preloadAppEntry: false,
        })
        let state = machine.step(machine.initial, 'startInitialize', [])
        assert.equal(session.state, state.state)
        let running
        if (!cancelInit) {
          await initializing
          state = machine.step(state, 'finishInitialize', [])
          assert.equal(session.state, state.state)
          session.onClose(() => {
            order.push('cleanup')
            throw cleanup
          })
          state = machine.step(state, 'registerCleanup', [])
          session.context.watcherService.setRollupWatcher({
            close() {
              order.push('watcher')
            },
          })
          running = session.run(async () => {
            await pending.promise
            order.push('run')
          })
          state = machine.step(state, 'startRun', [])
          assert.equal(session.state, state.state)
        }
        const closing = session.close()
        state = machine.step(state, 'callClose', [])
        assert.equal(session.state, state.state)
        assert.equal(session.close(), closing)
        if (cancelInit) {
          state = machine.step(state, 'registerCleanup', [])
          const [late] = await Promise.allSettled([Promise.resolve().then(() => session.onClose(() => order.push('late')))])
          assert.equal(late.status === 'rejected', state.rejectedCleanupAfterClose)
          assert.match(late.reason.message, /不能接管/)
          await assert.rejects(initializing, /已关闭/)
          state = machine.step(state, 'finishInitialize', [])
        }
        else {
          await assert.rejects(session.run(async () => order.push('late')), /closing/)
          assert.deepEqual(order, [])
          pending.resolve()
          await running
          state = machine.step(state, 'finishRun', [])
        }
        const [result] = await Promise.allSettled([closing])
        state = machine.step(state, 'finishAwaitPending', [])
        state = machine.step(state, 'executeRegisteredCleanup', [!cancelInit])
        state = machine.step(state, 'executeWatcherDrain', [false])
        state = machine.step(state, 'executeLeaseRelease', [false])
        assert.equal(session.state, state.state)
        assert.equal(result.status === 'rejected', state.closeReportedError)
        if (result.status === 'rejected') {
          assert.deepEqual(result.reason.errors, [cleanup])
        }
        assert.deepEqual(order, cancelInit
          ? []
          : [
              'run',
              ...Array.from({ length: state.cleanupRunCalls }).fill('cleanup'),
              ...Array.from({ length: state.watcherCloseAllCalls }).fill('watcher'),
            ])
      }
      finally {
        pending.resolve()
        await Promise.allSettled([session.close()])
      }
    }
  }
  finally {
    await rm(cwd, { recursive: true, force: true })
  }
}
