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

it.each(['array', 'hash'])('plays exported frame tags by range and direction (%s)', (format) => {
  const image = { width: 4, height: 1 }
  const entries = ['z.png', 'b.png', 'c.png', 'a.png'].map((filename, x) => ({
    filename,
    frame: { x, y: 0, w: 1, h: 1 },
    duration: (x + 1) * 50,
  }))
  const frames = format === 'array' ? entries : Object.fromEntries(entries.map(entry => [entry.filename, entry]))
  const atlas = createSpriteAtlas(image, {
    frames,
    meta: {
      frameTags: [
        { name: 'forward', from: 1, to: 3, direction: 'forward' },
        { name: 'reverse', from: 1, to: 3, direction: 'reverse' },
        { name: 'bounce', from: 1, to: 3, direction: 'pingpong' },
        { name: 'reverseBounce', from: 1, to: 3, direction: 'pingpong_reverse' },
        { name: 'one', from: 2, to: 2, direction: 'pingpong' },
        { name: 'two', from: 1, to: 2, direction: 'pingpong_reverse' },
      ],
    },
  })
  const indices = (name: string) => atlas.animation(name).map(({ frame }) => frame?.x)
  expect(indices('forward')).toEqual([1, 2, 3])
  expect(indices('reverse')).toEqual([3, 2, 1])
  expect(indices('bounce')).toEqual([1, 2, 3, 2])
  expect(indices('reverseBounce')).toEqual([3, 2, 1, 2])
  expect(indices('one')).toEqual([2])
  expect(indices('two')).toEqual([2, 1])
  const sprite = new Container2D().sprite(image)
  const animation = createSpriteAnimation(sprite, atlas.animation('reverseBounce'))
  animation.play()
  animation.update(0.199)
  expect(sprite.frame).toBe(atlas.frame('a.png'))
  animation.update(0.001)
  expect(sprite.frame).toBe(atlas.frame('c.png'))
})

it('leaves explicit named sequences in charge without letting malformed tags drop a usable atlas', () => {
  const atlas = createSpriteAtlas({ width: 2, height: 1 }, {
    frames: [
      { filename: '10', frame: { x: 0, y: 0, w: 1, h: 1 } },
      { filename: '2', frame: { x: 1, y: 0, w: 1, h: 1 } },
    ],
    animations: { manual: ['2', '2', '10'] },
    meta: {
      frameTags: [
        null,
        { name: 'manual', from: 0, to: 1, direction: 'forward' },
        { name: 'overflow', from: 0, to: 2 },
        { name: 'fractional', from: 0.5, to: 1 },
        { name: 'unknownDirection', from: 0, to: 1, direction: 'sideways' },
        { name: 'ordered', from: 0, to: 1 },
        { name: 'ordered', from: 1, to: 1 },
      ],
    },
  })
  expect(atlas.animation('manual').map(frame => frame.frame)).toEqual([atlas.frame('2'), atlas.frame('2'), atlas.frame('10')])
  expect(atlas.animation('ordered').map(frame => frame.frame)).toEqual([atlas.frame('10'), atlas.frame('2')])
  for (const invalid of ['overflow', 'fractional', 'unknownDirection']) {
    expect(() => atlas.animation(invalid)).toThrow(`Unknown sprite atlas animation: ${invalid}`)
  }
})

it('rejects ambiguous or unnamed array frames instead of writing to the wrong sprite', () => {
  const image = { width: 1, height: 1 }
  const frame = { x: 0, y: 0, w: 1, h: 1 }
  expect(() => createSpriteAtlas(image, { frames: [{ frame }] })).toThrow('needs a filename')
  expect(() => createSpriteAtlas(image, {
    frames: [{ filename: 'dot', frame }, { filename: 'dot', frame }],
  })).toThrow('Duplicate sprite atlas filename: dot')
})

it('does not guess tag order when JSON Hash keys move index names before other filenames', () => {
  const data = JSON.parse('{"frames":{"walk0":{"frame":{"x":0,"y":0,"w":1,"h":1}},"walk1":{"frame":{"x":1,"y":0,"w":1,"h":1}},"2":{"frame":{"x":2,"y":0,"w":1,"h":1}}},"meta":{"frameTags":[{"name":"walk","from":0,"to":1}]}}')
  const image = { width: 3, height: 1 }
  const atlas = createSpriteAtlas(image, data)
  expect(atlas.frame('2').x).toBe(2)
  expect(() => atlas.animation('walk')).toThrow('use JSON Array or explicit animations')
  const explicit = createSpriteAtlas(image, { ...data, animations: { walk: ['walk0', 'walk1'] } })
  expect(explicit.animation('walk').map(({ frame }) => frame?.x)).toEqual([0, 1])
})

it.each(['02', '4294967295'])('keeps tag order when %s is the first non-index key', (filename) => {
  const atlas = createSpriteAtlas({ width: 2, height: 1 }, {
    frames: {
      [filename]: { frame: { x: 0, y: 0, w: 1, h: 1 } },
      next: { frame: { x: 1, y: 0, w: 1, h: 1 } },
    },
    meta: { frameTags: [{ name: 'all', from: 0, to: 1 }] },
  })
  expect(atlas.animation('all').map(({ frame }) => frame?.x)).toEqual([0, 1])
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
  [{
    rotated: true,
    frame: { x: 0, y: 0, w: 3, h: 5 },
    sourceSize: { w: 8, h: 9 },
    spriteSourceSize: { x: 2, y: 1, w: 5, h: 5 },
  }, 'Invalid trim rectangle'],
  [{
    rotated: true,
    frame: { x: 0, y: 0, w: 3, h: 5 },
    sourceSize: { w: 6, h: 5 },
    spriteSourceSize: { x: 2, y: 1, w: 5, h: 3 },
  }, 'does not fit its original frame'],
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

it.each([{ w: 3, h: 5 }, { w: 5, h: 3 }, { w: 5 }, { h: 3 }, {}])('preserves upright trim geometry with rotated metadata size %j', (size) => {
  const atlas = createSpriteAtlas({ width: 12, height: 8 }, {
    frames: {
      edge: { rotated: true, frame: { x: 7, y: 5, w: 3, h: 5 } },
      trimmed: {
        rotated: true,
        trimmed: true,
        frame: { x: 0, y: 0, w: 3, h: 5 },
        sourceSize: { w: 8, h: 9 },
        spriteSourceSize: { x: 2, y: 1, ...size },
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

it.each([
  { x: 0, y: 0, original: { w: 5, h: 3 }, offset: { x: 0, y: 0 } },
  { x: 0, y: 0, original: { w: 8, h: 4 }, offset: { x: 2, y: 1 } },
  { x: 9, y: 3, original: { w: 8, h: 9 }, offset: { x: 2, y: 1 } },
])('uses packed frame dimensions when only that rotated crop fits %j', ({ x, y, original, offset }) => {
  const atlas = createSpriteAtlas({ width: 12, height: 8 }, {
    frames: {
      tile: {
        frame: { x, y, w: 3, h: 5 },
        rotated: true,
        trimmed: true,
        sourceSize: original,
        spriteSourceSize: offset,
      },
    },
  })
  const frame = atlas.frame('tile')
  expect(frame).toMatchObject({ x, y, width: 3, height: 5, rotated: true })
  expect(frame.trim).toEqual(offset.x === 0
    ? undefined
    : { offsetX: offset.x, offsetY: offset.y, originalWidth: original.w, originalHeight: original.h })
  const stage = new Container2D()
  const sprite = stage.sprite(atlas.image, { frame })
  expect(stage.hitTest(original.w - 1, original.h - 1)).toBe(sprite)
  expect(stage.hitTest(original.w, original.h - 1)).toBeUndefined()
  expect(stage.hitTest(original.w - 1, original.h)).toBeUndefined()
})

it('rejects animation references to frames absent from the source atlas', () => {
  expect(() => createSpriteAtlas({ width: 12, height: 8 }, {
    frames: { flame: { frame: { x: 0, y: 0, w: 1, h: 1 } } },
    animations: { blink: ['flame', 'constructor'] },
  })).toThrow('Invalid frame reference in sprite atlas animation: blink')
})
