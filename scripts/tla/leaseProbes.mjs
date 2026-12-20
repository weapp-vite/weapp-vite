import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { tsImport } from 'tsx/esm/api'

const runNode = promisify(execFile)

async function isolated(run) {
  const root = await mkdtemp(path.join(tmpdir(), 'tla-lease-'))
  try {
    await run(root)
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
}

export async function directoryLease(machine) {
  const { acquireDirectoryLease, readLeaseOwner } = await tsImport('../../packages/devtools-runtime/src/lease/directory.ts', import.meta.url)
  const { acquireMachineE2ELease } = await tsImport('../../packages/devtools-runtime/src/lease/machine.ts', import.meta.url)
  await isolated(async (stateDirectory) => {
    const directory = path.join(stateDirectory, 'machine-e2e')
    const ownerFile = path.join(directory, 'owner.json')
    const first = await acquireMachineE2ELease({ stateDirectory, env: {} })
    const owners = { p1: await readLeaseOwner(ownerFile) }
    assert.ok(owners.p1)
    let state = machine.step(machine.initial, 'acquireDirect', ['p1'])
    const checkDisk = async () => {
      assert.equal(existsSync(directory), state.leaseDirExists)
      assert.deepEqual(await readLeaseOwner(ownerFile), owners[state.ownerOnDisk])
      assert.equal(existsSync(`${directory}.recovery`), state.guardHolder !== 'none')
    }
    await checkDisk()
    state = machine.step(state, 'enterRecoveryGuardForAcquire', ['p2'])
    await assert.rejects(acquireDirectoryLease(directory, 'live owner'), /live owner/)
    state = machine.step(state, 'finishAcquireInGuard', ['p2'])
    await checkDisk()

    const release = async (error) => {
      state = machine.step(state, 'enterGuardForRelease', ['p1'])
      if (error) {
        await assert.rejects(first.release(), error)
      }
      else {
        await first.release()
      }
      state = machine.step(state, 'finishReleaseInGuard', ['p1'])
      assert.equal(first.released, state.p1State === 'idle')
      await checkDisk()
    }
    const borrower = await acquireMachineE2ELease({ stateDirectory, env: first.environment })
    state = machine.step(state, 'attachBorrower', [])
    await release(/child operation/)
    await borrower.release()
    state = machine.step(state, 'finishBorrower', [])
    const scope = await first.createChildScope()
    await scope.seal()
    state = machine.step(state, 'openIncompleteScope', [])
    await release(/unfinished cleanup/)
    await scope.complete()
    state = machine.step(state, 'completeIncompleteScope', [])
    await release()

    const second = await acquireDirectoryLease(directory, 'live owner')
    owners.p2 = second.owner
    assert.notEqual(owners.p2.token, owners.p1.token)
    state = machine.step(state, 'acquireDirect', ['p2'])
    await first.release()
    await checkDisk()
    state = machine.step(state, 'enterGuardForRelease', ['p2'])
    await second.release()
    state = machine.step(state, 'finishReleaseInGuard', ['p2'])
    await checkDisk()
  })
}

export async function machineRecovery(machine) {
  const { readMachineE2ELeaseSnapshot, recoverMachineE2ELease, withMachineE2ELeaseRecoveryOperation } = await tsImport('../../packages/devtools-runtime/src/lease/machineRecovery.ts', import.meta.url)
  const exited = runNode(process.execPath, ['--version'], { env: {} })
  await exited
  for (const scenario of ['success', 'detached', 'tampered']) {
    await isolated(async (stateDirectory) => {
      const options = { stateDirectory, env: {} }
      const directory = path.join(stateDirectory, 'machine-e2e')
      const owner = { pid: exited.child.pid, token: randomUUID() }
      // 磁盘按父、子顺序枚举，只有实际按深度排序才会先回收子 scope。
      const [parent, child] = [randomUUID(), randomUUID()].sort()
      const scopeFile = id => path.join(directory, 'scopes', `${id}.json`)
      await mkdir(path.join(directory, 'scopes'), { recursive: true })
      await writeFile(path.join(directory, 'owner.json'), JSON.stringify(owner))
      for (const id of [parent, child]) {
        await writeFile(scopeFile(id), JSON.stringify({ owner, ancestors: id === child ? [parent] : [], sealed: true, completed: false }))
      }
      const expected = await readMachineE2ELeaseSnapshot(options)
      let state = machine.step(machine.initial, 'stopOldOwner', [])
      state = machine.step(state, 'adoptStoppedLease', [])
      const checkSnapshot = async () => {
        const snapshot = await readMachineE2ELeaseSnapshot(options)
        assert.equal(snapshot.owner.token === owner.token ? 'old' : 'new', state.diskOwner)
        assert.equal(snapshot.scopes.find(scope => scope.id === child).completed, state.childCompleted)
        assert.equal(snapshot.scopes.find(scope => scope.id === parent).completed, state.parentCompleted)
      }
      let detached
      const recovery = recoverMachineE2ELease({
        ...options,
        expected,
        recoverScope: async (scope) => {
          const isChild = scope.id === child
          assert.equal(isChild ? 'recoveringChild' : 'recoveringParent', state.phase)
          await checkSnapshot()
          state = machine.step(state, 'startRecoveryOperation', [])
          const operation = withMachineE2ELeaseRecoveryOperation(scope, checkSnapshot)
          if (scenario === 'detached') {
            detached = Promise.allSettled([operation])
            state = machine.step(state, 'finishChildCallback', [false])
            return
          }
          await operation
          state = machine.step(state, 'finishRecoveryOperation', [])
          if (!isChild && scenario === 'tampered') {
            const file = scopeFile(parent)
            const record = JSON.parse(await readFile(file, 'utf8'))
            await writeFile(file, JSON.stringify({ ...record, cleanupKey: 'changed' }))
            state = machine.step(state, 'tamperSnapshot', [])
          }
          state = machine.step(state, isChild ? 'finishChildCallback' : 'finishParentCallback', [false])
          state = machine.step(state, isChild ? 'settleChildScope' : 'settleParentScope', [])
        },
      })
      const [result] = await Promise.allSettled([recovery])
      if (scenario === 'detached') {
        const [operation] = await detached
        assert.equal(operation.status, 'rejected')
        assert.match(operation.reason.message, /active explicit recovery callback/)
        state = machine.step(state, 'finishRecoveryOperation', [])
        state = machine.step(state, 'settleChildScope', [])
      }
      if (state.phase === 'releasing') {
        state = machine.step(state, 'releaseRecoveredLease', [])
      }
      assert.equal(result.status === 'fulfilled' ? 'released' : 'failed', state.phase)
      assert.equal(existsSync(directory), state.leaseDirExists)
      assert.deepEqual(options.env, {})
      if (result.status === 'rejected') {
        assert.match(result.reason.message, scenario === 'detached' ? /unfinished recovery operations/ : /snapshot changed/)
        await checkSnapshot()
      }
      else {
        assert.deepEqual(result.value.recoveredScopes, [child, parent])
      }
    })
  }
}

// close 没有 stateDirectory 参数。只让独立 Node 子进程在核对临时 HOME 后进入真实租约入口。
const closeProject = `
  import assert from 'node:assert/strict'
  import { homedir } from 'node:os'
  import { tsImport } from 'tsx/esm/api'
  const [base, home, journalPath, id] = process.argv.slice(1)
  assert.equal(homedir(), home)
  const { closeManagedWechatProject } = await tsImport('../../packages/weapp-ide-cli/src/devtoolsProjectOwnership/index.ts', base)
  await closeManagedWechatProject({ journalPath, id })
`

export async function devtoolsProjectOwnership(machine) {
  const { beginManagedWechatProject, readManagedWechatProjectRecords } = await tsImport('../../packages/weapp-ide-cli/src/devtoolsProjectOwnership/index.ts', import.meta.url)
  for (const dispatched of [false, true]) {
    await isolated(async (root) => {
      const journalPath = path.join(root, 'journal')
      const target = { installationId: 'isolated', appPath: path.join(root, 'app'), cliPath: path.join(root, 'cli'), profileDir: path.join(root, 'profile') }
      const begin = name => beginManagedWechatProject({ journalPath, target, projectPath: path.join(root, name), snapshotProject: true, maxOwnedWindows: 1 })
      const first = await begin('first')
      let state = machine.step(machine.initial, 'beginFirstProject', [true])
      const readFirst = async () => (await readManagedWechatProjectRecords(journalPath)).find(record => record.id === first.id)
      assert.equal((await readFirst()).snapshot.state, state.r1Snapshot)
      await first.prepareSnapshot(destination => writeFile(path.join(destination, 'app.js'), 'App({})'))
      if (dispatched) {
        await first.markLaunchDispatched()
        state = machine.step(state, 'dispatchFirstLaunch', [])
        await first.fail(new Error('missing launch receipt'))
        state = machine.step(state, 'settleFirstLaunch', ['unconfirmed'])
      }
      const before = await readFirst()
      assert.equal(before.state, state.r1State)
      assert.equal(Boolean(before.snapshot.dispatchedAt), state.r1DispatchedLaunch)
      const close = runNode(process.execPath, ['--input-type=module', '-e', closeProject, import.meta.url, root, journalPath, first.id], {
        env: { HOME: root, USERPROFILE: root, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
      })
      state = machine.step(state, 'closeFirstProject', [false])
      if (dispatched) {
        await assert.rejects(close, /ownership is unconfirmed/)
      }
      else {
        await close
      }
      const after = await readFirst()
      assert.equal(after.state, state.r1State)
      assert.equal(after.releasedReason ?? 'none', state.r1ReleaseReason)
      assert.equal(Boolean(after.windowClose?.dispatchedAt), state.r1CloseDispatched)
      assert.equal(existsSync(path.join(first.projectPath, 'app.js')), state.r1Snapshot === 'reserved')
      assert.equal(after.snapshot.state === 'removed', state.r1Snapshot === 'removed')
      state = machine.step(state, 'beginSecondProject', [])
      const [second] = await Promise.allSettled([begin('second')])
      assert.equal(second.status === 'fulfilled', state.r2State === 'owned')
      if (second.status === 'rejected') {
        assert.match(second.reason.message, /unresolved ownership/)
      }
    })
  }
}
