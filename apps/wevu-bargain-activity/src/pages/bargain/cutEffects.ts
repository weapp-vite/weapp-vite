import type { SceneSize } from '@wevu/graphics'
import type { Container2D } from '@wevu/graphics/2d'
import { Rect2D } from '@wevu/graphics/2d'

/** 复用切痕和碎片节点，绘制单刀反馈或最后一刀的散射。 */
export function createCutEffects(stage: Container2D) {
  let width = 0
  let height = 0
  let size = 0
  const streak = new Rect2D(0, 4, '#f3ffb0')
  const glow = new Rect2D(0, 14, '#9ef79f')
  stage.addChild(glow)
  stage.addChild(streak)
  const sparks = Array.from({ length: 22 }, (_, index) => {
    const particle = new Rect2D(index % 3 === 0 ? 7 : 4, 4, index % 2 ? '#e9ff91' : '#58dfaf')
    stage.addChild(particle)
    return { particle, angle: index * 2.4, reach: 0.17 + (index % 6) * 0.063 }
  })

  function draw(phase: number, final: boolean, count: number) {
    const active = phase < 1
    const angle = count % 2 ? -0.42 : 0.42
    const fade = (1 - phase) ** 1.6
    const middleY = height / 2 + (phase - 0.3) * height * 0.1
    for (const line of [glow, streak]) {
      line.visible = active
      line.x = width / 2 - Math.cos(angle) * line.width / 2 + (phase - 0.25) * size * 0.24
      line.y = middleY - Math.sin(angle) * line.width / 2
      line.rotation = angle
      line.alpha = fade * (line === glow ? 0.24 : 1)
    }
    for (const [index, { particle, angle: direction, reach }] of sparks.entries()) {
      particle.visible = active && (final || index < 12)
      const distance = (0.08 + phase * reach) * size * (final ? 1.45 : 1)
      particle.x = width / 2 + Math.cos(direction) * distance
      particle.y = middleY + Math.sin(direction) * distance + phase * phase * 16
      particle.rotation = direction + phase * 3
      particle.alpha = (1 - phase) * (1 - phase)
    }
  }

  return {
    draw,
    resize(layout: SceneSize) {
      width = layout.width
      height = layout.height
      size = Math.min(width, height)
      streak.width = size * 1.23
      glow.width = size * 1.16
    },
  }
}
