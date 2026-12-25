import type { DarwinProcessEntry } from '../processInventory/darwinInspector/types'
import type { InstallationProcessSample } from '../types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { entry, fixtureInstallation, fixtureSelected, frame } from './fixture'
import { sampleNativeInstallationProcesses } from './index'

const mocks = vi.hoisted(() => ({ prepare: vi.fn(), inspect: vi.fn(), read: vi.fn(), images: vi.fn(), realpath: vi.fn(), execute: vi.fn() }))
vi.mock('../processInventory/darwinInspector', () => ({ prepareDarwinInspector: mocks.prepare, withDarwinInspector: mocks.inspect }))
vi.mock('node:fs/promises', () => ({ default: { realpath: mocks.realpath } }))
vi.mock('../../../../packages/weapp-ide-cli/src/devtoolsTarget/host', () => ({ resolveWechatDevtoolsInstallationRoot: () => fixtureInstallation }))
vi.mock('../../../../packages/weapp-ide-cli/src/devtoolsProjectOwnership/installationExit/darwin', () => ({ readDarwinTextImages: mocks.images }))
vi.mock('execa', () => ({ execa: mocks.execute }))

const phases = ['prepare', 'anchor', 'closure1', 'closure2'] as const
const target = {} as Parameters<typeof sampleNativeInstallationProcesses>[0]

function zombie(pid = 33, parentPid = 22): DarwinProcessEntry {
  return {
    ...entry(pid, { parentPid, identity: { status: 5, zombie: true } }),
    pathBefore: { count: 0, errno: 3, executable: null },
    task: { count: 0, errno: 3, identity: null, rssBytes: null },
    pathAfter: { count: 0, errno: 3, executable: null },
    gaps: ['image-before-unavailable', 'image-after-unavailable', 'rss-unavailable', 'zombie'],
  }
}

function exited(pid = 33): DarwinProcessEntry {
  return {
    ...zombie(pid),
    before: { result: 0, length: 0, errno: 0, identity: null },
    after: { result: 0, length: 0, errno: 0, identity: null },
    gaps: ['identity-before-unavailable', 'identity-after-unavailable', 'image-before-unavailable', 'image-after-unavailable', 'rss-unavailable'],
  }
}

function exitedAfterBeforeIdentity(pid = 33, parentPid = 1): DarwinProcessEntry {
  const row = entry(pid, { parentPid })
  row.after = { result: 0, length: 0, errno: 0, identity: null }
  row.pathBefore = row.pathAfter = { count: 0, errno: 3, executable: null }
  row.task = { count: 0, errno: 3, identity: null, rssBytes: null }
  row.absolute = {
    clockDomain: 'mach-absolute-ticks',
    startedAtTicks: '1400',
    endedAtTicks: '1500',
    birthBefore: { result: 0, errno: 0, startedAtTicks: '1410', endedAtTicks: '1420', birthTicks: '500', exitTicks: '1395' },
    birthAfter: { result: 0, errno: 0, startedAtTicks: '1480', endedAtTicks: '1490', birthTicks: '500', exitTicks: '1395' },
  }
  row.gaps = ['identity-after-unavailable', 'image-before-unavailable', 'image-after-unavailable', 'rss-unavailable']
  return row
}

function rusageExited(pid = 33, parentPid = 22): DarwinProcessEntry {
  const row = entry(pid, { parentPid, executable: null, rssBytes: null })
  row.pathBefore = row.pathAfter = { count: 0, errno: 3, executable: null }
  row.task = { count: 0, errno: 3, identity: null, rssBytes: null }
  row.absolute = {
    clockDomain: 'mach-absolute-ticks',
    startedAtTicks: '1400',
    endedAtTicks: '1500',
    birthBefore: { result: 0, errno: 0, startedAtTicks: '1410', endedAtTicks: '1420', birthTicks: '500', exitTicks: '1395' },
    birthAfter: { result: 0, errno: 0, startedAtTicks: '1480', endedAtTicks: '1490', birthTicks: '500', exitTicks: '1395' },
  }
  row.gaps = ['image-before-unavailable', 'image-after-unavailable', 'rss-unavailable']
  return row
}

function frames(...rows: DarwinProcessEntry[][]) {
  mocks.read.mockImplementation(async (phase: typeof phases[number]) => {
    const selected = rows[phases.indexOf(phase)]!
    const baseline = [entry(11), entry(22)].filter(row => !selected.some(value => value.pid === row.pid))
    return frame(phase, structuredClone([...baseline, ...selected]))
  })
}

async function sample(): Promise<InstallationProcessSample> {
  const result = await sampleNativeInstallationProcesses(target)
  expect(result.status, JSON.stringify(result)).toBe('observed')
  if (result.status !== 'observed') {
    throw new Error(result.reason)
  }
  expect(mocks.read.mock.calls.map(([phase]) => phase)).toEqual(phases)
  expect(mocks.execute).not.toHaveBeenCalled()
  expect(result.value.nativeFrames?.map(value => value.phase)).toEqual(phases)
  return result.value
}

async function rejected(...rows: DarwinProcessEntry[][]) {
  frames(...rows)
  const report = await sample()
  expect(report).toMatchObject({ installationRssBytes: { status: 'unavailable' }, verifiedTerminalProcessCount: 0, verifiedTerminalProcesses: [] })
  expect(report.newProcesses.every(row => row.classification !== 'verified-terminal')).toBe(true)
  return report
}

function expectSelectedRss(report: InstallationProcessSample, terminalCount = 1) {
  expect(report).toMatchObject({
    installationRssBytes: { status: 'observed', value: 1000 },
    verifiedMemberRssBytes: 1000,
    verifiedTerminalProcessCount: terminalCount,
    unclassifiedProcessCount: 0,
    uninspectedNewProcessCount: 0,
    verifiedNewForeignProcessCount: 0,
  })
  expect(report.processes).toEqual([expect.objectContaining({ pid: 11, rssBytes: 1000 })])
  expect(report.verifiedTerminalProcesses).toHaveLength(terminalCount)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(Date, 'now').mockReturnValue(0)
  mocks.realpath.mockResolvedValue(fixtureInstallation)
  mocks.prepare.mockResolvedValue({ executable: 'owned-test-helper' })
  mocks.inspect.mockImplementation(async (_deadline, consume) => consume({ readFrame: mocks.read }))
  mocks.images.mockRejectedValue(new Error('Fixture text-image access denied'))
})
afterEach(() => vi.restoreAllMocks())

describe('strict native terminal process evidence', () => {
  it('retains a prepare zombie and its anchor exit without inventing zero-byte RSS', async () => {
    frames([zombie()], [exited()], [], [])
    const report = await sample()
    expectSelectedRss(report)
    expect(report.verifiedTerminalProcesses).toEqual([expect.objectContaining({
      process: expect.objectContaining({ pid: 33, zombie: true, final: null }),
      firstTerminalPhase: 'prepare',
      proof: 'only-kernel-terminal-identities-observed',
      phases,
      semantics: 'terminated-task-without-executable-or-rss; no-ownership-inference',
    })])
    expect(report.identityChangedProcessCount).toBe(1)
    expect(report.identityChangedProcesses).toEqual([expect.objectContaining({ pid: 33 })])
    expect(report.nativeFrames?.[0]?.rows.find(row => row.pid === 33)).toMatchObject({
      before: { pid: 33, zombie: true, status: 5 },
      after: { pid: 33, zombie: true, status: 5 },
      pathBefore: { count: 0, errno: 3, image: null },
      pathAfter: { count: 0, errno: 3, image: null },
      rss: { count: 0, errno: 3, identity: null, bytes: null },
      gaps: zombie().gaps,
    })
    expect(report.nativeFrames?.[1]?.rows.find(row => row.pid === 33)).toMatchObject({ before: null, after: null, rss: { bytes: null }, gaps: exited().gaps })
  })

  it.each(['same-zombie', 'complete-exit', 'absent'] as const)('accepts an anchor-proven foreign task becoming terminal with %s confirmation', async (confirmation) => {
    const live = entry(33, { parentPid: 22 })
    frames([live], [live], [zombie()], confirmation === 'same-zombie' ? [zombie()] : confirmation === 'complete-exit' ? [exited()] : [])
    const report = await sample()
    expectSelectedRss(report)
    expect(report.verifiedTerminalProcesses).toEqual([expect.objectContaining({
      process: expect.objectContaining({ pid: 33, zombie: false }),
      terminalIdentity: expect.objectContaining({ pid: 33, zombie: true }),
      firstTerminalPhase: 'closure1',
      proof: 'anchor-proven-foreign-then-kernel-terminal',
      ancestry: [expect.objectContaining({ pid: 22 })],
    })])
    expect(report.identityChangedProcessCount).toBe(1)
    expect(report.identityChangedProcesses).toEqual([expect.objectContaining({ pid: 33, reasons: ['zombie-changed'] })])
  })

  it.each(['same-zombie', 'complete-exit', 'absent'] as const)('classifies a new closure zombie separately from foreign with %s confirmation', async (confirmation) => {
    frames([], [], [zombie()], confirmation === 'same-zombie' ? [zombie()] : confirmation === 'complete-exit' ? [exited()] : [])
    const report = await sample()
    expectSelectedRss(report)
    expect(report.newProcesses).toEqual([expect.objectContaining({ pid: 33, firstSeenRound: 2, classification: 'verified-terminal', imageSource: 'not-verified' })])
    expect(report.verifiedTerminalProcesses?.[0]).toMatchObject({ process: { pid: 33 }, firstTerminalPhase: 'closure1', proof: 'only-kernel-terminal-identities-observed', phases: ['closure1', 'closure2'] })
    expect(report.nativeFrames?.[2]?.rows.find(row => row.pid === 33)?.rss.bytes).toBeNull()
  })

  it('retains all three independent terminal patterns and raw identity changes in one sample', async () => {
    const live = entry(44, { parentPid: 22 })
    frames([zombie(), live], [exited(), live], [zombie(44), zombie(55)], [zombie(44), zombie(55)])
    const report = await sample()
    expectSelectedRss(report, 3)
    expect(report.verifiedTerminalProcesses?.map(proof => proof.process.pid).sort()).toEqual([33, 44, 55])
    expect(report.identityChangedProcessCount).toBe(2)
    expect(report.identityChangedProcesses.map(change => change.pid).sort()).toEqual([33, 44])
    expect(report.newProcesses).toEqual([expect.objectContaining({ pid: 55, classification: 'verified-terminal' })])
    expect(mocks.images).not.toHaveBeenCalled()
  })

  it.each(['selected', 'descendant', 'unknown'] as const)('keeps %s live history blocking after a terminal observation', async (relation) => {
    const live = entry(33, { parentPid: relation === 'descendant' ? 11 : relation === 'unknown' ? 77 : 22, executable: relation === 'selected' ? fixtureSelected : undefined })
    const terminal = zombie(33, live.before.identity!.parentPid)
    await rejected([live], [live], [terminal], [terminal])
  })

  it.each(['anchor', 'closure1'] as const)('rejects live history first observed in %s without a complete prepare/anchor proof', async (phase) => {
    const live = entry(33, { parentPid: 22 })
    await rejected([], phase === 'anchor' ? [live] : [], phase === 'anchor' ? [zombie()] : [live], [zombie()])
  })

  it('requires a later fixed frame to confirm a zombie first seen in closure2', async () => {
    const report = await rejected([], [], [], [zombie()])
    expect(report).toMatchObject({ uninspectedNewProcessCount: 1, newProcesses: [{ pid: 33, classification: 'unclassified' }] })
  })

  it('closes a PID enumerated only after the RSS anchor when kernel reads prove exit and its ancestry is foreign', async () => {
    const gone = exited()
    const parent = entry(44, { parentPid: 22, rssBytes: null })
    parent.gaps = ['rss-unavailable']
    gone.enumeratedIdentity.parentPid = parent.pid
    frames([], [], [gone, parent], [])
    const report = await sample()
    expect(report).toMatchObject({
      installationRssBytes: { status: 'observed', value: 1000 },
      verifiedTerminalProcessCount: 1,
      uninspectedNewProcessCount: 0,
    })
    expect(report.verifiedTerminalProcesses?.[0]).toMatchObject({
      process: { pid: 33 },
      terminalIdentity: { pid: 33, parentPid: 44 },
      firstTerminalPhase: 'closure1',
      proof: 'post-anchor-enumeration-then-kernel-exit',
      ancestry: [{ pid: 44 }, { pid: 22 }],
    })
    expect(report.nativeFrames?.[2]?.rows.find(row => row.pid === 33)).toMatchObject({ before: null, after: null, rss: { bytes: null } })
  })

  it('closes a short-lived PID enumerated at the RSS anchor after kernel exit and stable foreign ancestry', async () => {
    const gone = exited()
    Object.assign(gone.enumeratedIdentity, { parentPid: 22, startedSeconds: '1792800001', zombie: false, status: 2 })
    frames([], [gone], [], [])
    const report = await sample()

    expect(report).toMatchObject({
      installationRssBytes: { status: 'observed', value: 1000 },
      closureOwnership: { status: 'observed', value: 'verified' },
      verifiedTerminalProcessCount: 1,
      unclassifiedProcessCount: 0,
      uninspectedNewProcessCount: 0,
    })
    expect(report.newProcesses).toEqual([expect.objectContaining({
      pid: 33,
      firstSeenRound: 1,
      classification: 'verified-terminal',
      imageSource: 'not-verified',
    })])
    expect(report.verifiedTerminalProcesses?.[0]).toMatchObject({
      process: { pid: 33 },
      terminalIdentity: { pid: 33, parentPid: 22, startedSeconds: '1792800001' },
      firstTerminalPhase: 'anchor',
      proof: 'anchor-enumeration-then-kernel-exit',
      phases: ['anchor', 'closure1', 'closure2'],
      ancestry: [{ pid: 22 }],
      semantics: 'terminated-task-without-executable-or-rss; no-ownership-inference',
    })
    expect(report.nativeFrames?.[1]?.rows.find(row => row.pid === 33)).toMatchObject({
      before: null,
      after: null,
      pathBefore: { errno: 3, image: null },
      pathAfter: { errno: 3, image: null },
      rss: { errno: 3, bytes: null },
    })
  })

  it('closes an anchor-exited PID whose foreign parent was spawned in the same anchor', async () => {
    const gone = exited()
    Object.assign(gone.enumeratedIdentity, { parentPid: 44, startedSeconds: '1792800001', zombie: false, status: 2 })
    const parent = entry(44, { parentPid: 22 })
    frames([], [gone, parent], [], [])
    const report = await sample()

    expect(report).toMatchObject({
      installationRssBytes: { status: 'observed', value: 1000 },
      closureOwnership: { status: 'observed', value: 'verified' },
      verifiedTerminalProcessCount: 1,
      unclassifiedProcessCount: 0,
      uninspectedNewProcessCount: 0,
    })
    expect(report.newProcesses).toEqual(expect.arrayContaining([
      expect.objectContaining({ pid: 33, firstSeenRound: 1, classification: 'verified-terminal', imageSource: 'not-verified' }),
      expect.objectContaining({ pid: 44, firstSeenRound: 1, classification: 'verified-foreign' }),
    ]))
    expect(report.verifiedTerminalProcesses?.[0]).toMatchObject({
      process: { pid: 33 },
      terminalIdentity: { pid: 33, parentPid: 44 },
      firstTerminalPhase: 'anchor',
      proof: 'anchor-enumeration-then-kernel-exit',
      phases: ['anchor', 'closure1', 'closure2'],
      ancestry: [{ pid: 44 }, { pid: 22 }],
    })
  })

  it('closes an anchor-live foreign process after two stable observations and kernel exit', async () => {
    const live = entry(33, { parentPid: 22 })
    const gone = exitedAfterBeforeIdentity(33, 22)
    live.absolute = {
      clockDomain: 'mach-absolute-ticks',
      startedAtTicks: '1000',
      endedAtTicks: '1100',
      birthBefore: { result: 0, errno: 0, startedAtTicks: '1010', endedAtTicks: '1020', birthTicks: '500', exitTicks: '0' },
      birthAfter: { result: 0, errno: 0, startedAtTicks: '1080', endedAtTicks: '1090', birthTicks: '500', exitTicks: '0' },
    }
    frames([], [live], [live], [gone])
    const report = await sample()

    expect(report).toMatchObject({
      installationRssBytes: { status: 'observed', value: 1000 },
      closureOwnership: { status: 'observed', value: 'verified' },
      verifiedTerminalProcessCount: 1,
      unclassifiedProcessCount: 0,
      uninspectedNewProcessCount: 0,
    })
    expect(report.newProcesses).toEqual([expect.objectContaining({
      pid: 33,
      firstSeenRound: 1,
      classification: 'verified-terminal',
      imageSource: 'kernel-path',
    })])
    expect(report.verifiedTerminalProcesses?.[0]).toMatchObject({
      process: { pid: 33, parentPid: 22 },
      terminalIdentity: { pid: 33, parentPid: 22 },
      firstTerminalPhase: 'closure2',
      proof: 'anchor-proven-foreign-then-kernel-terminal',
      phases: ['anchor', 'closure1', 'closure2'],
      ancestry: [{ pid: 22 }],
      semantics: 'terminated-task-without-executable-or-rss; no-ownership-inference',
    })
  })

  it('preserves an exact RSS denial on a stable foreign parent without counting its RSS', async () => {
    const gone = exited()
    Object.assign(gone.enumeratedIdentity, { zombie: false, status: 2 })
    const parent = entry(22, { rssBytes: null })
    parent.gaps = ['rss-unavailable']
    frames([parent], [gone, parent], [parent], [parent])
    const report = await sample()
    expectSelectedRss(report)
    expect(report.closureOwnership).toEqual({ status: 'observed', value: 'verified' })
    expect(report.nativeFrames?.map(frame => frame.rows.find(row => row.pid === 22)?.rss))
      .toEqual(phases.map(() => expect.objectContaining({ errno: 1, bytes: null })))
  })

  it.each(['uid', 'reuse', 'denied-path', 'denied-identity', 'task-error', 'selected', 'missing', 'returned'] as const)('rejects an anchor exit with %s in its ancestry', async (reason) => {
    const gone = exited()
    Object.assign(gone.enumeratedIdentity, { parentPid: 44, zombie: false, status: 2 })
    const parent = entry(44)
    const changed = entry(44, {
      identity: reason === 'uid' ? { uid: 502 } : reason === 'reuse' ? { startedMicroseconds: '123455' } : {},
      executable: reason === 'selected' ? fixtureSelected : undefined,
    })
    if (reason === 'denied-path') {
      changed.pathBefore.errno = 1
    }
    if (reason === 'denied-identity') {
      changed.after.errno = 1
    }
    if (reason === 'task-error') {
      changed.task = { count: 0, errno: 3, identity: null, rssBytes: null }
      changed.gaps = ['rss-unavailable']
    }
    await rejected(reason === 'returned' ? [] : [changed], [gone, parent], ['missing', 'returned'].includes(reason) ? [] : [parent], reason === 'missing' ? [] : [parent])
  })

  it.each(['birth', 'exit', 'denied', 'reappeared'] as const)('rejects inconsistent %s evidence after an anchor rusage exit', async (reason) => {
    const gone = rusageExited()
    if (reason === 'birth') {
      gone.absolute!.birthAfter.birthTicks = '499'
    }
    if (reason === 'exit') {
      gone.absolute!.birthAfter.exitTicks = '1394'
    }
    if (reason === 'denied') {
      gone.pathAfter.errno = 1
    }
    await rejected([], [gone], [], reason === 'reappeared' ? [entry(33, { parentPid: 22 })] : [])
  })

  it('proves a rusage exit with two generations of anchor-only foreign ancestors', async () => {
    frames([], [rusageExited(33, 44), entry(44, { parentPid: 55 }), entry(55, { parentPid: 22 })], [], [])
    const report = await sample()
    expect(report.verifiedTerminalProcesses).toMatchObject([{ proof: 'anchor-rusage-then-kernel-exit', ancestry: [{ pid: 44 }, { pid: 55 }, { pid: 22 }] }])
    expect(report.installationRssBytes).toEqual({ status: 'observed', value: 1000 })
  })

  it('closes a short-lived anchor process with kernel birth and exit evidence before path inspection', async () => {
    const gone = rusageExited()
    frames([], [gone], [], [])
    const report = await sample()

    expect(report).toMatchObject({
      installationRssBytes: { status: 'observed', value: 1000 },
      closureOwnership: { status: 'observed', value: 'verified' },
      verifiedTerminalProcessCount: 1,
      unclassifiedProcessCount: 0,
      uninspectedNewProcessCount: 0,
    })
    expect(report.newProcesses).toEqual([expect.objectContaining({
      pid: 33,
      firstSeenRound: 1,
      classification: 'verified-terminal',
      imageSource: 'not-verified',
    })])
    expect(report.verifiedTerminalProcesses?.[0]).toMatchObject({
      process: { pid: 33 },
      terminalIdentity: { pid: 33, parentPid: 22 },
      firstTerminalPhase: 'anchor',
      proof: 'anchor-rusage-then-kernel-exit',
      phases: ['anchor', 'closure1', 'closure2'],
      ancestry: [{ pid: 22 }],
    })
  })

  it.each(['unknown-parent', 'selected-parent', 'incomplete-closure', 'anchor-query-denied', 'parent-started-later', 'closure-reappeared'] as const)('keeps an anchor exit blocking with %s evidence', async (reason) => {
    const gone = exited()
    Object.assign(gone.enumeratedIdentity, {
      parentPid: reason === 'unknown-parent' ? 88 : 22,
      startedSeconds: reason === 'parent-started-later' ? '1792799999' : '1792800001',
      zombie: false,
      status: 2,
    })
    if (reason === 'anchor-query-denied') {
      gone.task.errno = 1
      frames([], [gone], [], [])
    }
    else if (reason === 'closure-reappeared') {
      frames([], [gone], [entry(33, { parentPid: 22 })], [])
    }
    else if (reason === 'selected-parent') {
      const selectedParent = entry(22, { executable: fixtureSelected })
      frames([selectedParent], [gone, selectedParent], [selectedParent], [selectedParent])
    }
    else {
      frames([], [gone], [], [])
      if (reason === 'incomplete-closure') {
        const originalRead = mocks.read.getMockImplementation()!
        mocks.read.mockImplementation(async (phase: typeof phases[number]) => {
          const value = await originalRead(phase)
          if (phase === 'closure2') {
            value.enumeration.complete = false
          }
          return value
        })
      }
    }
    const report = await sample()
    expect(report.installationRssBytes.status).toBe('unavailable')
    expect(report.closureOwnership.status).toBe('unavailable')
    expect(report.unclassifiedProcessCount).toBeGreaterThan(0)
    expect(report.newProcesses.find(process => process.pid === 33)?.classification).not.toBe('verified-terminal')
    if (reason !== 'closure-reappeared') {
      expect(report.uninspectedNewProcessCount).toBe(1)
      expect(report.unclassifiedProcesses.map(process => process.pid)).toContain(33)
      expect(report.newProcesses.find(process => process.pid === 33)?.classification).toBe('unclassified')
    }
    expect(report.verifiedTerminalProcesses).toEqual([])
  })

  it.each(['selected-parent', 'unknown-parent', 'reused-parent', 'permission-denied', 'reused-pid'] as const)('keeps a closure enumeration gap blocking with %s', async (reason) => {
    const gone = exited()
    if (reason === 'permission-denied') {
      gone.task.errno = 1
    }
    const parent = entry(44, {
      parentPid: reason === 'selected-parent' ? 11 : reason === 'unknown-parent' ? 88 : 22,
      identity: reason === 'reused-parent' ? { startedMicroseconds: '999999' } : undefined,
    })
    gone.enumeratedIdentity.parentPid = parent.pid
    const report = await rejected([], [], [gone, parent], reason === 'reused-pid' ? [entry(33, { identity: { startedMicroseconds: '1000' } })] : [])
    expect(report.closureOwnership?.status).toBe('unavailable')
  })

  it.each(['anchor', 'closure1', 'closure2'] as const)('verifies a whole exited family in %s independent of enumeration order', async (phase) => {
    const child = exited(33)
    const parent = exited(44)
    Object.assign(child.enumeratedIdentity, { zombie: false, status: 2, parentPid: 44, startedMicroseconds: '752224' })
    Object.assign(parent.enumeratedIdentity, { zombie: false, status: 2, startedMicroseconds: '751931' })
    const rows = phase === 'closure1' ? [parent, child] : [child, parent]
    frames(...phases.map(value => value === phase ? rows : []))
    const report = await sample()
    expectSelectedRss(report, 2)
    expect(report.closureOwnership).toMatchObject({ status: 'observed', value: 'verified' })
    expect(report.verifiedTerminalProcesses?.find(proof => proof.process.pid === 33)).toMatchObject({
      firstTerminalPhase: phase,
      ancestry: [{ pid: 44, parentPid: 22 }, { pid: 22 }],
    })
    expect(report.verifiedTerminalProcesses?.find(proof => proof.process.pid === 44)).toMatchObject({
      firstTerminalPhase: phase,
      ancestry: [{ pid: 22 }],
    })
  })

  it.each(['denied', 'cycle', 'late', 'selected', 'unknown', 'earlier', 'returned', 'partial'] as const)('does not borrow an exited parent with %s evidence', async (kind) => {
    const child = exited(33)
    const parent = exited(44)
    Object.assign(child.enumeratedIdentity, { zombie: false, status: 2, parentPid: 44 })
    Object.assign(parent.enumeratedIdentity, { zombie: false, status: 2 })
    if (kind === 'denied') {
      parent.task.errno = 1
    }
    if (kind === 'cycle' || kind === 'selected' || kind === 'unknown') {
      parent.enumeratedIdentity.parentPid = kind === 'cycle' ? 33 : kind === 'selected' ? 11 : 88
    }
    if (kind === 'late') {
      parent.enumeratedIdentity.startedMicroseconds = '123457'
    }
    if (kind === 'partial') {
      parent.after = entry(44, { parentPid: 22 }).after
    }
    frames([], kind === 'earlier' ? [entry(44, { parentPid: 22 })] : [], [child, parent], kind === 'returned' ? [entry(44, { parentPid: 22 })] : [])
    const report = await sample()
    expect(report.installationRssBytes.status).toBe('unavailable')
    expect(report.verifiedTerminalProcesses?.some(proof => proof.process.pid === 33)).toBe(false)
  })

  it('closes a final-frame foreign process when every kernel query proves ESRCH', async () => {
    const gone = exited()
    const parent = entry(44, { parentPid: 22, rssBytes: null })
    parent.gaps = ['rss-unavailable']
    gone.enumeratedIdentity.parentPid = parent.pid
    frames([], [], [parent], [gone, parent])
    const report = await sample()
    expect(report).toMatchObject({
      installationRssBytes: { status: 'observed', value: 1000 },
      closureOwnership: { status: 'observed', value: 'verified' },
      verifiedTerminalProcessCount: 1,
      uninspectedNewProcessCount: 0,
    })
    expect(report.newProcesses).toEqual(expect.arrayContaining([expect.objectContaining({ pid: 33, firstSeenRound: 3, classification: 'verified-terminal' })]))
    expect(report.verifiedTerminalProcesses?.[0]).toMatchObject({
      process: { pid: 33 },
      terminalIdentity: { pid: 33, parentPid: 44 },
      firstTerminalPhase: 'closure2',
      proof: 'post-anchor-enumeration-then-kernel-exit',
      phases: ['closure2'],
      ancestry: [{ pid: 44 }, { pid: 22 }],
    })
  })

  it.each(['selected-parent', 'unknown-parent', 'reused-parent', 'permission-denied'] as const)('keeps a final-frame exit unclassified with %s evidence', async (reason) => {
    const gone = exited()
    if (reason === 'permission-denied') {
      gone.task.errno = 1
    }
    const parent = entry(44, {
      parentPid: reason === 'selected-parent' ? 11 : reason === 'unknown-parent' ? 88 : 22,
      identity: reason === 'reused-parent' ? { startedMicroseconds: '999999' } : undefined,
    })
    gone.enumeratedIdentity.parentPid = parent.pid
    const report = await rejected([], [], [entry(44, { parentPid: 22, rssBytes: null })], [gone, parent])
    expect(report.closureOwnership?.status).toBe('unavailable')
  })

  it('keeps a final-frame zombie unconfirmed without a later fixed frame', async () => {
    const report = await rejected([], [], [], [zombie()])
    expect(report).toMatchObject({ uninspectedNewProcessCount: 1, newProcesses: [{ pid: 33, classification: 'unclassified' }] })
  })

  it('keeps a separate proof for complete foreign prepare history terminating at the RSS anchor', async () => {
    const live = entry(33, { parentPid: 22, rssBytes: '9000000' })
    frames([entry(11, { rssBytes: '7000' }), live], [zombie()], [zombie()], [zombie()])
    const report = await sample()
    expectSelectedRss(report)
    expect(report.verifiedTerminalProcesses).toEqual([expect.objectContaining({
      process: expect.objectContaining({ pid: 33, zombie: false }),
      terminalIdentity: expect.objectContaining({ pid: 33, zombie: true }),
      firstTerminalPhase: 'anchor',
      proof: 'prepare-proven-foreign-then-anchor-kernel-terminal',
      ancestry: [expect.objectContaining({ pid: 22 })],
    })])
    expect(report.identityChangedProcessCount).toBe(1)
    expect(report.identityChangedProcesses).toEqual([expect.objectContaining({ pid: 33, reasons: ['zombie-changed'] })])
    expect(report.nativeFrames?.[0]?.rows.find(row => row.pid === 33)?.rss.bytes).toBe('9000000')
    expect(report.nativeFrames?.slice(1).map(value => value.rows.find(row => row.pid === 33))).toEqual([
      expect.objectContaining({ before: expect.objectContaining({ zombie: true }), rss: { count: 0, errno: 3, identity: null, bytes: null }, gaps: zombie().gaps }),
      expect.objectContaining({ before: expect.objectContaining({ zombie: true }), rss: { count: 0, errno: 3, identity: null, bytes: null }, gaps: zombie().gaps }),
      expect.objectContaining({ before: expect.objectContaining({ zombie: true }), rss: { count: 0, errno: 3, identity: null, bytes: null }, gaps: zombie().gaps }),
    ])
    expect(mocks.images).not.toHaveBeenCalled()
  })

  it('rejects a prepared live task missing from the anchor before returning as the same terminal instance', async () => {
    const report = await rejected([entry(33, { parentPid: 22 })], [], [zombie()], [zombie()])
    expect(report.identityChangedProcesses).toEqual([expect.objectContaining({ pid: 33, reasons: expect.arrayContaining(['returned-after-absence']) })])
  })

  it('rejects a preterminal task-record generation mismatch even after kernel termination', async () => {
    const live = entry(33, { parentPid: 22 })
    const inconsistent = structuredClone(live)
    inconsistent.task.identity!.startedMicroseconds = '123457'
    await rejected([live], [inconsistent], [zombie()], [zombie()])
  })

  it.each(['uid', 'start', 'image'] as const)('rejects %s drift in the proven foreign ancestor before termination', async (kind) => {
    const live = entry(33, { parentPid: 22 })
    const changed = entry(22, kind === 'image'
      ? { executable: '/System/Library/OtherForeign' }
      : {
          identity: kind === 'uid' ? { uid: 502 } : { startedMicroseconds: '123457' },
        })
    await rejected([live], [live, changed], [zombie()], [zombie()])
  })

  it.each([
    { name: 'UID', patch: { uid: 502 } },
    { name: 'parent', patch: { parentPid: 77 } },
    { name: 'start seconds', patch: { startedSeconds: '1792800001' } },
    { name: 'start microseconds', patch: { startedMicroseconds: '123457' } },
  ])('rejects $name drift between terminal frames and from proven live history', async ({ patch }) => {
    const changed = zombie()
    Object.assign(changed.before.identity!, patch)
    Object.assign(changed.after.identity!, patch)
    await rejected([], [], [zombie()], [changed])
    mocks.read.mockClear()
    const live = entry(33, { parentPid: 22 })
    await rejected([live], [live], [changed], [changed])
  })

  it.each(['before', 'after', 'pathBefore', 'pathAfter', 'task'] as const)('rejects a terminal %s permission error', async (field) => {
    const denied = zombie()
    denied[field].errno = 1
    await rejected([denied], [denied], [denied], [denied])
  })

  it.each(['pathBefore', 'pathAfter', 'task'] as const)('rejects a partially successful terminal %s read', async (field) => {
    const partial = zombie()
    Object.assign(partial[field], entry(33, { parentPid: 22, rssBytes: '0', identity: { status: 5, zombie: true } })[field])
    const report = await rejected([], [], [partial], [partial])
    if (field === 'task') {
      expect(report.nativeFrames?.[2]?.rows.find(row => row.pid === 33)?.rss.bytes).toBe('0')
    }
  })

  it.each(['before', 'after'] as const)('requires a complete stable %s terminal identity', async (field) => {
    const partial = zombie()
    partial[field] = { result: 0, length: 0, errno: 0, identity: null }
    await rejected([partial], [partial], [partial], [partial])
  })

  it('rejects disagreeing UID credentials within a terminal frame', async () => {
    const changed = zombie()
    changed.after.identity!.uid = 502
    await rejected([changed], [changed], [changed], [changed])
  })

  it('requires kernel zombie status as well as the zombie flag', async () => {
    const incomplete = zombie()
    incomplete.before.identity!.status = incomplete.after.identity!.status = 2
    await rejected([incomplete], [incomplete], [incomplete], [incomplete])
  })

  it.each(['immediate-live', 'exit-then-live', 'absence-then-live'] as const)('keeps a terminal task followed by %s blocking', async (kind) => {
    const live = entry(33, { parentPid: 22 })
    const middle = kind === 'immediate-live' ? [live] : kind === 'exit-then-live' ? [exited()] : []
    const report = await rejected([zombie()], middle, [live], [live])
    expect(report.identityChangedProcesses).toEqual(expect.arrayContaining([expect.objectContaining({ pid: 33 })]))
  })

  it('rejects a zombie reappearing after a complete exit', async () => {
    await rejected([zombie()], [exited()], [], [zombie()])
  })
})
