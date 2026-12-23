import type { CanvasNodeLike } from './canvas'
import { fitImageDestination } from './budget'
import { canvasDataURL, createEChartsCanvasId, imageBase64 } from './canvas'

interface PreviewFileSystem {
  readdirSync: (path: string) => string[]
  unlinkSync: (path: string) => void
  writeFile: (options: {
    filePath: string
    data: string
    encoding: 'base64'
    success: () => void
    fail: (error: unknown) => void
  }) => void
}

interface PreviewHost {
  env?: { USER_DATA_PATH?: string }
  getFileSystemManager?: () => PreviewFileSystem
  createOffscreenCanvas: (options: { type: '2d', width: number, height: number }) => CanvasNodeLike
}

interface PreviewFiles {
  startedAt: number
  names: Set<string>
  writing: number
}

const previewSessions = Symbol.for('@wevu/echarts/preview-sessions')
const fileLimit = 64
const fileLifetime = 24 * 60 * 60 * 1000

/** 独立分包共用配额。首次导出和满额时才读目录，不因图表销毁或新导出删除仍在使用的快照。 */
function reservePreviewFile(wx: PreviewHost, fs: PreviewFileSystem, root: string, extension: string) {
  const scope = globalThis as typeof globalThis & { [previewSessions]?: WeakMap<PreviewHost, PreviewFiles> }
  const sessions = scope[previewSessions] ??= new WeakMap<PreviewHost, PreviewFiles>()
  let files = sessions.get(wx)
  const now = Date.now()
  if (!files || (files.names.size >= fileLimit && !files.writing)) {
    const startedAt = files?.startedAt ?? now
    const expiresBefore = Math.min(startedAt, now - fileLifetime)
    const names = new Set<string>()
    for (const name of fs.readdirSync(root)) {
      const match = /^wevu-echarts-\d+-preview-(\d{13})\.(?:png|jpg)$/.exec(name)
      if (!match) {
        continue
      }
      if (Number(match[1]) < expiresBefore) {
        fs.unlinkSync(`${root}/${name}`)
      }
      else {
        names.add(name)
      }
    }
    files = { startedAt, names, writing: 0 }
    sessions.set(wx, files)
  }
  if (files.names.size >= fileLimit) {
    throw new Error('Too many temporary chart images. Remove unused images before exporting again.')
  }
  let name: string
  do {
    name = `${createEChartsCanvasId()}-preview-${now}.${extension}`
  } while (files.names.has(name))
  files.names.add(name)
  files.writing++
  return { files, name }
}

function encodePreview(wx: PreviewHost, source: CanvasNodeLike, options: Record<string, unknown>, maxPixels: number, maxSide: number, type: string) {
  const x = Number(options.x ?? 0)
  const y = Number(options.y ?? 0)
  const width = Number(options.width ?? (source.width - x))
  const height = Number(options.height ?? (source.height - y))
  if (!(x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= source.width && y + height <= source.height)) {
    throw new RangeError('Invalid canvas crop rectangle.')
  }
  const destination = fitImageDestination({
    destWidth: options.destWidth ?? width,
    destHeight: options.destHeight ?? height,
  }, source, maxPixels, maxSide)
  const destWidth = Math.floor(Number(destination.destWidth))
  const destHeight = Math.floor(Number(destination.destHeight))
  const quality = typeof options.quality === 'number' ? options.quality : undefined
  if (width === source.width && height === source.height && destWidth === width && destHeight === height) {
    return canvasDataURL(source, type, quality)
  }
  const target = wx.createOffscreenCanvas({ type: '2d', width: destWidth, height: destHeight })
  try {
    target.getContext('2d').drawImage(source as HTMLCanvasElement, x, y, width, height, 0, 0, destWidth, destHeight)
    return canvasDataURL(target, type, quality)
  }
  finally {
    target.width = 1
    target.height = 1
  }
}

/** 微信的节点导出接口不保证接受离屏画布，直接将编码结果写入本地临时图片。 */
export async function exportPreviewImage(
  source: CanvasNodeLike,
  options: Record<string, unknown>,
  maxPixels: number,
  maxSide: number,
  isCurrent: () => boolean,
): Promise<{ tempFilePath: string }> {
  const scope = globalThis as typeof globalThis & { wx?: PreviewHost }
  const wx = scope.wx
  const root = wx?.env?.USER_DATA_PATH
  const fs = wx?.getFileSystemManager?.()
  if (!wx || !root || !fs) {
    throw new Error('The host cannot write temporary chart images.')
  }
  const extension = options.fileType === 'jpg' ? 'jpg' : 'png'
  const type = extension === 'jpg' ? 'image/jpeg' : 'image/png'
  const { files, name } = reservePreviewFile(wx, fs, root, extension)
  const tempFilePath = `${root}/${name}`
  let started = false
  try {
    const url = encodePreview(wx, source, options, maxPixels, maxSide, type)
    if (!url.startsWith(`data:${type};base64,`)) {
      throw new Error(`Canvas export did not return a ${type} image.`)
    }
    const data = await imageBase64(url)
    if (!isCurrent()) {
      throw new Error('The chart was disposed before export.')
    }
    started = true
    await new Promise<void>((resolve, reject) => {
      fs.writeFile({ filePath: tempFilePath, data, encoding: 'base64', success: resolve, fail: reject })
    })
    if (!isCurrent()) {
      throw new Error('The chart was disposed during export.')
    }
    return { tempFilePath }
  }
  catch (error) {
    // 写入失败也可能留下部分内容，只回收本次尚未交付的文件。
    if (started && fs.readdirSync(root).includes(name)) {
      fs.unlinkSync(tempFilePath)
    }
    files.names.delete(name)
    throw error
  }
  finally {
    files.writing--
  }
}
