import type { ProcessIdentityMetadata, VerifiedTerminalProcess } from '../types'
import type { NativeInventory, TrackedNativeProcess } from './closure'
import { DARWIN_INSPECTOR_PHASES } from '../processInventory/darwinInspector/types'
import { preparedForeignAncestry } from './anchorExits'
import { stableForeignAncestry } from './anchorTerminals'
import { nativeRelation } from './closure'
import { completeNativeLiveRow, hasNativeExitAfterLiveIdentity, hasNativeExitEvidence, metadata, sameNativeIdentity } from './model'
import { sameInstance, terminalRow } from './terminalEvidence'

function stableAncestryBetween(inventory: NativeInventory, ancestry: ProcessIdentityMetadata[], installationRoot: string, firstFrameIndex: number, lastFrameIndex: number) {
  for (const ancestor of ancestry) {
    const first = inventory.frames[firstFrameIndex]!.rows.get(ancestor.pid)
    if (!first) {
      return false
    }
    for (const frame of inventory.frames.slice(firstFrameIndex, lastFrameIndex + 1)) {
      const row = frame.rows.get(ancestor.pid)
      if (!row || row.identityChanged || row.imageChanged || !completeNativeLiveRow(row)
        || !sameNativeIdentity(first.identity, row.identity) || !sameNativeIdentity(row.identity, row.finalIdentity)
        || first.identity?.uid !== row.identity?.uid || first.images?.[0] !== row.images?.[0]
        || nativeRelation(frame, row, installationRoot) !== 'foreign') {
        return false
      }
    }
  }
  return true
}

function anchorLiveExit(inventory: NativeInventory, installationRoot: string, entry: TrackedNativeProcess): VerifiedTerminalProcess | null {
  if (entry.firstPhase !== 'anchor' || entry.changed || !entry.absent || entry.imageEvidenceConflict || entry.textImageEvidenceConflict
    || entry.causes.some(cause => !['kernel-identity-unverifiable', 'process-absent'].includes(cause.reason))) {
    return null
  }
  const prepare = inventory.frames[0]!
  const anchor = inventory.frames[1]!
  const closure1 = inventory.frames[2]!
  const closure2 = inventory.frames[3]!
  if (![prepare, anchor, closure1, closure2].every(frame => frame.wire.enumeration.complete)) {
    return null
  }
  const pid = entry.row.pid
  const first = anchor.rows.get(pid)
  const middle = closure1.rows.get(pid)
  const terminal = closure2.rows.get(pid)
  if (!first || !middle || !terminal || !completeNativeLiveRow(first) || !completeNativeLiveRow(middle)
    || !sameNativeIdentity(first.identity, middle.identity) || nativeRelation(anchor, first, installationRoot) !== 'foreign'
    || nativeRelation(closure1, middle, installationRoot) !== 'foreign' || !hasNativeExitAfterLiveIdentity(terminal)) {
    return null
  }
  const ancestry = preparedForeignAncestry(inventory, anchor, pid, installationRoot)
  const closureAncestry = preparedForeignAncestry(inventory, closure1, pid, installationRoot)
  if (ancestry === null || closureAncestry === null || JSON.stringify(ancestry) !== JSON.stringify(closureAncestry)
    || !stableAncestryBetween(inventory, ancestry, installationRoot, 1, 2)) {
    return null
  }
  const parent = first.identity!.parentPid > 1 ? anchor.rows.get(first.identity!.parentPid) : null
  if (parent) {
    const parentStarted = BigInt(parent.identity!.startedSeconds) * 1_000_000n + BigInt(parent.identity!.startedMicroseconds)
    const childStarted = BigInt(first.identity!.startedSeconds) * 1_000_000n + BigInt(first.identity!.startedMicroseconds)
    if (parentStarted > childStarted) {
      return null
    }
  }
  return {
    process: inventory.gap(entry),
    terminalIdentity: metadata(first),
    firstTerminalPhase: 'closure2',
    proof: 'anchor-proven-foreign-then-kernel-terminal',
    phases: ['anchor', 'closure1', 'closure2'],
    ancestry,
    semantics: 'terminated-task-without-executable-or-rss; no-ownership-inference',
  }
}

function anchorEnumerationExit(inventory: NativeInventory, installationRoot: string, entry: TrackedNativeProcess): VerifiedTerminalProcess | null {
  if (entry.firstPhase !== 'anchor' || entry.changed || !entry.absent || entry.imageEvidenceConflict || entry.textImageEvidenceConflict
    || entry.causes.some(cause => !['kernel-identity-unverifiable', 'kernel-path-unverifiable', 'process-absent'].includes(cause.reason))) {
    return null
  }
  const prepare = inventory.frames[0]!
  const anchor = inventory.frames[1]!
  const closure1 = inventory.frames[2]!
  const closure2 = inventory.frames[3]!
  const row = anchor.rows.get(entry.row.pid)
  const enumerated = entry.row.entry.enumeratedIdentity
  if (!row || row.identity !== null || row.finalIdentity !== null || row.images !== null || row.entry.confirmation
    || !prepare.wire.enumeration.complete || !prepare.wire.enumeration.pids.includes(enumerated.parentPid)
    || !anchor.wire.enumeration.complete || !anchor.wire.enumeration.pids.includes(entry.row.pid)
    || ![closure1, closure2].every(frame => frame.wire.enumeration.complete && !frame.wire.enumeration.pids.includes(entry.row.pid))
    || closure1.rows.has(entry.row.pid) || closure2.rows.has(entry.row.pid) || !hasNativeExitEvidence(row)
    || enumerated.pid !== entry.row.pid || enumerated.parentPid <= 1 || enumerated.zombie) {
    return null
  }
  const parent = prepare.rows.get(enumerated.parentPid)
  if (!parent || !completeNativeLiveRow(parent) || parent.identity?.pid !== enumerated.parentPid
    || parent.identity.zombie || nativeRelation(prepare, parent, installationRoot) !== 'foreign') {
    return null
  }
  const ancestry = preparedForeignAncestry(inventory, prepare, parent.pid, installationRoot)
  if (ancestry === null || !stableForeignAncestry(inventory, [metadata(parent), ...ancestry], installationRoot)) {
    return null
  }
  const parentIdentity = parent.identity!
  const parentStarted = BigInt(parentIdentity.startedSeconds) * 1_000_000n + BigInt(parentIdentity.startedMicroseconds)
  const childStarted = BigInt(enumerated.startedSeconds) * 1_000_000n + BigInt(enumerated.startedMicroseconds)
  if (parentStarted > childStarted) {
    return null
  }
  return {
    process: inventory.gap(entry),
    terminalIdentity: metadata({ ...row, identity: enumerated }),
    firstTerminalPhase: 'anchor' as const,
    proof: 'anchor-enumeration-then-kernel-exit' as const,
    phases: ['anchor', 'closure1', 'closure2'],
    ancestry: [metadata(parent), ...ancestry],
    semantics: 'terminated-task-without-executable-or-rss; no-ownership-inference' as const,
  }
}

/** 明确终止的任务不再持有映像或 RSS；此证明不授予窗口、安装或进程所有权。 */
export function verifiedTerminalProcesses(inventory: NativeInventory, installationRoot: string): VerifiedTerminalProcess[] {
  const { frames, tracked, selectedSeen } = inventory
  if (frames.length !== DARWIN_INSPECTOR_PHASES.length || frames.some((frame, index) => frame.phase !== DARWIN_INSPECTOR_PHASES[index])) {
    return []
  }
  const proofs: VerifiedTerminalProcess[] = []
  const closure = frames[2]!
  const final = frames[3]!
  for (const [pid, entry] of tracked) {
    if (selectedSeen.has(pid) || entry.imageEvidenceConflict || entry.textImageEvidenceConflict
      || entry.causes.some(cause => !['identity-changed', 'zombie', 'kernel-identity-unverifiable', 'process-absent'].includes(cause.reason))) {
      continue
    }
    const row = entry.row
    const anchorExit = anchorEnumerationExit(inventory, installationRoot, entry)
    if (anchorExit) {
      proofs.push(anchorExit)
      continue
    }
    const liveExit = anchorLiveExit(inventory, installationRoot, entry)
    if (liveExit) {
      proofs.push(liveExit)
      continue
    }
    const enumerated = row.entry.enumeratedIdentity
    const parent = closure.rows.get(enumerated.parentPid)
    const parentIdentity = parent?.identity
    const finalParent = final.rows.get(enumerated.parentPid)
    if (entry.firstPhase === 'closure2' && !entry.changed
      && row.identity === null && row.finalIdentity === null && row.images === null
      && !row.entry.confirmation && hasNativeExitEvidence(row) && finalParent && finalParent.identity) {
      const parentSeconds = BigInt(finalParent.identity.startedSeconds)
      const childSeconds = BigInt(enumerated.startedSeconds)
      if (parentSeconds <= childSeconds && (parentSeconds !== childSeconds
        || BigInt(finalParent.identity.startedMicroseconds) <= BigInt(enumerated.startedMicroseconds))) {
        const ancestry = preparedForeignAncestry(inventory, final, finalParent.pid, installationRoot)
        if (ancestry) {
          // 最后一帧同一观察中的完整 ESRCH 证明已确认该外部短命进程退出。
          proofs.push({
            process: inventory.gap(entry),
            terminalIdentity: metadata({ ...row, identity: enumerated }),
            firstTerminalPhase: 'closure2',
            proof: 'post-anchor-enumeration-then-kernel-exit',
            phases: ['closure2'],
            ancestry: [metadata(finalParent), ...ancestry],
            semantics: 'terminated-task-without-executable-or-rss; no-ownership-inference',
          })
          continue
        }
      }
    }
    if (entry.firstPhase === 'closure1' && !entry.changed && !final.rows.has(pid)
      && row.identity === null && row.finalIdentity === null && row.images === null
      && !row.entry.confirmation && hasNativeExitEvidence(row) && parent && parentIdentity) {
      const parentSeconds = BigInt(parentIdentity.startedSeconds)
      const childSeconds = BigInt(enumerated.startedSeconds)
      if (parentSeconds > childSeconds || (parentSeconds === childSeconds
        && BigInt(parentIdentity.startedMicroseconds) > BigInt(enumerated.startedMicroseconds))) {
        continue
      }
      const ancestry = preparedForeignAncestry(inventory, closure, parent.pid, installationRoot)
      if (!ancestry || [metadata(parent), ...ancestry].some(identity => tracked.get(identity.pid)?.changed)) {
        continue
      }
      // 仅闭合帧枚举到的进程已由内核证实退出。父进程证据用于排除所选安装的后代。
      proofs.push({
        process: inventory.gap(entry),
        terminalIdentity: metadata({ ...row, identity: enumerated }),
        firstTerminalPhase: 'closure1',
        proof: 'post-anchor-enumeration-then-kernel-exit',
        phases: ['closure1', 'closure2'],
        ancestry: [metadata(parent), ...ancestry],
        semantics: 'terminated-task-without-executable-or-rss; no-ownership-inference',
      })
      continue
    }
    const firstIndex = frames.findIndex(frame => frame.rows.has(pid))
    const terminalIndex = frames.findIndex(frame => frame.rows.get(pid) && terminalRow(frame.rows.get(pid)!))
    if (firstIndex < 0 || terminalIndex < 0 || terminalIndex >= frames.length - 1) {
      continue
    }
    const first = frames[firstIndex]!.rows.get(pid)!
    const terminal = frames[terminalIndex]!.rows.get(pid)!
    const ancestry = new Map<number, ReturnType<typeof metadata>>()
    const liveBeforeTerminal = firstIndex !== terminalIndex
    let valid = true
    if (liveBeforeTerminal) {
      // 活体必须在唯一 RSS 锚点前后均完整证明为外部进程，未知活体消失仍是缺口。
      valid = firstIndex === 0 && terminalIndex >= 2 && first.imageSource === 'kernel-path' && first.images?.length === 1
      for (const frame of frames.slice(0, terminalIndex)) {
        let row = frame.rows.get(pid)
        if (!row) {
          valid = false
          break
        }
        const visited = new Set<number>()
        while (valid && row) {
          const initial = frames[0]!.rows.get(row.pid)
          if (!initial || visited.has(row.pid) || selectedSeen.has(row.pid) || row.identityChanged || row.imageChanged
            || !sameNativeIdentity(initial.identity, row.identity) || !sameNativeIdentity(row.identity, row.finalIdentity)
            || initial.identity?.uid !== row.identity?.uid || !completeNativeLiveRow(row) || row.images?.[0] !== initial.images?.[0]
            || nativeRelation(frame, row, installationRoot) !== 'foreign') {
            valid = false
            break
          }
          visited.add(row.pid)
          if (row.pid !== pid) {
            ancestry.set(row.pid, metadata(row))
          }
          row = row.identity!.parentPid <= 1 ? undefined : frame.rows.get(row.identity!.parentPid)
        }
      }
    }
    let absent = false
    for (const frame of frames.slice(terminalIndex)) {
      const row = frame.rows.get(pid)
      if (!row || hasNativeExitEvidence(row)) {
        absent = true
      }
      else if (absent || !terminalRow(row) || !sameInstance(first.identity, row.identity)) {
        valid = false
      }
    }
    if (valid) {
      proofs.push({
        process: inventory.gap(entry),
        terminalIdentity: metadata(terminal),
        firstTerminalPhase: frames[terminalIndex]!.phase,
        proof: liveBeforeTerminal ? 'anchor-proven-foreign-then-kernel-terminal' : 'only-kernel-terminal-identities-observed',
        phases: frames.slice(firstIndex).map(frame => frame.phase),
        ancestry: [...ancestry.values()],
        semantics: 'terminated-task-without-executable-or-rss; no-ownership-inference',
      })
    }
  }
  return proofs
}
