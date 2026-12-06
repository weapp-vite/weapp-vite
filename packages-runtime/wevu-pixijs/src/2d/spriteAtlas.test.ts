import { expect, it } from 'vitest'
import { createSpriteAnimation, createSpriteAtlas, Sprite2D } from './index'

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
  const sprite = new Sprite2D({ width: 1, height: 1 })
  const blink = createSpriteAnimation(sprite, atlas.animation('blink'), { fps: 4 })
  expect(sprite.image).toBe(image)
  expect(sprite.frame).toEqual({ x: 8, y: 1, width: 3, height: 6 })
  blink.play()
  blink.update(0.25)
  expect(sprite.frame).toEqual({ x: 1, y: 2, width: 4, height: 5 })
  blink.update(0.25)
  expect(sprite.frame).toBe(atlas.frame('lit'))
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
  [{ rotated: true, frame: { x: 0, y: 0, w: 3, h: 1 } }, 'unrotated and untrimmed'],
  [{ trimmed: true, frame: { x: 0, y: 0, w: 3, h: 1 } }, 'unrotated and untrimmed'],
  [{ frame: { x: 0, y: 0, w: 3, h: 1 }, sourceSize: { w: 8, h: 8 } }, 'unrotated and untrimmed'],
  [{ frame: { x: 0, y: 0, w: 3, h: 1 }, spriteSourceSize: { x: 1, y: 0 } }, 'unrotated and untrimmed'],
])('rejects unsupported or invalid frame metadata %j', (frame, error) => {
  expect(() => createSpriteAtlas({ width: 12, height: 8 }, { frames: { flame: frame } })).toThrow(error)
})

it('rejects animation references to frames absent from the source atlas', () => {
  expect(() => createSpriteAtlas({ width: 12, height: 8 }, {
    frames: { flame: { frame: { x: 0, y: 0, w: 1, h: 1 } } },
    animations: { blink: ['flame', 'constructor'] },
  })).toThrow('Invalid frame reference in sprite atlas animation: blink')
})
