import type { MiniGameStorage } from './gameSave'
import { describe, expect, it, vi } from 'vitest'
import { createGameSaveFactory } from './gameSave'

function storageFixture() {
  const values = new Map<string, unknown>()
  const storage: MiniGameStorage = {
    get: key => values.get(key),
    set: (key, value) => values.set(key, value),
    remove: key => values.delete(key),
  }
  return { values, storage }
}

function readScore(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

describe('mini-game saves', () => {
  it('decodes an old version, writes an app-defined format, and only removes the requested key', () => {
    const { values, storage } = storageFixture()
    const options = {
      decode(value: unknown) {
        if (typeof value === 'object' && value && 'score' in value) {
          return readScore(value.score)
        }
        return readScore(value)
      },
      encode: (score: number) => ({ version: 2, score }),
    }
    values.set('best', 40)
    values.set('settings', { audio: false })
    const record = createGameSaveFactory(() => storage)('best', options)
    expect(record.read()).toBe(40)
    expect(values.get('best')).toBe(40)
    expect(record.write(0)).toBe(true)
    expect(values.get('best')).toEqual({ version: 2, score: 0 })
    const reopened = createGameSaveFactory(() => storage)('best', options)
    expect(reopened.read()).toBe(0)
    expect(reopened.remove()).toBe(true)
    expect(record.read()).toBeUndefined()
    expect(values.get('settings')).toEqual({ audio: false })
  })

  it('does not overwrite malformed data on read or synthesize a persisted fallback', () => {
    const { values, storage } = storageFixture()
    values.set('best', { score: 'forty' })
    const record = createGameSaveFactory(() => storage)('best', { decode: readScore })
    expect(record.read()).toBeUndefined()
    expect(values.get('best')).toEqual({ score: 'forty' })
  })

  it('distinguishes unavailable, quota and delete failures without losing the original error', () => {
    const { storage } = storageFixture()
    const denied = new Error('quota exceeded')
    const readonly = new Error('read-only')
    storage.set = () => {
      throw denied
    }
    storage.remove = () => {
      throw readonly
    }
    const onError = vi.fn()
    const open = createGameSaveFactory(() => storage)
    const record = open('best', { decode: readScore, onError })
    expect(record.read()).toBeUndefined()
    expect(record.write(40)).toBe(false)
    expect(record.remove()).toBe(false)
    expect(onError.mock.calls).toEqual([[denied, 'write'], [readonly, 'remove']])
    const unsupported = createGameSaveFactory(() => undefined)('best', { decode: readScore, onError })
    expect(unsupported.read()).toBeUndefined()
    expect(onError).toHaveBeenLastCalledWith(expect.objectContaining({ message: expect.stringContaining('storage') }), 'read')
  })

  it('rejects an empty key before touching a storage adapter', () => {
    const storage = vi.fn(() => undefined)
    expect(() => createGameSaveFactory(storage)('', { decode: readScore })).toThrow(TypeError)
    expect(storage).not.toHaveBeenCalled()
  })
})
