import { expect, it } from 'vitest'
import { Container2D, createSpriteAnimation, createSpriteAtlas } from './index'

it('selects non-uniform source rectangles by name and plays the authored order on the same image', () => {
  const image = { width: 12, height: 8 }
  const atlas = createSpriteAtlas(image, {
    frames: {
      idle: { frame: { x: 1, y: 2, w: 4, h: 5 }, sourceSize: { w: 4, h: 5 }, spriteSourceSize: { x: 0, y: 0 } },
      lit: { frame: { x: 8, y: 1, w: 3, h: 6 } },
    },
    animations: { blink: ['lit', 'idle', 'lit'] },
    meta: { scale: '2' },
  })
  const stage = new Container2D()
  const sprite = stage.sprite({ width: 1, height: 1 }, { anchorX: 0.5, anchorY: 1 })
  const blink = createSpriteAnimation(sprite, atlas.animation('blink'), { fps: 4 })
  expect(sprite.image).toBe(image)
  expect(sprite.frame).toEqual({ x: 8, y: 1, width: 3, height: 6, resolution: 2 })
  expect(stage.hitTest(-0.9, -2)).toBeUndefined()
  expect(stage.hitTest(0, -2.75)).toBe(sprite)
  blink.play()
  blink.update(0.25)
  expect(sprite.frame).toEqual({ x: 1, y: 2, width: 4, height: 5, resolution: 2 })
  expect(stage.hitTest(-0.9, -2)).toBe(sprite)
  expect(stage.hitTest(0, -2.75)).toBeUndefined()
  blink.update(0.25)
  expect(sprite.frame).toBe(atlas.frame('lit'))
  expect(stage.hitTest(0, -2.75)).toBe(sprite)
})

it('uses atlas milliseconds for authored holds and fps for frames without usable timing', () => {
  const image = { width: 6, height: 2 }
  const atlas = createSpriteAtlas(image, {
    frames: {
      hold: { frame: { x: 0, y: 0, w: 2, h: 2 }, duration: 150 },
      blink: { frame: { x: 2, y: 0, w: 2, h: 2 }, duration: 40 },
      rest: { frame: { x: 4, y: 0, w: 2, h: 2 } },
    },
    animations: { step: ['hold', 'blink', 'rest'] },
  })
  const sprite = new Container2D().sprite(atlas.image)
  const clip = createSpriteAnimation(sprite, atlas.animation('step'), { fps: 20, loop: false })
  clip.play()
  clip.update(0.149)
  expect(sprite.frame).toBe(atlas.frame('hold'))
  clip.update(0.001)
  expect(sprite.frame).toBe(atlas.frame('blink'))
  clip.update(0.039)
  expect(sprite.frame).toBe(atlas.frame('blink'))
  clip.update(0.001)
  expect(sprite.frame).toBe(atlas.frame('rest'))
  clip.update(0.049)
  expect(clip.playing).toBe(true)
  clip.update(0.001)
  expect(clip.playing).toBe(false)

  const uniform = createSpriteAnimation(sprite, atlas.animation('step'), { fps: 20, useFrameDurations: false })
  uniform.play()
  uniform.update(0.05)
  expect(sprite.frame).toBe(atlas.frame('blink'))
  uniform.update(0.05)
  expect(sprite.frame).toBe(atlas.frame('rest'))
})

it.each([0, -10, '150', Infinity, 1e-15, Number.MAX_VALUE])('falls back to fps for an invalid atlas duration (%s)', (duration) => {
  const image = { width: 6, height: 2 }
  const atlas = createSpriteAtlas(image, {
    frames: {
      intro: { frame: { x: 0, y: 0, w: 2, h: 2 }, duration: 150 },
      dot: { frame: { x: 2, y: 0, w: 2, h: 2 }, duration },
    },
    animations: { pulse: ['intro', 'dot'] },
  })
  const clip = createSpriteAnimation(new Container2D().sprite(image), atlas.animation('pulse'), { fps: 10, loop: false })
  clip.play()
  clip.update(0.15)
  expect(clip.currentFrame).toBe(1)
  clip.update(0.099)
  expect(clip.playing).toBe(true)
  clip.update(0.001)
  expect(clip.playing).toBe(false)
})

it('positions each animation frame on its authored anchor unless an axis is overridden', () => {
  const anchor = { x: 0.5, y: 1 }
  const image = { width: 16, height: 6 }
  const atlas = createSpriteAtlas(image, {
    meta: { scale: '2' },
    frames: {
      down: { frame: { x: 0, y: 0, w: 8, h: 6 }, anchor },
      away: { frame: { x: 8, y: 0, w: 8, h: 6 }, anchor: { x: -0.5, y: 0.5 } },
      plain: { frame: { x: 0, y: 0, w: 8, h: 6 } },
    },
    animations: { step: ['down', 'away', 'plain'] },
  })
  anchor.x = 0
  const stage = new Container2D()
  const sprite = stage.sprite(image)
  const step = createSpriteAnimation(sprite, atlas.animation('step'))
  expect(stage.hitTest(-1, -2)).toBe(sprite)
  expect(stage.hitTest(0, 0)).toBeUndefined()

  sprite.anchorX = 0
  step.seek(1)
  expect(stage.hitTest(1, -1)).toBe(sprite)
  expect(stage.hitTest(1, -2)).toBeUndefined()
  sprite.anchorX = undefined
  expect(stage.hitTest(1, -1)).toBeUndefined()
  expect(stage.hitTest(3, -1)).toBe(sprite)

  step.seek(2)
  expect(stage.hitTest(0, 0)).toBe(sprite)
  expect(stage.hitTest(3, -1)).toBeUndefined()
})

it.each([null, [0.5, 1], { x: 0.5 }, { x: '0.5', y: 1 }, { x: 0.5, y: Infinity }])('ignores an unusable authored anchor without dropping the frame (%j)', (anchor) => {
  const image = { width: 6, height: 6 }
  const atlas = createSpriteAtlas(image, { frames: { tile: { frame: { x: 0, y: 0, w: 6, h: 6 }, anchor } } })
  const stage = new Container2D()
  const sprite = stage.sprite(image, { frame: atlas.frame('tile') })
  expect(stage.hitTest(-1, -1)).toBeUndefined()
  expect(stage.hitTest(5, 5)).toBe(sprite)
})

it.each([0, -2, Infinity, '2x', '', null, '1e-308'])('preserves source-pixel sizing when meta.scale is invalid or would overflow (%s)', (scale) => {
  const atlas = createSpriteAtlas({ width: 6, height: 6 }, { meta: { scale }, frames: { dot: { frame: { x: 2, y: 2, w: 4, h: 4 } } } })
  const stage = new Container2D()
  const sprite = stage.sprite(atlas.image, { frame: atlas.frame('dot') })
  expect(stage.hitTest(3.9, 3.9)).toBe(sprite)
  expect(stage.hitTest(4, 4)).toBeUndefined()
})

it.each([0, 1e-308])('rejects invalid resolution overrides even when atlas metadata is valid (%s)', (resolution) => {
  const data = { meta: { scale: 2 }, frames: { dot: { frame: { x: 0, y: 0, w: 2, h: 2 } } } }
  expect(() => createSpriteAtlas({ width: 2, height: 2 }, data, { resolution })).toThrow('resolution')
})

it('keeps shared atlas descriptors unchanged without taking ownership of the native image', () => {
  const image = { width: 8, height: 8 }
  const atlas = createSpriteAtlas(image, {
    frames: { idle: { frame: { x: 0, y: 0, w: 4, h: 4 } } },
    animations: { blink: ['idle'] },
  })
  const blink = atlas.animation('blink')
  expect(() => Object.assign(atlas.frame('idle'), { x: 100 })).toThrow(TypeError)
  expect(Reflect.set(blink[0], 'image', null)).toBe(false)
  expect(Reflect.set(blink, '0', null)).toBe(false)
  expect(Object.isFrozen(image)).toBe(false)
  expect(blink[0].frame).toEqual({ x: 0, y: 0, width: 4, height: 4 })
})

it('distinguishes authored names from object properties', () => {
  const metadata: unknown = JSON.parse('{"frames":{"__proto__":{"frame":{"x":0,"y":0,"w":1,"h":1}}},"animations":{"constructor":["__proto__"]}}')
  const atlas = createSpriteAtlas({ width: 1, height: 1 }, metadata)
  expect(atlas.animation('constructor')[0].frame).toBe(atlas.frame('__proto__'))
  expect(() => atlas.frame('toString')).toThrow('Unknown sprite atlas frame')
  expect(() => atlas.animation('toString')).toThrow('Unknown sprite atlas animation')
})

it.each([
  [{ frame: { x: 10, y: 1, w: 3, h: 1 } }, 'invalid bounds'],
  [{ frame: { x: 0, y: 0, w: 1.5, h: 1 } }, 'invalid bounds'],
  [{ rotated: 'yes', frame: { x: 0, y: 0, w: 3, h: 1 } }, 'Invalid rotated flag'],
  [{ rotated: true, frame: { x: 10, y: 0, w: 2, h: 3 } }, 'invalid bounds'],
  [{ trimmed: true, frame: { x: 0, y: 0, w: 3, h: 1 } }, 'needs its original size'],
  [{ frame: { x: 0, y: 0, w: 3, h: 1 }, spriteSourceSize: { x: 1, y: 0 } }, 'does not fit its original frame'],
  [{ trimmed: false, frame: { x: 0, y: 0, w: 3, h: 1 }, sourceSize: { w: 8, h: 8 } }, 'does not fit its original frame'],
  [{ frame: { x: 0, y: 0, w: 3, h: 1 }, sourceSize: { w: 6, h: 5 }, spriteSourceSize: { x: 1, y: 0, w: 2 } }, 'Invalid trim rectangle'],
])('rejects unsupported or invalid frame metadata %j', (frame, error) => {
  expect(() => createSpriteAtlas({ width: 12, height: 8 }, { frames: { flame: frame } })).toThrow(error)
})

it('retains implicit trim offsets and allows a known original size with a default top-left offset', () => {
  const atlas = createSpriteAtlas({ width: 12, height: 8 }, {
    frames: {
      implicit: { frame: { x: 1, y: 2, w: 3, h: 2 }, sourceSize: { w: 8, h: 6 }, spriteSourceSize: { x: 2, y: 3, w: 3, h: 2 } },
      atOrigin: { frame: { x: 8, y: 1, w: 3, h: 1 }, trimmed: true, sourceSize: { w: 8, h: 6 } },
    },
    animations: { motion: ['implicit', 'atOrigin'] },
  })
  const implicit = atlas.animation('motion')[0].frame
  expect(implicit).toEqual({
    x: 1,
    y: 2,
    width: 3,
    height: 2,
    trim: { offsetX: 2, offsetY: 3, originalWidth: 8, originalHeight: 6 },
  })
  expect(atlas.frame('atOrigin').trim).toEqual({ offsetX: 0, offsetY: 0, originalWidth: 8, originalHeight: 6 })
  expect(() => Object.assign(implicit?.trim ?? {}, { offsetX: 0 })).toThrow(TypeError)
})

it('swaps packed dimensions but preserves upright trim metadata and valid image edges', () => {
  const atlas = createSpriteAtlas({ width: 12, height: 8 }, {
    frames: {
      edge: { rotated: true, frame: { x: 7, y: 5, w: 3, h: 5 } },
      trimmed: {
        rotated: true,
        trimmed: true,
        frame: { x: 0, y: 0, w: 3, h: 5 },
        sourceSize: { w: 8, h: 9 },
        spriteSourceSize: { x: 2, y: 1, w: 3, h: 5 },
      },
    },
    animations: { turn: ['trimmed', 'edge'] },
  })
  expect(atlas.frame('edge')).toEqual({ x: 7, y: 5, width: 5, height: 3, rotated: true })
  expect(atlas.animation('turn')[0].frame).toEqual({
    x: 0,
    y: 0,
    width: 5,
    height: 3,
    rotated: true,
    trim: { offsetX: 2, offsetY: 1, originalWidth: 8, originalHeight: 9 },
  })
})

it('rejects animation references to frames absent from the source atlas', () => {
  expect(() => createSpriteAtlas({ width: 12, height: 8 }, {
    frames: { flame: { frame: { x: 0, y: 0, w: 1, h: 1 } } },
    animations: { blink: ['flame', 'constructor'] },
  })).toThrow('Invalid frame reference in sprite atlas animation: blink')
})
