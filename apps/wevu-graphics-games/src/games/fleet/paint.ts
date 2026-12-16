import type { Container2D, HitTarget2D, Image2D, Rect2D } from '@wevu/pixijs/2d'

export const ink = '#092832'
export const deep = '#061c23'
export const teal = '#164752'
export const gold = '#ffcf79'
export const paper = '#fff2cf'
export const foam = '#a0d6ce'
export const red = '#b83c22'
export const mint = '#65ead3'

export interface Art {
  ports: Image2D
  fleet: Image2D
}
export type Actions = Map<HitTarget2D, () => void>

export function text(
  g: Container2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color = paper,
  align: CanvasTextAlign = 'center',
  bold = true,
) {
  return g.text(value, {
    x,
    y,
    font: `${bold ? 'bold ' : ''}${size}px ${size >= 20 ? 'serif' : 'sans-serif'}`,
    baseline: 'middle',
    align,
    color,
  })
}

export function rect(g: Container2D, x: number, y: number, width: number, height: number, color: string, radius = 0, alpha = 1) {
  return g.rect({ x, y, width, height, color, cornerRadius: radius, alpha })
}

export function disk(g: Container2D, x: number, y: number, r: number, color: string, alpha = 1) {
  return rect(g, x - r, y - r, r * 2, r * 2, color, r, alpha)
}

export function icon(g: Container2D, art: Art, index: number, x: number, y: number, size: number) {
  return g.sprite(art.fleet, {
    frame: { x: (index % 3) * 64, y: 288 + Math.floor(index / 3) * 64, width: 64, height: 64 },
    x,
    y,
    width: size,
    height: size,
    anchorX: 0.5,
    anchorY: 0.5,
  })
}

export function water(g: Container2D, art: Art, region: number, y: number, height: number) {
  g.sprite(art.fleet, { x: 0, y, frame: { x: 0, y: 0, width: 192, height: 288 }, width: 360, height })
  const tints = ['#035871', '#087348', '#33466d', '#855137', '#09263f']
  rect(g, 0, y, 360, height, tints[region], 0, region === 0 ? 0.13 : 0.42)
}

export function control(
  g: Container2D,
  actions: Actions,
  label: string,
  x: number,
  y: number,
  width: number,
  height: number,
  action: () => void,
  primary = false,
) {
  const body = g.group({ x, y })
  if (primary) {
    rect(body, 0, 3, width, height, '#75261f', 7)
    rect(body, 0, 0, width, height, gold, 7)
  }
  const button = rect(body, 1, 1, width - 2, height - 2, primary ? red : teal, 6)
  if (primary) {
    for (const dx of [19, width - 19]) {
      body.polygon([dx - 4, height / 2, dx, height / 2 - 4, dx + 4, height / 2, dx, height / 2 + 4], { color: gold })
    }
  }
  const title = text(body, label, width / 2, height / 2 + 1, primary ? 20 : 15, primary ? paper : foam)
  actions.set(button, action)
  return title
}

export function target(actions: Actions, node: Rect2D, action: () => void, margin = 0) {
  if (margin) {
    node.hitArea = { contains: (x, y) => x >= -margin && y >= -margin && x < node.width + margin && y < node.height + margin }
  }
  actions.set(node, action)
}
