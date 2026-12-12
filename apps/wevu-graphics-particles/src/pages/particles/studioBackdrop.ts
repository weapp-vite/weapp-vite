import type { CanvasTarget } from '@wevu/pixijs'
import type { ScreenPoint3D } from '@wevu/pixijs/3d'
import { nozzleHeight, rise, travel } from './spaceEffects'

type Projection = (right: number, height: number, output: ScreenPoint3D) => ScreenPoint3D | null

const ink = '#3d374f'
const magenta = '#d34d86'
const haze = '#f1eef7'

function drawFloor(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.fillStyle = haze
  ctx.fillRect(0, 0, width, height)
  const horizon = height * 0.41
  const near = height - horizon
  const middle = width / 2
  const tile = Math.max(65, height * 0.16)
  ctx.fillStyle = '#fcfaff'
  ctx.fillRect(0, horizon, width, near)
  ctx.fillStyle = '#e8def6'
  for (let row = 0; row < 15; row++) {
    const t0 = (row / 15) ** 2.6
    const t1 = ((row + 1) / 15) ** 2.6
    const y0 = horizon + t0 * near
    const y1 = horizon + t1 * near
    const step0 = tile * (0.07 + t0 * 1.57)
    const step1 = tile * (0.07 + t1 * 1.57)
    const columns = Math.ceil(middle / step0)
    ctx.beginPath()
    for (let col = -columns + (columns + row) % 2; col < columns; col += 2) {
      ctx.moveTo(middle + col * step0, y0)
      ctx.lineTo(middle + (col + 1) * step0, y0)
      ctx.lineTo(middle + (col + 1) * step1, y1)
      ctx.lineTo(middle + col * step1, y1)
      ctx.closePath()
    }
    ctx.fill()
  }
  const fog = ctx.createLinearGradient(0, horizon, 0, horizon + near * 0.37)
  fog.addColorStop(0, haze)
  fog.addColorStop(0.55, 'rgba(241, 238, 247, 0.75)')
  fog.addColorStop(1, 'rgba(241, 238, 247, 0)')
  ctx.fillStyle = fog
  ctx.fillRect(0, horizon, width, near * 0.37)
}

function shadow(ctx: CanvasRenderingContext2D, center: ScreenPoint3D, radius: number) {
  ctx.save()
  ctx.translate(center.x + radius * 0.12, center.y + 2)
  ctx.scale(1, 0.36)
  const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
  shade.addColorStop(0, 'rgba(117, 97, 157, 0.25)')
  shade.addColorStop(0.72, 'rgba(117, 97, 157, 0.14)')
  shade.addColorStop(1, 'rgba(117, 97, 157, 0)')
  ctx.fillStyle = shade
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2)
  ctx.restore()
}

function annotation(ctx: CanvasRenderingContext2D, width: number, label: string, x: number, y: number, color = ink) {
  const size = width < 500 ? 11 : 14
  ctx.font = `600 ${size}px sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const labelWidth = ctx.measureText(label).width + 15
  const center = Math.max(labelWidth / 2 + 12, Math.min(width - labelWidth / 2 - 12, x))
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
  ctx.fillRect(center - labelWidth / 2, y - size, labelWidth, size * 2)
  ctx.fillStyle = color
  ctx.fillText(label, center, y)
}

function drawGuides(ctx: CanvasRenderingContext2D, width: number, project: Projection, gravity: number, drag: number) {
  const point = { x: 0, y: 0 }
  const nozzle = { x: 0, y: 0 }
  const rim = { x: 0, y: 0 }
  const apex = { x: 0, y: Infinity }
  if (!project(0, nozzleHeight, nozzle) || !project(0.53, nozzleHeight + 0.73, rim)) {
    return
  }
  const half = Math.abs(rim.x - nozzle.x)
  ctx.strokeStyle = ink
  ctx.lineWidth = 1.15
  ctx.beginPath()
  ctx.moveTo(rim.x - 2 * half, rim.y)
  ctx.lineTo(nozzle.x - half * 0.19, nozzle.y)
  ctx.quadraticCurveTo(nozzle.x, nozzle.y + 4, nozzle.x + half * 0.19, nozzle.y)
  ctx.lineTo(rim.x, rim.y)
  ctx.stroke()
  ctx.beginPath()
  ctx.ellipse(nozzle.x, rim.y, half, Math.max(3, half * 0.17), 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(rim.x - half * 2, rim.y)
  ctx.lineTo(nozzle.x - half * 2.7, rim.y + half * 0.95)
  ctx.stroke()
  annotation(ctx, width, '锥形发射器', nozzle.x - half * 3.15, rim.y + half * 1.1)

  const launch = width < 500 ? 2.0 : 2.63
  function trace(resistance: number, dashed: boolean) {
    ctx.lineWidth = dashed ? 1.35 : 2.5
    ctx.strokeStyle = dashed ? ink : magenta
    ctx.setLineDash(dashed ? [6, 6] : [])
    ctx.beginPath()
    for (let i = 0; i <= 38; i++) {
      const time = i * 0.042
      const distance = travel(time, resistance)
      const y = nozzleHeight + rise(time, distance, 6.75, gravity, resistance)
      if (y < 0 || !project(launch * distance, y, point)) {
        break
      }
      if (i === 0) {
        ctx.moveTo(point.x, point.y)
      }
      else {
        ctx.lineTo(point.x, point.y)
      }
      if (point.y < apex.y) {
        apex.x = point.x
        apex.y = point.y
      }
    }
    ctx.stroke()
  }
  trace(0, true)
  annotation(ctx, width, '无阻力', apex.x + 4, apex.y - 18)
  apex.y = Infinity
  if (drag > 0) {
    trace(drag, false)
    annotation(ctx, width, '有阻力', point.x + 20, point.y + 14, magenta)
  }
  else {
    trace(0, false)
  }
  const bottom = apex.y + Math.min(72, half * 2.6)
  ctx.strokeStyle = ink
  ctx.lineWidth = 1.25
  ctx.beginPath()
  ctx.moveTo(apex.x, apex.y + 5)
  ctx.lineTo(apex.x, bottom)
  ctx.lineTo(apex.x - 4, bottom - 7)
  ctx.moveTo(apex.x, bottom)
  ctx.lineTo(apex.x + 4, bottom - 7)
  ctx.stroke()
  annotation(ctx, width, '重力', apex.x, bottom + 13)
}

/** 舞台底图只在布局、模式或轨迹参数变化时重绘。 */
export function createStudioBackdrop(canvas: CanvasTarget) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null
  if (!ctx) {
    throw new Error('Canvas 2D studio background is unavailable')
  }
  let width = 0
  let height = 0
  let dirty = true
  let project: Projection | undefined
  let guide = false
  let gravity = 0
  let drag = 0
  const center = { x: 0, y: 0 }
  const edge = { x: 0, y: 0 }
  return {
    resize(w: number, h: number, ratio = 1) {
      width = w
      height = h
      canvas.width = Math.max(1, Math.round(w * ratio))
      canvas.height = Math.max(1, Math.round(h * ratio))
      dirty = true
    },
    update(nextProject: Projection | undefined, showGuide: boolean, g: number, damping: number) {
      project = nextProject
      guide = showGuide
      gravity = g
      drag = damping
      dirty = true
    },
    render(active: boolean) {
      if (!active) {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        dirty = true
        return
      }
      if (!dirty) {
        return
      }
      dirty = false
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
      drawFloor(ctx, width, height)
      if (project?.(0, 0, center) && project(0.94, 0, edge)) {
        shadow(ctx, center, Math.abs(edge.x - center.x))
        if (guide) {
          drawGuides(ctx, width, project, gravity, drag)
        }
      }
    },
  }
}
