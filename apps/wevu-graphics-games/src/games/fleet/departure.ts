import type { Container2D, Image2D } from '@wevu/pixijs/2d'
import type { MiniGameContext } from '@wevu/pixijs/game'
import type { Actions, Art } from './paint'
import { control, deep, disk, foam, gold, ink, paper, rect, red, teal, text } from './paint'

function junk(g: Container2D) {
  const boat = g.group()
  for (const [x, height, width] of [[30, 79, 37], [-12, 119, 52], [-48, 65, 25]]) {
    const mast = boat.group({ x, y: -height })
    rect(mast, -2, -6, 3, height + 3, deep)
    mast.polygon([0, -6, -19, -9, -35, -5, -23, -5, -9, -1, 0, -2], { color: red })
    const sail = mast.group({ scaleX: width / 50, scaleY: height / 120 })
    sail.polygon([0, 0, 24, 20, 32, 54, 30, 92, 0, 105, -17, 98, -23, 61, -19, 21], { color: '#862f21' })
    sail.polygon([0, 2, 22, 21, 30, 53, 28, 90, 1, 102], { color: '#df592d' })
    sail.polygon([-2, 4, -17, 22, -21, 61, -15, 96, -2, 102], { color: '#b33a24' })
    for (let i = 0; i < 5; i++) {
      const y = 17 + i * 18
      const w = i === 0 ? 20 : 29
      sail.polygon([-17, y + 5, 0, y - 1, w, y + 4, w, y + 6, 0, y + 1, -17, y + 7], { color: '#ffb35e' })
    }
  }
  boat.polygon([-78, -20, -51, -11, 22, -6, 79, -22, 58, 4, 39, 10, -51, 10, -69, 0], { color: deep })
  boat.polygon([-75, -15, -41, -6, 21, -3, 73, -16, 54, -7, 21, 0, -42, -3], { color: gold })
  rect(boat, -61, -22, 28, 10, deep)
  boat.polygon([-68, -21, -56, -28, -38, -27, -26, -21], { color: ink })
  for (let i = 0; i < 4; i++) {
    rect(boat, -58 + i * 6, -19, 3, 4, gold)
  }
  return boat
}

/** 首帧只用场景树图元。容器给图片设置 src 时可能同步解码，因此在下一帧才开始读图。 */
export function createDeparture(g: Container2D, actions: Actions, context: MiniGameContext) {
  rect(g, 0, 0, 360, 696, ink)
  for (const [i, color] of [teal, '#24636a', '#47888a', '#89ac97', '#cfc79c'].entries()) {
    rect(g, 0, 188 + i * 33, 360, 180 - i * 33, color)
  }
  text(g, '千 帆 渡', 180, 110, 44)
  for (const x of [78, 207]) {
    rect(g, x, 158, 75, 1, gold, 0, 0.6)
  }
  g.polygon([180, 144, 183, 155, 195, 158, 183, 161, 180, 172, 177, 161, 165, 158, 177, 155], { color: gold })
  const sun = g.group({ x: 194, y: 321 })
  disk(sun, 0, 0, 86, gold, 0.16)
  disk(sun, 0, 0, 76, '#ffd180')
  disk(sun, 0, 0, 72, '#ffdf9c')
  for (const [x, y, w] of [[3, 238, 92], [44, 245, 77], [235, 279, 112], [217, 285, 79], [83, 303, 78]]) {
    rect(g, x, y, w, 3, paper, 2, 0.59)
  }
  for (const [x, y, scale] of [[113, 231, 0.7], [138, 222, 1], [162, 238, 0.55]]) {
    g.polygon([-14, -3, -6, -3, 0, 0, 7, -6, 14, -7, 6, -3, 0, 4, -7, 0], { x, y, scaleX: scale, scaleY: scale, color: ink })
  }
  for (const side of [-1, 1]) {
    const shore = g.group({ x: side === 1 ? 0 : 360, y: side === 1 ? 369 : 374, scaleX: side, scaleY: side === 1 ? 1 : 0.72 })
    shore.polygon([0, -93, 25, -101, 44, -68, 58, -76, 85, -41, 122, -53, 178, 0, 0, 0], { color: '#387274' })
    shore.polygon([0, -94, 15, -76, 28, -85, 54, -30, 68, -44, 90, -20, 134, 0, 0, 0], { color: teal })
    shore.polygon([0, -54, 22, -35, 31, -39, 60, -8, 100, 0, 0, 0], { color: ink })
  }
  rect(g, 0, 366, 360, 120, '#20646e')
  rect(g, 0, 366, 360, 2, gold, 0, 0.7)
  g.polygon([0, 413, 115, 436, 254, 431, 360, 406, 360, 488, 0, 488], { color: teal })
  g.polygon([0, 450, 133, 476, 234, 462, 360, 451, 360, 498, 0, 498], { color: ink })
  const ripples = g.group()
  for (let i = 0; i < 19; i++) {
    const width = 52 - i * 2
    rect(ripples, 194 + Math.sin(i * 7) * 26 - width / 2, 370 + 5 * i, width, 2, gold, 1, 0.75 - i * 0.03)
    rect(g, i * 113 % 345, 376 + i * 29 % 94, 15 + i % 4 * 5, 1, foam, 0, 0.45)
  }
  const boat = junk(g)
  const status = text(g, '正在展开航海图', 180, 533, 17)
  const track = g.group()
  rect(track, 60, 572, 240, 3, teal)
  const fill = rect(track, 60, 572, 0, 3, gold)
  const distance = text(track, '0%', 180, 609, 15, gold)
  const stops = [60, 180, 300].map((x) => {
    disk(track, x, 573, 8, ink)
    return disk(track, x, 573, 5, teal)
  })
  const retry = g.group({ visible: false })
  let ports: Image2D | undefined
  let fleet: Image2D | undefined
  let elapsed = 0
  let requested = false
  let painted = false
  let finished = false
  control(retry, actions, '重新载入', 70, 565, 220, 54, () => {
    retry.visible = false
    track.visible = true
    painted = false
    context.invalidate()
  }, true)

  async function requestAtlas() {
    requested = true
    try {
      if (!ports) {
        ports = await context.loadImage('assets/ports.png')
      }
      else {
        fleet = await context.loadImage('assets/fleet.png')
      }
    }
    catch {
      status.text = ports ? '船队图集载入失败' : '航海图载入失败'
      track.visible = false
      retry.visible = true
    }
    requested = false
  }

  return (seconds: number): Art | undefined => {
    if (retry.visible) {
      return
    }
    elapsed += seconds
    const sailing = Math.min(1, elapsed / 0.8)
    boat.x = 177 - 39 * (1 - sailing) ** 2
    boat.y = 394 + Math.sin(elapsed * 4) * 2
    boat.rotation = Math.sin(elapsed * 3) * 0.016
    sun.y = 320 + 11 * (1 - sailing)
    ripples.x = Math.sin(elapsed * 2.5) * 4
    const done = fleet ? 2 : ports ? 1 : 0
    fill.width = done * 120
    distance.text = `${done * 50}%`
    status.text = fleet ? '船队就绪' : ports ? '正在集结船队' : '正在展开航海图'
    stops[done].color = gold
    if (ports && fleet) {
      if (finished && sailing === 1) {
        return { ports, fleet }
      }
      finished = true
    }
    else if (painted && !requested) {
      void requestAtlas()
    }
    painted = true
    context.invalidate()
  }
}
