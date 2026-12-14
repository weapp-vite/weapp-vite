import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { PNG } from 'pngjs'
import { it, onTestFinished, vi } from 'vitest'
import { createNativeScreenshotWriter } from './nativeScreenshots.mjs'

async function sandbox(base = tmpdir()) {
  const folder = await mkdtemp(path.join(base, 'wevu-screenshot-test-'))
  onTestFinished(() => rm(folder, { force: true, recursive: true }))
  return folder
}

function pixel(red) {
  return PNG.sync.write({ width: 1, height: 1, data: Buffer.from([red, 0, 0, 255]) })
}

it('publishes a screenshot from a directory spelled beneath the system temporary root', async () => {
  const folder = await sandbox()
  const write = await createNativeScreenshotWriter(folder)
  const frame = pixel(255)
  await write('game.png', () => frame)
  const canonical = await realpath(folder)
  assert.deepEqual(await readFile(path.join(canonical, 'game.png')), frame)
  assert.deepEqual(await readdir(canonical), ['game.png'])
})

it.runIf(process.platform === 'darwin')('accepts a system temp alias when TMPDIR already uses the canonical spelling', async () => {
  const folder = await sandbox('/tmp')
  vi.stubEnv('TMPDIR', await realpath('/tmp'))
  onTestFinished(() => vi.unstubAllEnvs())
  const write = await createNativeScreenshotWriter(folder)
  const frame = pixel(128)
  await write('game.png', () => frame)
  assert.deepEqual(await readFile(path.join(folder, 'game.png')), frame)
})

it('does not write into a linked directory or descend through an unrelated alias', async () => {
  const folder = await sandbox(await realpath(tmpdir()))
  const actual = path.join(folder, 'actual')
  const link = path.join(folder, 'alias')
  await mkdir(path.join(actual, 'child'), { recursive: true })
  await symlink(actual, link, 'dir')
  await assert.rejects(createNativeScreenshotWriter(link), /not a link/)
  await assert.rejects(createNativeScreenshotWriter(path.join(link, 'child')), /require a real path/)
  assert.deepEqual(await readdir(path.join(actual, 'child')), [])
})

it('rejects a destination link or directory without invoking capture', async () => {
  const folder = await sandbox()
  const write = await createNativeScreenshotWriter(folder)
  const original = path.join(folder, 'previous.png')
  const previous = pixel(16)
  await writeFile(original, previous)
  await symlink(original, path.join(folder, 'linked.png'))
  await mkdir(path.join(folder, 'dir.png'))
  let captured = false
  for (const file of ['linked.png', 'dir.png']) {
    await assert.rejects(write(file, () => {
      captured = true
    }), /non-regular native screenshot/)
  }
  assert.equal(captured, false)
  assert.deepEqual(await readFile(original), previous)
})

it('keeps prior evidence for a failed, empty or truncated capture and allows a complete replacement', async () => {
  const folder = await sandbox()
  const write = await createNativeScreenshotWriter(folder)
  const name = 'game.png'
  const previous = pixel(32)
  const replacement = pixel(64)
  await write(name, () => previous)
  await assert.rejects(write(name, async () => {
    throw new Error('capture stopped')
  }), /capture stopped/)
  for (const bytes of [Buffer.alloc(0), replacement.subarray(0, -9)]) {
    await assert.rejects(write(name, () => bytes), /complete PNG/)
    assert.deepEqual(await readFile(path.join(folder, name)), previous)
  }
  assert.deepEqual(await readdir(folder), [name])
  await write(name, () => replacement)
  assert.deepEqual(await readFile(path.join(folder, name)), replacement)
})
