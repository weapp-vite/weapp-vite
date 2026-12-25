import type { VerifiedForeignImageTransition } from '../types'
import type { NativeInventory, TrackedNativeProcess } from './closure'
import type { ForeignBracketProver } from './foreignBrackets'
import { imageEvidence } from './evidence'
import { createForeignBracketProver } from './foreignBrackets'
import { completeForeignProofFrames, foreignAncestry, foreignPaths } from './foreignProof'
import { completeNativeLiveRow } from './model'
import { absoluteTicks, absoluteWithin, postAnchorBirth, sameCredentials } from './postAnchorBirth'

/** 只证明锚点和首个闭合帧的两个外部映像，末帧缺席不能证明内核退出。 */
function transientForeignTransition(inventory: NativeInventory, installationRoot: string, entry: TrackedNativeProcess): VerifiedForeignImageTransition | null {
  const { frames, selectedSeen, changes } = inventory
  const { pid } = entry.row
  if (entry.firstPhase !== 'anchor' || !entry.absent || entry.imageEvidenceConflict || entry.textImageEvidenceConflict
    || entry.closureIdentityUnverifiable || selectedSeen.has(pid) || changes.has(pid)
    || entry.causes.some(cause => !['image-changed', 'process-absent'].includes(cause.reason))
    || !completeForeignProofFrames(inventory) || frames.some((frame, index) => {
    const present = index === 1 || index === 2
    return !frame.wire.enumeration.complete || frame.rows.has(pid) !== present || frame.wire.enumeration.pids.includes(pid) !== present
  })) {
    return null
  }
  const first = frames[1]!.rows.get(pid)!
  const next = frames[2]!.rows.get(pid)!
  const boundary = absoluteTicks(frames[0]!.wire.absolute?.endedAtTicks)
  if (boundary === null || !first.identity || first.identity.parentPid <= 1 || first.images?.[0] === next.images?.[0]) {
    return null
  }
  let birth: bigint | undefined
  for (const frame of frames.slice(1, 3)) {
    const row = frame.rows.get(pid)!
    const { absolute, confirmation, enumeratedIdentity } = row.entry
    const value = postAnchorBirth(absolute, boundary, birth)
    const start = absoluteTicks(absolute?.startedAtTicks)
    if (confirmation || !completeNativeLiveRow(row) || !foreignPaths(row.entry, installationRoot)
      || !sameCredentials(first.identity, row.identity) || !sameCredentials(row.identity, enumeratedIdentity)
      || value === null || start === null || value > start || !absoluteWithin(absolute, frame.wire.absolute)) {
      return null
    }
    birth = value
  }
  const ancestry = foreignAncestry(inventory, installationRoot, first.identity.parentPid, 1, new Set([pid]), true)
  if (!ancestry) {
    return null
  }
  return {
    process: inventory.gap(entry),
    from: { phase: 'anchor', image: imageEvidence(first.images![0]!, installationRoot) },
    to: { phase: 'closure1', image: imageEvidence(next.images![0]!, installationRoot) },
    ancestry,
    proof: 'anchor-foreign-transition-before-final-absence',
    phases: ['anchor', 'closure1'],
  }
}

/** 从共用的旧模式证明投影实际映像转换，保留跨帧凭据变化的原契约。 */
export function verifiedForeignImageTransitions(inventory: NativeInventory, installationRoot: string, prove: ForeignBracketProver = createForeignBracketProver(inventory, installationRoot)): VerifiedForeignImageTransition[] {
  const { frames, tracked } = inventory
  const transitions: VerifiedForeignImageTransition[] = []
  for (const [pid, entry] of tracked) {
    if (!entry.changed || !entry.causes.some(cause => cause.reason === 'image-changed')) {
      continue
    }
    if (entry.absent) {
      const transition = transientForeignTransition(inventory, installationRoot, entry)
      if (transition) {
        transitions.push(transition)
      }
      continue
    }
    const proof = prove(pid, 'image-transition')
    if (!proof) {
      continue
    }
    const { firstIndex, ancestry, rows } = proof
    for (let index = 1; index < rows.length; index++) {
      const previous = rows[index - 1]!.images![0]!
      const current = rows[index]!.images![0]!
      if (previous !== current) {
        transitions.push({
          process: inventory.gap(entry),
          from: { phase: frames[firstIndex + index - 1]!.phase, image: imageEvidence(previous, installationRoot) },
          to: { phase: frames[firstIndex + index]!.phase, image: imageEvidence(current, installationRoot) },
          ancestry,
          proof: firstIndex === 0 ? 'four-complete-native-foreign-frames' : 'complete-native-foreign-frames-since-first-observation',
          phases: frames.slice(firstIndex).map(frame => frame.phase),
        })
      }
    }
  }
  return transitions
}
