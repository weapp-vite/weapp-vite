import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { setImmediate } from 'node:timers/promises'
import path from 'pathe'
import { beforeEach, expect, it, vi } from 'vitest'
import { captureSnapshotInputs, validateSnapshotInputs } from './snapshotInputs'

const filesystem = vi.hoisted(() => ({
  createReadStream: vi.fn(),
  lstat: vi.fn(),
  readdir: vi.fn(),
  readFile: vi.fn(),
  realpath: vi.fn(),
}))

vi.mock('node:fs', () => ({ createReadStream: filesystem.createReadStream }))
vi.mock('node:fs/promises', () => filesystem)

const root = path.join(tmpdir(), `snapshot-input-concurrency-${randomUUID()}`)
const source = path.join(root, 'index.js')
const scope = { roots: [root], files: [source], excluded: [] }

beforeEach(() => {
  vi.resetAllMocks()
  filesystem.realpath.mockImplementation(async file => file)
  filesystem.lstat.mockImplementation(async file => ({
    isDirectory: () => file === root,
    isSymbolicLink: () => false,
  }))
  filesystem.readdir.mockResolvedValue(['index.js'])
  filesystem.readFile.mockResolvedValue(Buffer.from('before'))
})

it('shares the four slots across streams and buffered reads and drains after missing stream inputs', async () => {
  const threshold = 12 * 1024 * 1024
  const buffered = path.join(root, 'buffered')
  const alias = path.join(root, 'alias')
  const target = path.join(root, 'asset')
  const files = [buffered, ...['a', 'b', 'c', 'd'].map(name => path.join(root, name)), alias]
  filesystem.realpath.mockImplementation(async file => file === alias ? target : file)
  filesystem.lstat.mockImplementation(async file => ({
    size: file === alias || file === buffered ? threshold - 1 : threshold,
    isDirectory: () => false,
    isSymbolicLink: () => file === alias,
  }))
  const release = Promise.withResolvers<void>()
  filesystem.readFile.mockImplementation(async () => {
    await release.promise
    return Buffer.from('buffered')
  })
  filesystem.createReadStream.mockImplementation(async function* (file) {
    await release.promise
    if (file !== alias) {
      throw Object.assign(new Error('removed'), { code: 'ENOENT' })
    }
    yield Buffer.from('target')
  })
  const capture = captureSnapshotInputs({ roots: [], files, excluded: [] })
  await setImmediate()
  const initialStreams = filesystem.createReadStream.mock.calls.length
  release.resolve()
  const inputs = await capture
  expect(initialStreams).toBe(3)
  expect(filesystem.readFile.mock.calls).toEqual([[buffered]])
  expect(filesystem.createReadStream).toHaveBeenCalledWith(alias, { highWaterMark: 512 * 1024 })
  expect(inputs.versions.get(alias)).toBe(inputs.versions.get(target))
  for (const file of files.slice(1, -1)) {
    expect(inputs.versions.get(file)).toBe('missing')
  }
})

it('rejects a partial stream on I/O error and releases slots for queued reads', async () => {
  const files = Array.from({ length: 5 }, (_, i) => path.join(root, `${i}`))
  filesystem.lstat.mockResolvedValue({ size: 12 * 1024 * 1024, isDirectory: () => false, isSymbolicLink: () => false })
  const single = { roots: [], files: [files[0]!], excluded: [] }
  filesystem.createReadStream.mockImplementationOnce(async function* () {
    yield Buffer.from('partial')
  })
  const previous = await captureSnapshotInputs(single)
  const failure = Object.assign(new Error('interrupted'), { code: 'EIO' })
  filesystem.createReadStream.mockImplementation(async function* () {
    yield Buffer.from('partial')
    throw failure
  })
  // 即使已读取的前缀恰好等于上一版全部内容，也不能复用中途失败的流。
  expect(await validateSnapshotInputs(previous)).toBe(false)
  filesystem.createReadStream.mockClear()
  await expect(captureSnapshotInputs({ roots: [], files, excluded: [] })).rejects.toBe(failure)
  await setImmediate()
  expect(filesystem.createReadStream).toHaveBeenCalledTimes(files.length)
})

it('bounds large reads per capture, including symlink targets, without blocking smaller inputs', async () => {
  const threshold = 128 * 1024
  const small = path.join(root, 'small')
  const alias = path.join(root, 'alias')
  const target = path.join(root, 'target')
  const files = [alias, ...Array.from({ length: 5 }, (_, i) => path.join(root, `${i}`)), small]
  filesystem.realpath.mockImplementation(async file => file === alias ? target : file)
  filesystem.lstat.mockImplementation(async file => ({
    size: file === alias || file === small ? threshold - 1 : threshold,
    isDirectory: () => false,
    isSymbolicLink: () => file === alias,
  }))
  const release = Promise.withResolvers<void>()
  const started: string[] = []
  filesystem.readFile.mockImplementation(async (file) => {
    started.push(file)
    if (file !== small) {
      await release.promise
    }
    return Buffer.from(file)
  })
  const captures = Promise.all(Array.from({ length: 2 }, () => captureSnapshotInputs({ roots: [], files, excluded: [] })))
  await setImmediate()
  const initial = started.slice()
  release.resolve()
  const results = await captures
  expect(initial.filter(file => file !== small)).toHaveLength(8)
  expect(initial.filter(file => file === small)).toHaveLength(2)
  for (const inputs of results) {
    expect(inputs.versions.get(alias)).toBe(inputs.versions.get(target))
    expect(files.every(file => inputs.versions.has(file))).toBe(true)
  }
})

it('continues queued large reads when initial inputs disappear during capture', async () => {
  const files = Array.from({ length: 6 }, (_, i) => path.join(root, `${i}`))
  filesystem.lstat.mockResolvedValue({ size: 128 * 1024, isDirectory: () => false, isSymbolicLink: () => false })
  filesystem.readFile.mockImplementation(async (file) => {
    if (file !== files.at(-1)) {
      throw Object.assign(new Error('removed'), { code: 'ENOENT' })
    }
    return Buffer.from('remaining')
  })
  const inputs = await captureSnapshotInputs({ roots: [], files, excluded: [] })
  for (const file of files.slice(0, -1)) {
    expect(inputs.versions.get(file)).toBe('missing')
  }
  expect(inputs.versions.get(files.at(-1)!)).toMatch(/^[a-f0-9]{64}$/)
})

it('shares an in-flight file visit between a source root and explicit dependencies', async () => {
  const reading = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  filesystem.readdir.mockImplementation(async () => {
    reading.resolve()
    await release.promise
    return ['index.js']
  })
  filesystem.readFile.mockImplementation(async () => {
    return Buffer.from('before')
  })
  const capture = captureSnapshotInputs(scope)
  await reading.promise
  // 目录清单允许显式声明等待根遍历；推进一轮事件循环，确认重叠路径仍只读取一次。
  await setImmediate()
  release.resolve()
  const inputs = await capture

  expect(filesystem.readFile).toHaveBeenCalledOnce()
  expect(filesystem.lstat.mock.calls.filter(([file]) => file === source)).toHaveLength(1)
  expect(inputs.versions.has(source)).toBe(true)
  expect(inputs.versions.get(root)).toBe('directory:["index.js"]')
})

it('shares file content through aliases only within one capture', async () => {
  const alias = path.join(root, 'alias.js')
  filesystem.realpath.mockImplementation(async file => file === alias ? source : file)
  filesystem.lstat.mockImplementation(async file => ({
    isDirectory: () => false,
    isSymbolicLink: () => file === alias,
  }))
  const aliasScope = { roots: [], files: [source, alias], excluded: [] }
  const initial = await captureSnapshotInputs(aliasScope)
  expect(filesystem.readFile).toHaveBeenCalledOnce()
  expect(initial.versions.get(alias)).toBe(initial.versions.get(source))

  filesystem.readFile.mockResolvedValue(Buffer.from('after'))
  const updated = await captureSnapshotInputs(aliasScope)
  expect(filesystem.readFile).toHaveBeenCalledTimes(2)
  expect(updated.versions.get(alias)).toBe(updated.versions.get(source))
  expect(updated.versions.get(source)).not.toBe(initial.versions.get(source))
})

it('releases failed reads so the next capture can observe repaired inputs', async () => {
  const alias = path.join(root, 'alias.js')
  filesystem.realpath.mockImplementation(async file => file === alias ? source : file)
  filesystem.lstat.mockImplementation(async file => ({
    size: 128 * 1024,
    isDirectory: () => false,
    isSymbolicLink: () => file === alias,
  }))
  const failure = Object.assign(new Error('input read failed'), { code: 'EIO' })
  const aliasScope = { roots: [], files: [source, alias], excluded: [] }
  filesystem.readFile.mockRejectedValue(failure)
  await expect(captureSnapshotInputs(aliasScope)).rejects.toBe(failure)
  // 失败采集的其余并行分支也必须完成，不能把它们算到下一次读取。
  await setImmediate()
  expect(filesystem.readFile).toHaveBeenCalledOnce()

  filesystem.readFile.mockResolvedValue(Buffer.from('repaired'))
  const repaired = await captureSnapshotInputs(aliasScope)
  expect(filesystem.readFile).toHaveBeenCalledTimes(2)
  expect(repaired.versions.get(alias)).toBe(repaired.versions.get(source))
})

it('keeps recursive directory cycles finite while explicit dependencies overlap', async () => {
  const loop = path.join(root, 'loop')
  filesystem.realpath.mockImplementation(async file => file === loop ? root : file)
  filesystem.lstat.mockImplementation(async file => ({
    isDirectory: () => file === root,
    isSymbolicLink: () => file === loop,
  }))
  filesystem.readdir.mockResolvedValue(['index.js', 'loop'])
  const inputs = await captureSnapshotInputs(scope)

  expect(inputs.versions.get(loop)).toBe(`cycle:${root}`)
  expect(inputs.versions.get(root)).toBe('directory:["index.js","loop"]')
  expect(filesystem.readdir).toHaveBeenCalledOnce()
  expect(filesystem.readFile).toHaveBeenCalledOnce()
})
