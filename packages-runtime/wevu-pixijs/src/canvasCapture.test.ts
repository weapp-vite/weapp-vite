import type { CanvasCaptureTarget, CanvasDataUrlCaptureOptions, CanvasFileOptions } from './canvasCapture'
import { expect, it, vi } from 'vitest'
import { captureCanvas } from './canvasCapture'

type NativeCanvasExport = NonNullable<Parameters<typeof captureCanvas>[0]['toTempFilePath']>

function nativeCanvas(width = 200, height = 100) {
  const toTempFilePath = vi.fn<(options: CanvasFileOptions) => void>()
  const canvas: CanvasCaptureTarget = { width, height, toTempFilePath }
  return { canvas, toTempFilePath }
}

it('defaults to the current backing-store size and waits for the native file', async () => {
  const { canvas, toTempFilePath } = nativeCanvas()
  const capture = captureCanvas(canvas)
  const request = toTempFilePath.mock.calls[0][0]
  expect(toTempFilePath.mock.contexts[0]).toBe(canvas)
  expect(request).toMatchObject({ x: 0, y: 0, width: 200, height: 100, destWidth: 200, destHeight: 100 })
  request.success({ tempFilePath: 'wxfile://tmp/frame.png' })
  await expect(capture).resolves.toBe('wxfile://tmp/frame.png')
})

it('maps fractional logical coordinates to backing-store edges without resizing the canvas', async () => {
  const { canvas, toTempFilePath } = nativeCanvas(603, 301)
  const capture = captureCanvas(canvas, {
    viewport: { width: 240, height: 120 },
    frame: { x: 10.25, y: 4.25, width: 100.5, height: 90 },
    format: 'jpg',
    quality: 0.65,
  })
  const request = toTempFilePath.mock.calls[0][0]
  expect(request).toMatchObject({ x: 25, y: 10, width: 254, height: 227, destWidth: 254, destHeight: 227, fileType: 'jpg', quality: 0.65 })
  expect(canvas).toMatchObject({ width: 603, height: 301 })
  request.success({ tempFilePath: 'frame.jpg' })
  await expect(capture).resolves.toBe('frame.jpg')
})

it('center-crops to the export aspect by default and allows explicit stretching', async () => {
  const { canvas, toTempFilePath } = nativeCanvas()
  toTempFilePath.mockImplementation(options => options.success({ tempFilePath: 'frame.png' }))
  await captureCanvas(canvas, { output: { width: 50, height: 50 } })
  await captureCanvas(canvas, { output: { width: 50, height: 50, fit: 'stretch' } })
  expect(toTempFilePath.mock.calls[0][0]).toMatchObject({ x: 50, y: 0, width: 100, height: 100, destWidth: 50, destHeight: 50 })
  expect(toTempFilePath.mock.calls[1][0]).toMatchObject({ x: 0, y: 0, width: 200, height: 100, destWidth: 50, destHeight: 50 })
})

it('rejects unsupported or invalid requests before native work and passes through native failures', async () => {
  const { canvas, toTempFilePath } = nativeCanvas()
  await expect(captureCanvas({ width: 100, height: 100 })).rejects.toThrow('toTempFilePath')
  await expect(captureCanvas(canvas, { frame: { x: 190, y: 0, width: 20, height: 40 } })).rejects.toThrow(RangeError)
  await expect(captureCanvas(canvas, { output: { width: 0, height: 20 } })).rejects.toThrow(RangeError)
  expect(toTempFilePath).not.toHaveBeenCalled()
  const nativeFailure = { errMsg: 'canvas snapshot unavailable' }
  toTempFilePath.mockImplementationOnce(options => options.fail(nativeFailure))
  await expect(captureCanvas(canvas)).rejects.toBe(nativeFailure)
  toTempFilePath.mockImplementationOnce(options => options.success({ tempFilePath: '' }))
  await expect(captureCanvas(canvas)).rejects.toThrow('temporary file path')
})

it.each([
  { errMsg: 'toTempFilePath:ok', toTempFilePath: 'ttfile://tmp/board.png' },
  { tempFilePath: 'ttfile://tmp/board.png' },
  { tempFilePath: '', toTempFilePath: 'ttfile://tmp/board.png' },
  { tempFilePath: 'ttfile://tmp/board.png', toTempFilePath: 'ttfile://tmp/other.png' },
])('returns the actual native file for capture response %j', async (result) => {
  const toTempFilePath = vi.fn<NativeCanvasExport>(({ success }) => {
    queueMicrotask(() => success(result))
  })
  const canvas = { width: 200, height: 100, toTempFilePath }

  await expect(captureCanvas(canvas, { output: { width: 50, height: 50 } })).resolves.toBe('ttfile://tmp/board.png')
  expect(toTempFilePath.mock.calls[0]?.[0]).toMatchObject({ x: 50, y: 0, width: 100, height: 100, destWidth: 50, destHeight: 50 })
})

it('rejects a native success notification that has no usable path', async () => {
  const toTempFilePath: NativeCanvasExport = ({ success }) => {
    queueMicrotask(() => success({ errMsg: 'toTempFilePath:ok', toTempFilePath: '' }))
  }
  await expect(captureCanvas({ width: 200, height: 100, toTempFilePath })).rejects.toThrow('temporary file path')
})

it('encodes an unmodified browser canvas directly and honors encoder failures', async () => {
  const toBlob = vi.fn<HTMLCanvasElement['toBlob']>()
  const { canvas: native, toTempFilePath } = nativeCanvas()
  const canvas = { ...native, toBlob }
  const result = new Blob(['image bytes'], { type: 'image/jpeg' })
  const capture = captureCanvas(canvas, { as: 'blob', format: 'jpg', quality: 0.7 })
  const [done, format, quality] = toBlob.mock.calls[0]!
  expect(toBlob.mock.contexts[0]).toBe(canvas)
  expect([format, quality]).toEqual(['image/jpeg', 0.7])
  done(result)
  await expect(capture).resolves.toBe(result)
  toBlob.mockImplementationOnce(done => done(null))
  await expect(captureCanvas(canvas, { as: 'blob' })).rejects.toThrow('did not encode an image')
  expect(toTempFilePath).not.toHaveBeenCalled()
  const tainted = new DOMException('Tainted canvases may not be exported', 'SecurityError')
  toBlob.mockImplementationOnce(() => {
    throw tainted
  })
  await expect(captureCanvas(canvas, { as: 'blob' })).rejects.toBe(tainted)
})

it('exports an offscreen canvas at its original size and propagates encoder rejections', async () => {
  const encoded = new Blob(['image bytes'], { type: 'image/jpeg' })
  const convertToBlob = vi.fn<OffscreenCanvas['convertToBlob']>().mockResolvedValueOnce(encoded)
  const canvas = { width: 200, height: 100, convertToBlob }
  await expect(captureCanvas(canvas, { as: 'blob', format: 'jpg', quality: 0.7 })).resolves.toBe(encoded)
  expect(convertToBlob).toHaveBeenCalledExactlyOnceWith({ type: 'image/jpeg', quality: 0.7 })
  expect(convertToBlob.mock.contexts[0]).toBe(canvas)

  const tainted = new DOMException('Tainted canvases may not be exported', 'SecurityError')
  convertToBlob.mockRejectedValueOnce(tainted)
  await expect(captureCanvas(canvas, { as: 'blob' })).rejects.toBe(tainted)
  await expect(captureCanvas(canvas, { as: 'blob', frame: { x: 200, y: 0, width: 1, height: 1 } })).rejects.toThrow(RangeError)
  expect(convertToBlob).toHaveBeenCalledTimes(2)
})

it('captures into a canvas owned by the same document without resizing the original', async () => {
  const image = new Blob(['fallback pixels'], { type: 'image/png' })
  const drawImage = vi.fn()
  const output = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage }),
    toBlob: (done: BlobCallback) => {
      expect([output.width, output.height]).toEqual([50, 50])
      done(image)
    },
  }
  const canvas = {
    width: 200,
    height: 100,
    ownerDocument: { createElement: () => output },
    toBlob: vi.fn(),
  }
  await expect(captureCanvas(canvas, { as: 'blob', output: { width: 50, height: 50 } })).resolves.toBe(image)
  expect(drawImage).toHaveBeenCalledExactlyOnceWith(canvas, 50, 0, 100, 100, 0, 0, 50, 50)
  expect(canvas).toMatchObject({ width: 200, height: 100 })
  expect(canvas.toBlob).not.toHaveBeenCalled()
  await expect(captureCanvas({ width: 100, height: 100 }, { as: 'blob' })).rejects.toThrow('toBlob')
})

it('encodes the current frame immediately without requesting a temporary file', async () => {
  const { canvas, toTempFilePath } = nativeCanvas()
  let encoded = 'data:image/png;base64,YQ=='
  const toDataURL = vi.fn(() => encoded)
  canvas.toDataURL = toDataURL
  const result = captureCanvas(canvas, { as: 'data-url' })
  encoded = 'data:image/png;base64,Yg=='
  await expect(result).resolves.toBe('data:image/png;base64,YQ==')
  expect(toDataURL).toHaveBeenCalledExactlyOnceWith()
  expect(toDataURL.mock.contexts[0]).toBe(canvas)
  expect(toTempFilePath).not.toHaveBeenCalled()
})

it('rejects missing encoders, empty canvases, or an unsupported encoding override', async () => {
  await expect(captureCanvas(nativeCanvas().canvas, { as: 'data-url' })).rejects.toThrow('toDataURL')
  const toDataURL = vi.fn(() => 'data:image/png;base64,YQ==')
  await expect(captureCanvas({ width: 0, height: 8, toDataURL }, { as: 'data-url' })).rejects.toThrow('non-empty canvas')
  await expect(captureCanvas({ width: 16, height: 8, toDataURL }, {
    as: 'data-url',
    format: 'jpg',
  } as unknown as CanvasDataUrlCaptureOptions)).rejects.toThrow('default encoding')
  expect(toDataURL).not.toHaveBeenCalled()
})

it('uses the supplied native 2D canvas for a logical crop without encoding or resizing the source', async () => {
  const { canvas, toTempFilePath } = nativeCanvas()
  const toDataURL = vi.fn(() => 'data:image/png;base64,YQ==')
  const drawImage = vi.fn()
  const target = { width: 50, height: 50, getContext: () => ({ drawImage }), toDataURL }
  const createOffscreenCanvas = vi.fn(() => target)
  await expect(captureCanvas(canvas, {
    as: 'data-url',
    viewport: { width: 100, height: 50 },
    frame: { x: 25, y: 0, width: 60, height: 50 },
    output: { width: 50, height: 50 },
    createOffscreenCanvas,
  })).resolves.toBe('data:image/png;base64,YQ==')
  expect(createOffscreenCanvas).toHaveBeenCalledExactlyOnceWith({ type: '2d', width: 50, height: 50 })
  expect(drawImage).toHaveBeenCalledExactlyOnceWith(canvas, 60, 0, 100, 100, 0, 0, 50, 50)
  expect(toDataURL).toHaveBeenCalledExactlyOnceWith()
  expect(toDataURL.mock.contexts[0]).toBe(target)
  expect(toTempFilePath).not.toHaveBeenCalled()
  expect([canvas.width, canvas.height]).toEqual([200, 100])
})

it('directly encodes a crop that covers all pixels at their original size', async () => {
  const canvas = { width: 16, height: 8, toDataURL: () => 'data:image/png;base64,YQ==' }
  const createOffscreenCanvas = vi.fn()
  await expect(captureCanvas(canvas, {
    as: 'data-url',
    frame: { x: 0, y: 0, width: 16, height: 8 },
    output: { width: 16, height: 8 },
    createOffscreenCanvas,
  })).resolves.toBe('data:image/png;base64,YQ==')
  expect(createOffscreenCanvas).not.toHaveBeenCalled()
})

it('can encode an entire source without toDataURL through a separate canvas', async () => {
  const canvas = { width: 16, height: 8 }
  const drawImage = vi.fn()
  const createOffscreenCanvas = ({ width, height }: { width: number, height: number }) => ({
    width,
    height,
    getContext: () => ({ drawImage }),
    toDataURL: () => 'data:image/png;base64,YQ==',
  })
  await expect(captureCanvas(canvas, { as: 'data-url', createOffscreenCanvas })).resolves.toBe('data:image/png;base64,YQ==')
  expect(drawImage).toHaveBeenCalledExactlyOnceWith(canvas, 0, 0, 16, 8, 0, 0, 16, 8)
})

it('rejects crop factories that return the source, the wrong size, or a canvas without an encoder', async () => {
  const drawImage = vi.fn()
  const toDataURL = vi.fn(() => 'data:image/png;base64,YQ==')
  const canvas = { width: 16, height: 8, getContext: () => ({ drawImage }), toDataURL }
  const options = { as: 'data-url', output: { width: 8, height: 8 } } as const
  await expect(captureCanvas(canvas, options)).rejects.toThrow('offscreen canvas factory')
  await expect(captureCanvas(canvas, {
    as: 'data-url',
    frame: { x: 8, y: 0, width: 8, height: 8 },
    output: { width: 16, height: 8, fit: 'stretch' },
    createOffscreenCanvas: () => canvas,
  })).rejects.toThrow('a separate offscreen canvas')
  await expect(captureCanvas(canvas, {
    ...options,
    createOffscreenCanvas: () => ({ width: 4, height: 8, getContext: canvas.getContext }),
  })).rejects.toThrow('a separate offscreen canvas')
  const target = { width: 8, height: 8, getContext: canvas.getContext }
  await expect(captureCanvas(canvas, { ...options, createOffscreenCanvas: () => target })).rejects.toThrow('toDataURL')
  expect(drawImage).not.toHaveBeenCalled()
  expect(toDataURL).not.toHaveBeenCalled()
  expect([canvas.width, canvas.height]).toEqual([16, 8])
})

it('rejects a misspelled mode without silently creating a native file', async () => {
  const { canvas, toTempFilePath } = nativeCanvas()
  const options = { as: 'dataUrl' }
  await expect(captureCanvas(canvas, options as unknown as CanvasDataUrlCaptureOptions)).rejects.toThrow('Unknown canvas capture mode')
  expect(toTempFilePath).not.toHaveBeenCalled()
})

it.each(['data:,', 'data:text/plain,foo', 'data:image/png;base64,', 'data:image/png'])('rejects a non-image result from the host: %s', async (image) => {
  await expect(captureCanvas({ width: 16, height: 8, toDataURL: () => image }, { as: 'data-url' })).rejects.toThrow('did not encode')
})
