import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportPreviewImage } from './preview-export'

const root = 'wxfile://usr'

function setup(files = new Map<string, string>()) {
  const drawImage = vi.fn()
  const encode = (type: string, _quality: number) => `data:${type};base64,${type === 'image/jpeg' ? '/9j/' : 'iVBORw=='}`
  const source = {
    width: 200,
    height: 100,
    getContext: () => ({ drawImage }) as unknown as CanvasRenderingContext2D,
    toDataURL: vi.fn(encode),
  }
  const target = { ...source, toDataURL: vi.fn(encode) }
  const createOffscreenCanvas = vi.fn(({ width, height }: { width: number, height: number }) => {
    target.width = width
    target.height = height
    return target
  })
  const writeFile = vi.fn((request: {
    filePath: string
    data: string
    encoding: string
    success: () => void
    fail: (error: unknown) => void
  }) => {
    files.set(request.filePath, request.data)
    request.success()
  })
  const fs = {
    writeFile,
    readdirSync: () => Array.from(files.keys(), path => path.slice(root.length + 1)),
    unlinkSync: (path: string) => files.delete(path),
  }
  vi.stubGlobal('wx', { env: { USER_DATA_PATH: root }, createOffscreenCanvas, getFileSystemManager: () => fs })
  const save = (options = {}, current = () => true) => exportPreviewImage(source, options, 20000, 300, current)
  return { save, source, target, files, drawImage, createOffscreenCanvas, writeFile }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Skyline temporary image export', () => {
  it('writes distinct local files from the original pixels, including JPEG at quality zero', async () => {
    vi.useFakeTimers()
    const { save, source, createOffscreenCanvas, files, writeFile } = setup()
    const [png, jpeg, second] = await Promise.all([save(), save({ fileType: 'jpg', quality: 0 }), save()])
    expect(png.tempFilePath).toMatch(/^wxfile:\/\/usr\/.+\.png$/)
    expect(jpeg.tempFilePath).toMatch(/\.jpg$/)
    expect(second.tempFilePath).not.toBe(png.tempFilePath)
    expect(files.get(png.tempFilePath)).toBe('iVBORw==')
    expect(files.get(jpeg.tempFilePath)).toBe('/9j/')
    expect(writeFile).toHaveBeenCalledWith(expect.objectContaining({ encoding: 'base64', filePath: jpeg.tempFilePath }))
    expect(source.toDataURL).toHaveBeenCalledWith('image/jpeg', 0)
    expect(createOffscreenCanvas).not.toHaveBeenCalled()
  })

  it('fits only the destination to the pixel budget and releases the scaled buffer', async () => {
    const { save, drawImage, source, createOffscreenCanvas, target, files } = setup()
    const { tempFilePath } = await save({ x: 20, y: 10, width: 80, destWidth: 1600, destHeight: 800, fileType: 'jpg', quality: 0.6 })
    expect(createOffscreenCanvas).toHaveBeenCalledWith({ type: '2d', width: 200, height: 100 })
    expect(drawImage).toHaveBeenCalledWith(source, 20, 10, 80, 90, 0, 0, 200, 100)
    expect(target.toDataURL).toHaveBeenCalledWith('image/jpeg', 0.6)
    expect(files.get(tempFilePath)).toBe('/9j/')
    expect(target).toMatchObject({ width: 1, height: 1 })
    expect(source).toMatchObject({ width: 200, height: 100 })
    await save({ x: 40, y: 30 })
    expect(drawImage).toHaveBeenLastCalledWith(source, 40, 30, 160, 70, 0, 0, 160, 70)
  })

  it('rejects invalid crops, failed drawing and unsupported encodings without publishing files', async () => {
    const { save, drawImage, target, writeFile } = setup()
    await expect(save({ x: 199, width: 2 })).rejects.toThrow(RangeError)
    await expect(save({ y: 99.5 })).rejects.toThrow(RangeError)
    await expect(save({ destHeight: 0 })).rejects.toThrow(RangeError)
    drawImage.mockImplementationOnce(() => {
      throw new Error('draw failed')
    })
    await expect(save({ width: 50 })).rejects.toThrow('draw failed')
    expect(target).toMatchObject({ width: 1, height: 1 })
    target.toDataURL.mockReturnValueOnce('data:image/png;base64,iVBORw==')
    await expect(save({ fileType: 'jpg', width: 50 })).rejects.toThrow('image/jpeg')
    expect(target).toMatchObject({ width: 1, height: 1 })
    expect(writeFile).not.toHaveBeenCalled()
  })

  it('removes only incomplete files on write failure or disposal during export', async () => {
    const { save, writeFile, files } = setup()
    const previous = await save()
    const failed = new Error('storage full')
    writeFile.mockImplementationOnce(({ filePath, fail }) => {
      files.set(filePath, 'partial')
      fail(failed)
    })
    await expect(save()).rejects.toBe(failed)
    let current = true
    writeFile.mockImplementationOnce(({ filePath, data, success }) => {
      files.set(filePath, data)
      current = false
      success()
    })
    await expect(save({}, () => current)).rejects.toThrow('disposed during export')
    expect([...files]).toEqual([[previous.tempFilePath, 'iVBORw==']])
  })

  it('protects active snapshots at capacity and reclaims only expired images from earlier runs', async () => {
    vi.useFakeTimers()
    const userFile = `${root}/saved-chart.png`
    const { files, save } = setup(new Map([[userFile, 'saved']]))
    const snapshots = await Promise.all(Array.from({ length: 64 }, () => save()))
    vi.advanceTimersByTime(25 * 60 * 60 * 1000)
    await expect(save()).rejects.toThrow('Too many temporary chart images')
    expect(snapshots.every(({ tempFilePath }) => files.has(tempFilePath))).toBe(true)
    files.delete(snapshots[0].tempFilePath)
    const recent = await save()
    const nextRun = setup(files)
    const latest = await nextRun.save()
    expect([...files.keys()]).toEqual([userFile, recent.tempFilePath, latest.tempFilePath])
  })
})
