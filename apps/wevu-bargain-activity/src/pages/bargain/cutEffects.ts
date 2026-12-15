import type { SceneSize } from '@wevu/pixijs'
import type { Container2D } from '@wevu/pixijs/2d'
import { createKeyframeTrack } from '@wevu/pixijs'
import { Rect2D } from '@wevu/pixijs/2d'

const sparkOpacity = createKeyframeTrack([
  { at: 0, value: 1, ease: t => t * (2 - t) },
  { at: 1, value: 0 },
])

/** 复用切痕和碎片节点，绘制单刀反馈或最后一刀的散射。 */
export function createCutEffects(stage: Container2D) {
  let width = 0
  let height = 0
  let size = 0
  const cut = stage.group({ visible: false, pickable: false })
  const glow = cut.rect({ width: 0, height: 14, color: '#9ef79f', alpha: 0.24 })
  const streak = cut.rect({ width: 0, height: 4, color: '#f3ffb0' })
  const sparks = Array.from({ length: 22 }, (_, index) => {
    const particle = new Rect2D(index % 3 === 0 ? 7 : 4, 4, index % 2 ? '#e9ff91' : '#58dfaf')
    stage.addChild(particle)
    return { particle, angle: index * 2.4, reach: 0.17 + (index % 6) * 0.063 }
  })

  function draw(phase: number, final: boolean, count: number) {
    const active = phase < 1
    const angle = count % 2 ? -0.42 : 0.42
    const fade = (1 - phase) ** 1.6
    const sparkAlpha = sparkOpacity(phase)
    const middleY = height / 2 + (phase - 0.3) * height * 0.1
    cut.visible = active
    cut.x = width / 2 + (phase - 0.25) * size * 0.24
    cut.y = middleY
    cut.rotation = angle
    cut.alpha = fade
    for (const [index, { particle, angle: direction, reach }] of sparks.entries()) {
      particle.visible = active && (final || index < 12)
      const distance = (0.08 + phase * reach) * size * (final ? 1.45 : 1)
      particle.x = width / 2 + Math.cos(direction) * distance
      particle.y = middleY + Math.sin(direction) * distance + phase * phase * 16
      particle.rotation = direction + phase * 3
      particle.alpha = sparkAlpha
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
      streak.pivotX = streak.width / 2
      glow.pivotX = glow.width / 2
    },
  }
}
