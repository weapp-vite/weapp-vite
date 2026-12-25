import type { ProcessIdentityMetadata, VerifiedTerminalProcess } from '../types'
import type { NativeInventory, TrackedNativeProcess } from './closure'
import { DARWIN_INSPECTOR_PHASES } from '../processInventory/darwinInspector/types'
import { preparedForeignAncestry } from './anchorExits'
import { nativeRelation } from './closure'
import { enumerationExit } from './enumerationExits'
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

/** 明确终止的任务不再持有映像或 RSS；此证明不授予窗口、安装或进程所有权。 */
export function verifiedTerminalProcesses(inventory: NativeInventory, installationRoot: string): VerifiedTerminalProcess[] {
  const { frames, tracked, selectedSeen } = inventory
  if (frames.length !== DARWIN_INSPECTOR_PHASES.length || frames.some((frame, index) => frame.phase !== DARWIN_INSPECTOR_PHASES[index])) {
    return []
  }
  const proofs: VerifiedTerminalProcess[] = []
  for (const [pid, entry] of tracked) {
    if (selectedSeen.has(pid) || entry.imageEvidenceConflict || entry.textImageEvidenceConflict
      || entry.causes.some(cause => !['identity-changed', 'zombie', 'kernel-identity-unverifiable', 'process-absent'].includes(cause.reason))) {
      continue
    }
    const exit = enumerationExit(inventory, installationRoot, entry) ?? anchorLiveExit(inventory, installationRoot, entry)
    if (exit) {
      proofs.push(exit)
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
