interface ImageDimensions {
  width: number
  height: number
  naturalWidth?: number
  naturalHeight?: number
}

// Canvas 按源尺寸裁剪 DOM 图片；0 表示未解码，不能回退到元素展示尺寸。
export function sourceImageWidth(image: ImageDimensions): number {
  return image.naturalWidth ?? image.width
}

export function sourceImageHeight(image: ImageDimensions): number {
  return image.naturalHeight ?? image.height
}
