import type { DarwinProcessIdentity } from '../processInventory/darwinInspector/types'
import type { ProcessIdentityMetadata, VerifiedTerminalProcess } from '../types'
import type { NativeInventory, TrackedNativeProcess } from './closure'
import type { NativeFrame, NativeRow } from './model'
import { completePreparedForeignRow } from './anchorExits'
import { nativeRelation } from './closure'
import { hasNativeExitEvidence, metadata } from './model'
import { sameCredentials } from './postAnchorBirth'

function startedAt(identity: DarwinProcessIdentity) {
  return BigInt(identity.startedSeconds) * 1_000_000n + BigInt(identity.startedMicroseconds)
}

/** 同帧退出要求枚举后全部查询为 ESRCH，或两次身份和内核出生、退出时间均一致。 */
function exitedInFrame(inventory: NativeInventory, frame: NativeFrame, row: NativeRow) {
  const entry = inventory.tracked.get(row.pid)!
  const { before, after, enumeratedIdentity, confirmation } = row.entry
  return entry.firstPhase === frame.phase && !entry.changed && !entry.imageEvidenceConflict && !entry.textImageEvidenceConflict
    && !inventory.selectedSeen.has(row.pid) && !inventory.changes.has(row.pid)
    && entry.causes.every(cause => ['kernel-identity-unverifiable', 'process-absent'].includes(cause.reason))
    && row.images === null && !confirmation && (before.identity === null) === (after.identity === null)
    && enumeratedIdentity.pid === row.pid && enumeratedIdentity.parentPid > 1
    && (frame.phase !== 'anchor' || !enumeratedIdentity.zombie)
    && hasNativeExitEvidence(row)
    && inventory.frames.every(value => value.wire.enumeration.complete
      && value.wire.enumeration.pids.includes(row.pid) === (value === frame)
      && value.rows.has(row.pid) === (value === frame))
}

/** 已有祖先须四帧稳定，新生祖先允许连续消失，不得跳过身份、凭据或映像漂移。 */
function stableForeignParent(inventory: NativeInventory, parent: NativeRow, installationRoot: string) {
  const { pid } = parent
  const entry = inventory.tracked.get(pid)!
  if (inventory.selectedSeen.has(pid) || inventory.changes.has(pid) || entry.changed || entry.closureIdentityUnverifiable
    || entry.imageEvidenceConflict || entry.textImageEvidenceConflict || entry.causes.some(cause => cause.reason !== 'process-absent')) {
    return false
  }
  return inventory.frames.every((frame) => {
    const row = frame.rows.get(pid)
    if (frame.wire.enumeration.pids.includes(pid) !== Boolean(row)) {
      return false
    }
    if (!row) {
      return entry.firstPhase !== 'prepare'
    }
    return !row.entry.confirmation && completePreparedForeignRow(row)
      && sameCredentials(parent.identity, row.identity) && sameCredentials(row.identity, row.finalIdentity)
      && parent.images?.[0] === row.images?.[0] && nativeRelation(frame, row, installationRoot) === 'foreign'
  })
}

/** 从当帧枚举独立回溯每代短命进程，必须最终接上完整外部活体父链，不能借用别的候选结论。 */
export function enumerationExit(inventory: NativeInventory, installationRoot: string, entry: TrackedNativeProcess): VerifiedTerminalProcess | null {
  const { firstPhase, row } = entry
  const index = inventory.frames.findIndex(frame => frame.phase === firstPhase)
  const frame = inventory.frames[index]
  if (!frame || index < 1 || !exitedInFrame(inventory, frame, row)) {
    return null
  }
  const ancestry: ProcessIdentityMetadata[] = []
  const visited = new Set([row.pid])
  let child = row.entry.enumeratedIdentity
  let live = false
  while (child.parentPid > 1) {
    const parent = frame.rows.get(child.parentPid)
    if (!parent || visited.has(parent.pid)) {
      return null
    }
    const identity = parent.entry.enumeratedIdentity
    if (identity.pid !== parent.pid || identity.zombie || startedAt(identity) > startedAt(child)) {
      return null
    }
    if (stableForeignParent(inventory, parent, installationRoot)) {
      live = true
    }
    else if (live || !exitedInFrame(inventory, frame, parent)) {
      return null
    }
    visited.add(parent.pid)
    ancestry.push(metadata({ ...parent, identity }))
    child = identity
  }
  if (!live) {
    return null
  }
  return {
    process: inventory.gap(entry),
    terminalIdentity: metadata({ ...row, identity: row.entry.enumeratedIdentity }),
    firstTerminalPhase: firstPhase,
    proof: firstPhase !== 'anchor'
      ? 'post-anchor-enumeration-then-kernel-exit'
      : row.identity ? 'anchor-rusage-then-kernel-exit' : 'anchor-enumeration-then-kernel-exit',
    phases: inventory.frames.slice(index).map(value => value.phase),
    ancestry,
    semantics: 'terminated-task-without-executable-or-rss; no-ownership-inference',
  }
}
