import type { DarwinProcessEntry, DarwinProcessFrame, DarwinProcessIdentity } from '../processInventory/darwinInspector/types'
import type { ProcessIdentityMetadata, ProcessInventoryLocation } from '../types'
import path from 'node:path'
import { sameDarwinIdentity } from '../processInventory/darwinInspector/protocol'

export type NativePhase = DarwinProcessFrame['phase']

export function insideInstallation(root: string, executable: string) {
  const relative = path.relative(root, executable)
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`))
}

export interface NativeRow {
  pid: number
  identity: DarwinProcessIdentity | null
  finalIdentity: DarwinProcessIdentity | null
  rssBytes: number | null
  images: string[] | null
  imageSource: 'kernel-path' | 'text-images' | 'not-verified'
  entry: DarwinProcessEntry
  identityChanged: boolean
  changedIdentity: DarwinProcessIdentity | null
  enumerationIdentityChange: { from: DarwinProcessIdentity, to: DarwinProcessIdentity, position: 'before' | 'task' | 'after' } | null
  imageChanged: boolean
}

export interface NativeFrame {
  phase: NativePhase
  rows: Map<number, NativeRow>
  wire: DarwinProcessFrame
}

/** 普通调度状态可变化；精确启动身份、父进程和终止状态不能变化。 */
export function sameNativeIdentity(first: DarwinProcessIdentity | null, second: DarwinProcessIdentity | null) {
  return first !== null && second !== null && first.pid === second.pid && first.parentPid === second.parentPid
    && first.startedSeconds === second.startedSeconds && first.startedMicroseconds === second.startedMicroseconds
    && first.zombie === second.zombie
}

function nativeTicks(value: string | null | undefined): bigint | null {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d*)$/.test(value)) {
    return null
  }
  const ticks = BigInt(value)
  return ticks <= 18446744073709551615n ? ticks : null
}

function hasRusageExitEvidence(row: NativeRow) {
  const { absolute, before, after, pathBefore, pathAfter, task, enumeratedIdentity, gaps } = row.entry
  const firstIdentity = before.identity
  const lastIdentity = after.identity
  const expectedGaps = ['image-before-unavailable', 'image-after-unavailable', 'rss-unavailable'] as const
  if (!absolute || absolute.clockDomain !== 'mach-absolute-ticks' || row.identityChanged || row.imageChanged
    || !firstIdentity || !lastIdentity || firstIdentity.zombie
    || ![before, after].every(read => read.result === 0 && read.length > 0 && read.errno === 0)
    || !sameDarwinIdentity(enumeratedIdentity, firstIdentity) || !sameDarwinIdentity(firstIdentity, lastIdentity)
    || ![pathBefore, pathAfter].every(read => read.count === 0 && read.errno === 3 && read.executable === null)
    || task.count !== 0 || task.errno !== 3 || task.identity !== null || task.rssBytes !== null
    || gaps.length !== expectedGaps.length || expectedGaps.some(gap => !gaps.includes(gap))) {
    return false
  }

  const processStart = nativeTicks(absolute.startedAtTicks)
  const processEnd = nativeTicks(absolute.endedAtTicks)
  const observations = [absolute.birthBefore, absolute.birthAfter]
  const intervals = observations.map(read => [nativeTicks(read.startedAtTicks), nativeTicks(read.endedAtTicks)] as const)
  const births = observations.map(read => nativeTicks(read.birthTicks))
  const exits = observations.map(read => nativeTicks(read.exitTicks))
  const [firstStart, firstEnd] = intervals[0]!
  const [lastStart, lastEnd] = intervals[1]!
  const birth = births[0]
  const exit = exits[0]

  return observations.every(read => read.result === 0 && read.errno === 0)
    && processStart !== null && processEnd !== null && processStart <= processEnd
    && firstStart !== null && firstEnd !== null && lastStart !== null && lastEnd !== null
    && processStart <= firstStart && firstStart <= firstEnd && firstEnd <= lastStart && lastStart <= lastEnd && lastEnd <= processEnd
    && birth !== null && birth > 0n && births.every(value => value === birth)
    && exit !== null && exit > birth && exits.every(value => value === exit)
    && exit <= firstEnd && exit <= lastEnd
}

function hasRusageExitAfterLiveIdentity(row: NativeRow) {
  const { absolute, before, after, pathBefore, pathAfter, task, enumeratedIdentity, gaps } = row.entry
  const identity = before.identity
  const expectedGaps = ['identity-after-unavailable', 'image-before-unavailable', 'image-after-unavailable', 'rss-unavailable'] as const
  if (!absolute || absolute.clockDomain !== 'mach-absolute-ticks' || row.identityChanged || row.imageChanged
    || !identity || identity.zombie || before.result !== 0 || before.length === 0 || before.errno !== 0
    || after.identity !== null || !((after.result === 0 && after.length === 0 && after.errno === 0) || (after.result === -1 && after.errno === 3))
    || !sameDarwinIdentity(enumeratedIdentity, identity)
    || ![pathBefore, pathAfter].every(read => read.count === 0 && read.errno === 3 && read.executable === null)
    || task.count !== 0 || task.errno !== 3 || task.identity !== null || task.rssBytes !== null
    || gaps.length !== expectedGaps.length || expectedGaps.some(gap => !gaps.includes(gap))) {
    return false
  }

  const processStart = nativeTicks(absolute.startedAtTicks)
  const processEnd = nativeTicks(absolute.endedAtTicks)
  const observations = [absolute.birthBefore, absolute.birthAfter]
  const intervals = observations.map(read => [nativeTicks(read.startedAtTicks), nativeTicks(read.endedAtTicks)] as const)
  const births = observations.map(read => nativeTicks(read.birthTicks))
  const exits = observations.map(read => nativeTicks(read.exitTicks))
  const [firstStart, firstEnd] = intervals[0]!
  const [lastStart, lastEnd] = intervals[1]!
  const birth = births[0]
  const exit = exits[0]

  return observations.every(read => read.result === 0 && read.errno === 0)
    && processStart !== null && processEnd !== null && processStart <= processEnd
    && firstStart !== null && firstEnd !== null && lastStart !== null && lastEnd !== null
    && processStart <= firstStart && firstStart <= firstEnd && firstEnd <= lastStart && lastStart <= lastEnd && lastEnd <= processEnd
    && birth !== null && birth > 0n && births.every(value => value === birth)
    && exit !== null && exit > birth && exits.every(value => value === exit)
    && exit <= firstEnd && exit <= lastEnd
}

export function hasNativeExitAfterLiveIdentity(row: NativeRow) {
  return row.entry.before.identity !== null && row.entry.after.identity === null && hasRusageExitAfterLiveIdentity(row)
}

/** PID 枚举后已退出必须由全部相邻查询共同证明，权限失败或部分成功不能冒充退出。 */
export function hasNativeExitEvidence(row: NativeRow) {
  const { before, after, pathBefore, pathAfter, task } = row.entry
  const absentIdentity = (read: typeof before) => read.identity === null
    && ((read.result === 0 && read.length === 0 && read.errno === 0) || (read.result === -1 && read.errno === 3))
  const absentReads = absentIdentity(before) && absentIdentity(after)
    && [pathBefore, pathAfter].every(read => read.count === 0 && read.errno === 3 && read.executable === null)
    && task.count === 0 && task.errno === 3 && task.identity === null && task.rssBytes === null
  return absentReads || hasRusageExitEvidence(row) || hasNativeExitAfterLiveIdentity(row)
}

/** 活体证据必须来自完整原生调用，路径文本或部分成功不能替代。 */
export function completeNativeLiveRow(row: NativeRow) {
  const { before, after, pathBefore, pathAfter, task } = row.entry
  return [before, after].every(read => read.result === 0 && read.length > 0 && read.errno === 0)
    && [pathBefore, pathAfter].every(read => read.count > 0 && read.errno === 0)
    && task.count > 0 && task.errno === 0 && row.rssBytes !== null
    && sameNativeIdentity(before.identity!, task.identity!) && sameDarwinIdentity(before.identity!, after.identity!)
    && row.imageSource === 'kernel-path' && row.images?.length === 1 && row.entry.gaps.length === 0
}

export function validNativeImage(image: string | null): image is string {
  return typeof image === 'string' && path.isAbsolute(image) && !/[\r\n\0]/.test(image)
}

export function metadata(row: NativeRow): ProcessIdentityMetadata {
  const identity = row.identity
  return {
    pid: row.pid,
    parentPid: identity?.parentPid ?? 0,
    started: identity ? `${identity.startedSeconds}.${identity.startedMicroseconds.padStart(6, '0')}` : 'unverified',
    zombie: identity?.zombie ?? false,
    startedSeconds: identity?.startedSeconds ?? null,
    startedMicroseconds: identity?.startedMicroseconds ?? null,
    status: identity?.status ?? null,
  }
}

export function nativeLocation(phase: NativePhase): ProcessInventoryLocation {
  return { round: phase === 'closure2' ? 3 : phase === 'closure1' ? 2 : 1, phase }
}

/** 映像与 RSS 绑定同一进程代际；外来归属另行验证凭据连续性。 */
export function normalizeNativeFrame(wire: DarwinProcessFrame): NativeFrame {
  const rows = new Map<number, NativeRow>()
  for (const entry of wire.rows) {
    const before = entry.before.identity
    const positions = ['before', 'task', 'after'] as const
    const changedPosition = positions.find(position => entry[position].identity !== null && (position === 'task'
      ? !sameNativeIdentity(entry.enumeratedIdentity, entry[position].identity)
      : !sameDarwinIdentity(entry.enumeratedIdentity, entry[position].identity)))
    const enumerationIdentityChange = changedPosition
      ? { from: entry.enumeratedIdentity, to: entry[changedPosition].identity!, position: changedPosition }
      : null
    const after = entry.after.identity
    const canonical = before ?? after
    const stable = sameNativeIdentity(before, after) && before?.zombie === false
    const firstPath = entry.pathBefore.executable
    const secondPath = entry.pathAfter.executable
    const imageChanged = validNativeImage(firstPath) && validNativeImage(secondPath) && firstPath !== secondPath
    const taskStable = sameNativeIdentity(before, entry.task.identity)
    const changedIdentity = canonical === null ? null : [entry.task.identity, before, after].find(identity => identity !== null && !sameNativeIdentity(canonical, identity)) ?? null
    const rss = entry.task.rssBytes === null ? null : Number(entry.task.rssBytes)
    rows.set(entry.pid, {
      pid: entry.pid,
      identity: canonical,
      finalIdentity: after,
      rssBytes: stable && taskStable && rss !== null && Number.isSafeInteger(rss) && rss >= 0 ? rss : null,
      images: stable && validNativeImage(firstPath) && firstPath === secondPath ? [firstPath] : null,
      imageSource: stable && validNativeImage(firstPath) && firstPath === secondPath ? 'kernel-path' : 'not-verified',
      entry,
      identityChanged: changedIdentity !== null,
      changedIdentity,
      enumerationIdentityChange,
      imageChanged,
    })
  }
  const owned = rows.get(wire.ownedHelper.pid)
  if (!owned || owned.identityChanged || owned.imageChanged || !sameDarwinIdentity(owned.identity!, wire.ownedHelper.identity)
    || !sameDarwinIdentity(owned.finalIdentity!, wire.ownedHelper.identity)
    || !sameDarwinIdentity(owned.entry.enumeratedIdentity, wire.ownedHelper.identity) || !sameNativeIdentity(owned.entry.task.identity!, wire.ownedHelper.identity)
    || owned.entry.pathBefore.executable !== wire.ownedHelper.executable || owned.entry.pathAfter.executable !== wire.ownedHelper.executable) {
    throw new Error('Resource sampling cannot verify its exact owned native inspector.')
  }
  rows.delete(wire.ownedHelper.pid)
  return { phase: wire.phase, rows, wire }
}
