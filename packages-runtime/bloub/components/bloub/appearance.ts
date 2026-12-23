import type { BloubProps } from '../../index'
import { nextTick, onMounted, onUnmounted, shallowRef, useNativeInstance, watch } from 'wevu'

function hex(value?: string) {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : ''
}

export function resolveAppearance(props: BloubProps) {
  const base = props.preset ?? {}
  return {
    character: props.character ?? base.character ?? 'ghost',
    size: props.size ?? base.size ?? 96,
    state: props.state ?? base.state ?? 'idle',
    paused: props.paused ?? base.paused ?? false,
    plush: props.plush ?? base.plush ?? false,
    color: hex(props.color ?? base.color),
    eyeColor: hex(props.eyeColor ?? base.eyeColor),
    eyeScale: Math.min(2, Math.max(0, props.eyeScale ?? base.eyeScale ?? 1)),
    eyeStyle: props.eyeStyle ?? base.eyeStyle ?? 'capsule',
    eyeBox: props.eyeBox ?? base.eyeBox,
    expression: props.expression ?? base.expression,
    follow: props.follow ?? base.follow ?? false,
    bodySrc: props.bodySrc ?? base.bodySrc,
    eyeSrc: props.eyeSrc ?? base.eyeSrc,
    animation: props.animation ?? base.animation,
  }
}

// 保留原始透明边缘。以主体的平均亮度为基准，保留绒毛高光和阴影。
export function tint(data: Uint8ClampedArray, hex: string, shaded: boolean) {
  const rgb = Number.parseInt(hex.slice(1), 16)
  const r = rgb >> 16
  const g = (rgb >> 8) & 255
  const b = rgb & 255
  let sum = 0
  let weight = 0
  if (shaded) {
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3]!
      sum += (data[i]! + data[i + 1]! + data[i + 2]!) * alpha
      weight += alpha
    }
  }
  const mid = weight ? sum / weight : 0
  for (let i = 0; i < data.length; i += 4) {
    const delta = shaded ? (data[i]! + data[i + 1]! + data[i + 2]! - mid) / 3 : 0
    data[i] = r + delta
    data[i + 1] = g + delta
    data[i + 2] = b + delta
  }
}

interface CoatCanvas {
  width: number
  height: number
  createImage: () => HTMLImageElement
  toDataURL: () => string
  getContext: (type: '2d') => CanvasRenderingContext2D
}

export function useTint(source: () => string, color: () => string, shaded: () => boolean) {
  const instance = useNativeInstance()
  const tinted = shallowRef('')
  let revision = 0
  async function draw() {
    const current = ++revision
    tinted.value = ''
    const src = source()
    const ink = color()
    if (!src || !ink) {
      return
    }
    await nextTick()
    if (revision !== current) {
      return
    }
    const query = instance.createSelectorQuery()
    query?.select('.tint-canvas').fields({ node: true })
    query?.exec(([result]) => {
      const canvas = (result as { node?: CoatCanvas } | null)?.node
      if (!canvas || current !== revision) {
        return
      }
      const image = canvas.createImage()
      image.onload = () => {
        if (current !== revision) {
          return
        }
        const side = Math.min(512, Math.max(image.width, image.height))
        canvas.width = canvas.height = side
        const ctx = canvas.getContext('2d')
        ctx.drawImage(image, 0, 0, side, side)
        const pixels = ctx.getImageData(0, 0, side, side)
        tint(pixels.data, ink, shaded())
        ctx.putImageData(pixels, 0, 0)
        tinted.value = canvas.toDataURL()
      }
      image.src = src
    })
  }
  onMounted(draw)
  watch([source, color, shaded], draw)
  onUnmounted(() => {
    revision++
  })
  return tinted
}
