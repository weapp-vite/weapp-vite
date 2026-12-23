import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, unlinkSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { tsImport } from 'tsx/esm/api'

/** 在队头写入的微任务开始前撤销磁盘锁；关闭排空后再打开同一个日志。 */
export async function session(machine) {
  const { Session } = await tsImport('../../packages/agent-core/src/session.ts', import.meta.url)
  const directory = await mkdtemp(path.join(tmpdir(), 'tla-journal-'))
  const journal = new Session(directory, 'probe', directory)
  const lock = `${journal.filename}.lock`
  let state = machine.initial
  try {
    for (const { resume, loseLock } of [{ resume: false, loseLock: true }, { resume: true, loseLock: false }]) {
      state = machine.step(state, 'startOpen', [])
      await journal.open(resume)
      state = machine.step(state, 'openAcquireLock', [])
      assert.equal(existsSync(lock), state.lockOwnedOnDisk)
      state = machine.step(state, 'openSucceed', [])
      const writes = ['first', 'second'].map((type) => {
        state = machine.step(state, 'appendEvent', [])
        return journal.append(type, {})
      })
      if (loseLock) {
        unlinkSync(lock)
        state = machine.step(state, 'loseExternalLockOwnership', [])
      }
      state = machine.step(state, 'startClose', [])
      const closing = journal.close()
      const [first, second, closed, late] = await Promise.allSettled([...writes, closing, journal.append('late', {})])
      assert.equal(late.status === 'fulfilled', state.ready, 'startClose: 关闭中仍接受追加')
      assert.match(late.reason.message, /must be open/)
      for (const result of [first, second]) {
        state = machine.step(state, loseLock ? 'completeWriteFail' : 'completeWriteSuccess', [])
        assert.equal(result.status === 'rejected', state.writesPoisoned)
        if (result.status === 'fulfilled') {
          assert.equal(result.value.sequence, state.sequence)
        }
      }
      state = machine.step(state, 'finishClose', [])
      assert.equal(closed.status === 'rejected', state.writesPoisoned)
      if (loseLock) {
        assert.match(first.reason.message, /lock ownership was lost/)
        assert.equal(second.reason, first.reason, '写入链没有保留首个失败')
        assert.equal(closed.reason, first.reason)
      }
      assert.equal(existsSync(lock), state.lockOwnedOnDisk, 'finishClose: 文件锁泄漏')
      const records = (await readFile(journal.filename, 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line))
      assert.equal(records.length, state.sequence, '磁盘提交数与模型不符')
      assert.deepEqual(records, journal.events)
    }
    state = machine.step(state, 'startOpen', [])
    state = machine.step(state, 'openAcquireLock', [])
    await assert.rejects(journal.open(), { code: 'EEXIST' })
    state = machine.step(state, 'openFail', [])
    assert.equal(existsSync(lock), state.lockOwnedOnDisk, 'openFail: 初始化失败留下文件锁')
  }
  finally {
    await journal.close().finally(() => rm(directory, { recursive: true, force: true }))
  }
}

/** 先释放创建者的引用，使最后一个订阅者在 detach 内真正触发断连。 */
export async function runtimeSessionManager(machine) {
  const { RuntimeSessionManager } = await tsImport('../../packages/mcp/src/server/runtime/shared.ts', import.meta.url)
  const projectPath = await mkdtemp(path.join(tmpdir(), 'tla-runtime-'))
  const input = { projectPath }
  const previous = process.env.WEAPP_AGENT_STATE_DIR
  const disconnectFailure = new Error('disconnect unconfirmed')
  let failDisconnect = false
  let generation = 0
  let active
  const manager = new RuntimeSessionManager(projectPath, {
    async connectMiniProgram() {
      assert.equal(active, undefined, '旧连接尚未关闭就创建了新连接')
      const program = new EventEmitter()
      program.generation = `gen${++generation}`
      program.disconnect = async () => {
        assert.equal(active, program)
        if (failDisconnect) {
          failDisconnect = false
          throw disconnectFailure
        }
        active = undefined
      }
      active = program
      return program
    },
  })
  const owner = manager.fork()
  let cleanup
  let state = machine.initial
  function check(program) {
    assert.equal(active?.generation ?? 'none', state.sharedSession, '共享连接代际漂移')
    for (const event of ['console', 'exception']) {
      assert.equal(program.listenerCount(event), Number(state.listenersBound), `${event} 监听器与挂载状态不符`)
    }
  }
  try {
    // withRuntimeLease 每次读取此变量；串行探针只在本次调用期间将锁定向临时目录。
    process.env.WEAPP_AGENT_STATE_DIR = projectPath
    const first = await owner.withMiniProgram(input, async program => program)
    const runnerFailure = new Error('runner failed')
    for (const failRunner of [true, false]) {
      state = machine.step(state, 'startWithMiniProgram', [])
      const running = manager.withMiniProgram(input, async (program) => {
        if (failRunner) {
          await owner.dispose()
        }
        state = machine.step(state, 'attachAndRun', [])
        assert.equal(program, first)
        check(program)
        if (failRunner) {
          throw runnerFailure
        }
        return program
      })
      if (failRunner) {
        await assert.rejects(running, error => error === runnerFailure)
      }
      else {
        assert.equal(await running, first)
      }
      state = machine.step(state, 'finishWithMiniProgram', [])
      check(first)
    }
    failDisconnect = true
    state = machine.step(state, 'startCloseSession', [])
    await assert.rejects(manager.close(input), error => error === disconnectFailure)
    state = machine.step(state, 'failCloseDuringDetach', [])
    check(first)
    state = machine.step(state, 'startCloseSession', [])
    await manager.close(input)
    state = machine.step(state, 'finishCloseSession', [])
    check(first)
    state = machine.step(state, 'startWithMiniProgram', [])
    const next = await manager.withMiniProgram(input, async (program) => {
      state = machine.step(state, 'attachAndRun', [])
      check(program)
      return program
    })
    state = machine.step(state, 'finishWithMiniProgram', [])
    check(next)
    state = machine.step(state, 'startDispose', [])
    await manager.dispose()
    state = machine.step(state, 'finishDispose', [])
    check(next)
  }
  finally {
    cleanup = await Promise.allSettled([manager.dispose(), owner.dispose()])
    if (previous === undefined) {
      delete process.env.WEAPP_AGENT_STATE_DIR
    }
    else {
      process.env.WEAPP_AGENT_STATE_DIR = previous
    }
    await rm(projectPath, { recursive: true, force: true })
  }
  for (const result of cleanup) {
    if (result.status === 'rejected') {
      throw result.reason
    }
  }
}

/** 两个并发请求：后发先回，重复响应和重复断线都不能改变已经交付的结果。 */
async function peerDisconnect(machine, Connection) {
  const transport = new EventEmitter()
  const requests = []
  transport.send = payload => requests.push(JSON.parse(payload).id)
  transport.close = () => transport.emit('close')
  const rpc = new Connection(transport)
  let closeEvents = 0
  rpc.on('close', () => closeEvents++)
  let state = machine.initial
  try {
    const results = Promise.allSettled(['r1', 'r2'].map((id) => {
      state = machine.step(state, 'sendRequest', [id, false])
      return rpc.send('Page.getData', {}, { timeout: 1000 })
    }))
    for (const result of ['reply', 'duplicate']) {
      state = machine.step(state, 'receiveResponse', ['r2'])
      transport.emit('message', JSON.stringify({ id: requests[1], result }))
    }
    for (let i = 0; i < 2; i++) {
      state = machine.step(state, 'peerDisconnect', [])
      transport.emit('close')
      assert.equal(closeEvents, state.closeEventEmits)
    }
    const [first, second] = await results
    assert.equal(first.status === 'rejected', state.r1State === 'settled')
    assert.match(first.reason.message, /Connection closed/)
    assert.equal(second.status === 'fulfilled', state.r2State === 'settled')
    assert.equal(second.value, 'reply')
  }
  finally {
    await rpc.dispose()
  }
}

/** 只替换协议对端：由真实 CustomElement 建立未释放的 caller，随后由 Connection 重试清理。 */
export async function connection(machine) {
  const { Connection, CustomElement } = await tsImport('../../packages/miniprogram-automator/src/index.ts', import.meta.url)
  await peerDisconnect(machine, Connection)
  const transport = new EventEmitter()
  const rpc = new Connection(transport)
  let closeEvents = 0
  rpc.on('close', () => closeEvents++)
  let closed = false
  let closeAttempts = 0
  const failure = new Error('transport close failed')
  let failClose = false
  transport.close = async () => {
    closeAttempts++
    if (failClose) {
      throw failure
    }
    closed = true
  }
  const replies = [
    ['App.getCurrentPage', { pageId: 1 }],
    ['evaluate', { result: { objectId: 'caller' } }],
    ['callFunctionOn', { result: { value: 'glass-easel' } }],
    ['callFunctionOn', { result: { value: { state: 'disposed' } } }],
  ]
  let releaseFails = true
  let sent = 0
  transport.send = (payload) => {
    const { id, method, params } = JSON.parse(payload)
    if (method === 'Page.getData') {
      sent++
      return
    }
    if (params.method === 'releaseObject') {
      assert.equal(params.params.objectId, 'caller')
      const reply = releaseFails ? { error: { message: 'release failed' } } : { result: {} }
      transport.emit('message', JSON.stringify({ id, ...reply }))
      return
    }
    const [expected, result] = replies.shift()
    assert.equal(params.method ?? method, expected)
    transport.emit('message', JSON.stringify({ id, result }))
  }
  let state = machine.initial
  function check() {
    assert.equal(closeEvents, state.closeEventEmits)
    assert.equal(closed, state.transportClosed)
    for (const event of ['message', 'close']) {
      assert.equal(transport.listenerCount(event), Number(state.listenersAttached))
    }
  }
  try {
    rpc.configureToolInfo({ version: '2.02.2612010', SDKVersion: '3.18.2' })
    const element = new CustomElement(rpc, { elementId: '1', nodeId: '1', pageId: 1, tagName: 'component' }, new Map())
    await assert.rejects(element.callMethod('mark'), /release failed/)
    state = machine.step(state, 'callDispose', [])
    const cleanup = rpc.dispose()
    assert.equal(rpc.dispose(), cleanup)
    await assert.rejects(cleanup, /cleanup remains incomplete/)
    state = machine.step(state, 'finishCleanupCallers', [false])
    check()
    assert.equal(closeAttempts, 0)
    releaseFails = false
    state = machine.step(state, 'sendRequest', ['r1', false])
    const pending = rpc.send('Page.getData', {}, { timeout: 1000 })
    state = machine.step(state, 'callDispose', [])
    failClose = true
    const [request, closing] = await Promise.allSettled([pending, rpc.dispose()])
    failClose = false
    state = machine.step(state, 'finishCleanupCallers', [true])
    assert.equal(request.status === 'rejected', state.r1State === 'settled')
    assert.match(request.reason.message, /Connection closed/)
    state = machine.step(state, 'finishTransportClose', [false])
    assert.equal(closing.reason, failure)
    check()
    state = machine.step(state, 'sendRequest', ['r2', false])
    await assert.rejects(rpc.send('Page.getData', {}, { timeout: 1000 }), /Connection closed/)
    assert.equal(sent, state.r2State === 'pending' ? 2 : 1, '关闭后仍向对端发送请求')
    state = machine.step(state, 'callDispose', [])
    await rpc.dispose()
    state = machine.step(state, 'finishTransportClose', [true])
    check()
    assert.equal(closeAttempts, 2)
  }
  finally {
    releaseFails = false
    failClose = false
    await rpc.dispose()
  }
}
