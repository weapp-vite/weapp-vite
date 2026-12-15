import type { HitTarget2D } from './index'
import { describe, expect, it, vi } from 'vitest'
import { createTapGesture } from '../game'
import { Container2D, createRenderer2D, Rect2D, Sprite2D } from './index'

function testRenderer(throwOnDraw = true) {
  const frame: { color: string, alpha: number }[] = []
  const stack: { globalAlpha: number, fillStyle: string, globalCompositeOperation: string }[] = []
  const drawError = new Error('Native image drawing failed')
  const context = {
    globalAlpha: 0.25,
    fillStyle: 'black',
    globalCompositeOperation: 'copy',
    save() {
      const { globalAlpha, fillStyle, globalCompositeOperation } = this
      stack.push({ globalAlpha, fillStyle, globalCompositeOperation })
    },
    restore() {
      Object.assign(this, stack.pop())
    },
    setTransform: vi.fn(),
    transform: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    fill() {
      frame.push({ color: this.fillStyle, alpha: this.globalAlpha })
    },
    rect: vi.fn(),
    clip: vi.fn(),
    clearRect() {
      frame.length = 0
    },
    fillRect() {
      frame.push({ color: this.fillStyle, alpha: this.globalAlpha })
    },
    fillText: vi.fn(),
    drawImage: vi.fn(() => {
      if (throwOnDraw) {
        throw drawError
      }
    }),
  }
  const renderer = createRenderer2D({ width: 16, height: 16, getContext: () => context })
  return { renderer, context, frame, stack, drawError }
}

describe('createRenderer2D', () => {
  it('redraws edited polygon vertices on hosts without Path2D and preserves underlying hits', () => {
    const { renderer, frame, context } = testRenderer()
    const target = renderer.stage.rect({ width: 12, height: 12, color: 'blue' })
    const layer = renderer.stage.group({ alpha: 0.5 })
    const points = [1, 1, 10, 2, 5, 8]
    const triangle = layer.polygon(points, { color: 'red' })
    renderer.render()
    expect(renderer.stage.hitTest(5, 4)).toBe(target)
    expect(frame).toEqual([{ color: 'blue', alpha: 1 }, { color: 'red', alpha: 0.5 }])
    expect(context.moveTo).toHaveBeenCalledWith(1, 1)
    expect(context.lineTo.mock.calls).toEqual([[10, 2], [5, 8]])
    points[5] = 11
    triangle.color = 'green'
    renderer.render()
    expect(context.lineTo).toHaveBeenLastCalledWith(5, 11)
    expect(frame[1]).toEqual({ color: 'green', alpha: 0.5 })
    for (const incomplete of [[0, 1, 2, 3], [0, 1, 2, 3, 4, 5, 6]]) {
      triangle.points = incomplete
      renderer.render()
      expect(frame).toEqual([{ color: 'blue', alpha: 1 }])
    }
  })

  it('rejects cycles without detaching the existing tree, then reparents and appends children', () => {
    const { renderer, frame } = testRenderer()
    const first = new Container2D()
    const second = new Container2D()
    const nested = new Container2D()
    const blue = new Rect2D(1, 1, 'blue')
    renderer.stage.addChild(first)
    renderer.stage.addChild(second)
    first.addChild(nested)
    nested.addChild(new Rect2D(1, 1, 'red'))
    first.addChild(new Rect2D(1, 1, 'green'))
    second.addChild(blue)

    expect(() => nested.addChild(first)).toThrow()
    expect(() => nested.addChild(nested)).toThrow()
    const proxy = new Proxy(nested, {})
    expect(() => nested.addChild(proxy)).toThrow('reactive proxy')
    expect(() => first.removeChild(proxy)).toThrow('reactive proxy')
    expect(() => proxy.addChild(blue)).toThrow('reactive proxy')
    renderer.render()
    expect(frame.map(draw => draw.color)).toEqual(['red', 'green', 'blue'])

    second.addChild(nested)
    first.removeChild(nested)
    second.addChild(blue)
    renderer.render()
    expect(frame.map(draw => draw.color)).toEqual(['green', 'red', 'blue'])

    second.removeChild(nested)
    renderer.render()
    expect(frame.map(draw => draw.color)).toEqual(['green', 'blue'])
  })

  it('propagates a native draw error without leaking any scene or frame state', () => {
    const { renderer, context, frame, stack, drawError } = testRenderer()
    const nested = new Container2D()
    nested.alpha = 0.5
    nested.blendMode = 'screen'
    renderer.stage.addChild(nested)
    const sprite = new Sprite2D({ width: 2, height: 2 })
    sprite.alpha = 0.5
    sprite.blendMode = 'lighter'
    nested.addChild(sprite)
    context.drawImage.mockImplementationOnce(() => {
      expect(context.globalCompositeOperation).toBe('lighter')
      throw drawError
    })

    expect(() => renderer.render()).toThrow(drawError)
    expect(stack).toEqual([])
    expect(context).toMatchObject({ globalAlpha: 0.25, fillStyle: 'black', globalCompositeOperation: 'copy' })

    nested.removeChild(sprite)
    const rect = new Rect2D(1, 1, 'red')
    rect.alpha = 0.5
    nested.addChild(rect)
    renderer.render()
    expect(frame).toEqual([{ color: 'red', alpha: 0.25 }])
  })

  it('keeps drawing scaled sprites on hosts with no image smoothing control', () => {
    const { context } = testRenderer(false)
    Object.preventExtensions(context)
    const renderer = createRenderer2D({ width: 16, height: 16, getContext: () => context }, { scaleMode: 'nearest' })
    const image = { width: 2, height: 2 }
    renderer.stage.sprite(image, { width: 8, height: 10 })
    renderer.render()
    expect(context.drawImage).toHaveBeenCalledExactlyOnceWith(image, 0, 0, 8, 10)
    expect('imageSmoothingEnabled' in context).toBe(false)
  })

  it('draws on a Canvas host without composition support without leaking a mode into later draws', () => {
    const seen: unknown[] = []
    const context = {
      save() {},
      restore() {},
      setTransform() {},
      clearRect() {},
      fillRect() {
        seen.push(Reflect.get(this, 'globalCompositeOperation'))
      },
    }
    const { stage, render } = createRenderer2D({ width: 16, height: 16, getContext: () => context })
    stage.group({ blendMode: 'lighter' }).rect({ width: 4, height: 4, color: '#f00' })
    stage.rect({ width: 4, height: 4, color: '#00f', blendMode: 'source-over' })
    render()
    expect(seen).toEqual([undefined, undefined])
    expect(context).not.toHaveProperty('globalCompositeOperation')
  })

  it('draws only the requested image region and uses the same region for default hits', () => {
    const { renderer, context } = testRenderer(false)
    const image = { width: 32, height: 24 }
    const sprite = renderer.stage.sprite(image, { frame: { x: 10, y: 2, width: 8, height: 6 } })
    renderer.render()
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 10, 2, 8, 6, 0, 0, 8, 6)
    expect(renderer.stage.hitTest(7, 5)).toBe(sprite)
    expect(renderer.stage.hitTest(8, 5)).toBeUndefined()

    sprite.width = 12
    sprite.height = 3
    renderer.render()
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 10, 2, 8, 6, 0, 0, 12, 3)
    expect(renderer.stage.hitTest(11, 2)).toBe(sprite)
    sprite.frame = { x: 30, y: 0, width: 8, height: 6 }
    expect(renderer.stage.hitTest(1, 1)).toBeUndefined()
    renderer.render()
    expect(context.drawImage).toHaveBeenCalledTimes(2)
  })

  it('keeps asymmetric slice corners at their original size, then shrinks them uniformly when the panel is narrow', () => {
    const { renderer, context } = testRenderer(false)
    const image = { width: 12, height: 8 }
    const panel = renderer.stage.sprite(image, {
      width: 30,
      height: 18,
      anchorX: 0.5,
      anchorY: 0.5,
      slice: { left: 2, right: 4, top: 2, bottom: 2 },
    })
    renderer.render()
    expect(context.drawImage.mock.calls).toHaveLength(9)
    expect(context.drawImage).toHaveBeenNthCalledWith(1, image, 0, 0, 2, 2, -15, -9, 2, 2)
    expect(context.drawImage).toHaveBeenNthCalledWith(5, image, 2, 2, 6, 4, -13, -7, 24, 14)
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 8, 6, 4, 2, 11, 7, 4, 2)
    expect(renderer.stage.hitTest(-15, -9)).toBe(panel)
    expect(renderer.stage.hitTest(15, 0)).toBeUndefined()

    panel.width = 3
    context.drawImage.mockClear()
    renderer.render()
    expect(context.drawImage.mock.calls).toHaveLength(6)
    expect(context.drawImage).toHaveBeenNthCalledWith(1, image, 0, 0, 2, 2, -1.5, -9, 1, 1)
    expect(context.drawImage).toHaveBeenNthCalledWith(2, image, 8, 0, 4, 2, -0.5, -9, 2, 1)
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 8, 6, 4, 2, -0.5, 8, 2, 1)
  })

  it.each([
    { left: -1 },
    { top: Number.NaN },
    { left: 3, right: 5 },
    { bottom: 12 },
    { right: '2' as unknown as number },
  ])('rejects a slice without a valid source center: %j', (slice) => {
    const { renderer, context } = testRenderer(false)
    const panel = renderer.stage.sprite({ width: 8, height: 8 }, { slice })
    expect(() => renderer.render()).toThrow(/leave a stretchable center/)
    expect(context.drawImage).not.toHaveBeenCalled()
    panel.slice = undefined
    renderer.render()
    expect(context.drawImage).toHaveBeenCalledExactlyOnceWith(panel.image, 0, 0, 8, 8)
  })

  it('uses the original trimmed frame bounds for picking and scales the offset per axis', () => {
    const { renderer, context } = testRenderer(false)
    const image = { width: 32, height: 24 }
    const trim = { offsetX: 2, offsetY: 1, originalWidth: 6, originalHeight: 5 }
    const frame = { x: 11, y: 4, width: 2, height: 3, trim }
    const sprite = renderer.stage.sprite(image, { frame })
    renderer.render()
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 11, 4, 2, 3, 2, 1, 2, 3)
    expect(renderer.stage.hitTest(5, 0)).toBe(sprite)
    expect(renderer.stage.hitTest(6, 0)).toBeUndefined()

    sprite.width = 12
    sprite.height = 15
    renderer.render()
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 11, 4, 2, 3, 4, 3, 4, 9)
    expect(renderer.stage.hitTest(11, 14)).toBe(sprite)
    expect(renderer.stage.hitTest(12, 14)).toBeUndefined()

    sprite.frame = { ...frame, trim: { ...trim, offsetY: 3 } }
    renderer.render()
    expect(context.drawImage).toHaveBeenCalledTimes(2)
    expect(renderer.stage.hitTest(5, 2)).toBeUndefined()
  })

  it('uses upright picker dimensions and reverses packing rotation after scaling a trimmed frame', () => {
    const { renderer, context } = testRenderer(false)
    const image = { width: 32, height: 24 }
    const frame = { x: 5, y: 7, width: 5, height: 3, rotated: true }
    const sprite = renderer.stage.sprite(image, { frame })
    renderer.render()
    expect(context.transform).toHaveBeenLastCalledWith(0, -1, 1, 0, 0, 5)
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 5, 7, 5, 3, 0, 0, 5, 3)
    expect(renderer.stage.hitTest(2, 4)).toBe(sprite)
    expect(renderer.stage.hitTest(3, 2)).toBeUndefined()

    sprite.frame = { ...frame, resolution: 2, trim: { offsetX: 2, offsetY: 1, originalWidth: 8, originalHeight: 9 } }
    renderer.render()
    expect(context.transform).toHaveBeenLastCalledWith(0, -1, 1, 0, 1, 3)
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 5, 7, 5, 3, 0, 0, 2.5, 1.5)
    expect(renderer.stage.hitTest(3.75, 4)).toBe(sprite)
    expect(renderer.stage.hitTest(4, 4)).toBeUndefined()

    sprite.width = 16
    sprite.height = 27
    renderer.render()
    expect(context.transform).toHaveBeenLastCalledWith(0, -1, 1, 0, 4, 18)
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 5, 7, 5, 3, 0, 0, 15, 6)
    expect(renderer.stage.hitTest(15, 26)).toBe(sprite)
    expect(renderer.stage.hitTest(16, 26)).toBeUndefined()
  })

  it('positions a rotated crop around its anchor and picks using the same untrimmed origin', () => {
    const { renderer, context } = testRenderer(false)
    const image = { width: 32, height: 24 }
    const frame = { x: 5, y: 7, width: 5, height: 3, rotated: true, trim: { offsetX: 2, offsetY: 1, originalWidth: 8, originalHeight: 9 } }
    const sprite = renderer.stage.sprite(image, { frame, anchorX: 0.5, anchorY: 1, width: 16, height: 27 })
    renderer.render()
    expect(context.transform).toHaveBeenLastCalledWith(0, -1, 1, 0, -4, -9)
    expect(renderer.stage.hitTest(-8, -27)).toBe(sprite)
    expect(renderer.stage.hitTest(8, -1)).toBeUndefined()
    expect(renderer.stage.hitTest(0, 0)).toBeUndefined()

    sprite.frame = undefined
    sprite.anchorX = -0.5
    sprite.anchorY = 1.5
    renderer.render()
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 8, -40.5, 16, 27)
    expect(renderer.stage.hitTest(8, -40.5)).toBe(sprite)
    expect(renderer.stage.hitTest(7.99, -40.5)).toBeUndefined()
    expect(renderer.stage.hitTest(8, -13.5)).toBeUndefined()
  })

  it('replaces sprite bounds in anchor-local coordinates and falls through to the next visible node', () => {
    const stage = new Container2D()
    const underlay = stage.rect({ width: 100, height: 100, color: '#f00' })
    const group = stage.group({ x: 40, y: 40, rotation: Math.PI / 2, scaleX: -2 })
    const image = { width: 10, height: 10 }
    const sprite = group.sprite(image, {
      anchorX: 0.5,
      anchorY: 0.5,
      frame: { x: 1, y: 1, width: 2, height: 4, rotated: true, trim: { offsetX: 2, offsetY: 2, originalWidth: 10, originalHeight: 10 } },
      hitArea: { contains: (x, y) => ((x + 5) / 3) ** 2 + (y / 2) ** 2 <= 1 },
    })

    expect(stage.hitTest(40, 54)).toBe(sprite) // local (-7, 0), beyond the original sprite bounds
    expect(stage.hitTest(37, 46)).toBe(underlay) // local (-3, 3), inside the sprite bounds but not the ellipse
    image.width = 0
    expect(stage.hitTest(40, 54)).toBe(underlay)
    image.width = 10
    group.visible = false
    expect(stage.hitTest(40, 54)).toBe(underlay)
    group.visible = true
    sprite.hitArea = undefined
    expect(stage.hitTest(40, 54)).toBe(underlay)
    expect(stage.hitTest(37, 46)).toBe(sprite)
  })

  it('reads the current hit area of a translated rectangle', () => {
    const stage = new Container2D()
    const area = {
      padding: 4,
      contains(x: number, y: number) {
        return x >= -this.padding && x < 20 + this.padding && y >= 0 && y < 10
      },
    }
    const target = stage.rect({ x: 30, y: 30, width: 20, height: 10, color: '#fff', hitArea: area })
    expect(stage.hitTest(26, 34)).toBe(target)
    expect(stage.hitTest(25, 34)).toBeUndefined()
    area.padding = 6
    expect(stage.hitTest(25, 34)).toBe(target)
  })

  it('clips default rounded hits at live corners without replacing a custom hit area', () => {
    const stage = new Container2D()
    const lower = stage.rect({ width: 40, height: 40, color: 'red' })
    const button = stage.rect({ x: 22, y: 28, width: -12, height: -20, color: 'blue', cornerRadius: 40 })
    expect(stage.hitTest(11, 9)).toBe(lower)
    expect(stage.hitTest(11, 18)).toBe(button)
    expect(stage.hitTest(16, 9)).toBe(button)
    button.hitArea = { contains: (x, y) => x >= -14 && y >= -22 }
    expect(stage.hitTest(9, 9)).toBe(button)
    button.hitArea = undefined
    button.cornerRadius = Number.NaN
    expect(stage.hitTest(11, 9)).toBe(button)
    button.cornerRadius = 40
    button.width = -2
    expect(stage.hitTest(20.25, 8.25)).toBe(lower)
    expect(stage.hitTest(21, 8.25)).toBe(button)
  })

  it('rejects transparent corners even when edge coordinates dwarf the radius or the radius underflows', () => {
    const far = new Container2D()
    const left = -(2 ** 55)
    const wide = far.rect({ width: left, height: 4, cornerRadius: 1, color: '#fff' })
    expect(far.hitTest(left, 0)).toBeUndefined()
    expect(far.hitTest(left, 2)).toBe(wide)

    const tiny = new Container2D()
    const unit = Number.MIN_VALUE
    const small = tiny.rect({ width: 3 * unit, height: 3 * unit, cornerRadius: unit, color: '#fff' })
    expect(tiny.hitTest(0, 0)).toBeUndefined()
    small.cornerRadius = 4 * unit
    expect(tiny.hitTest(0, 0)).toBeUndefined()
    expect(tiny.hitTest(unit, 0)).toBe(small)
  })

  it('lets decorations and nested effect groups pass hits through without changing z order', () => {
    const stage = new Container2D()
    const button = stage.rect({ width: 80, height: 80, color: '#246' })
    const effects = stage.group({ x: 60, y: 20, scaleX: -2, pickable: false })
    const flash = effects.group().sprite({ width: 10, height: 10 }, {
      pickable: true,
      hitArea: { contains: (x, y) => x >= 0 && x < 10 && y >= 0 && y < 10 },
    })
    expect(stage.hitTest(56, 22)).toBe(button)
    effects.pickable = true
    expect(stage.hitTest(56, 22)).toBe(flash)
    flash.pickable = false
    expect(stage.hitTest(56, 22)).toBe(button)
    flash.pickable = undefined
    expect(stage.hitTest(56, 22)).toBe(flash)
  })

  it('filters only geometric matches, from the topmost candidate down', () => {
    const stage = new Container2D()
    const button = stage.rect({ width: 20, height: 20, color: '#fff' })
    const badge = stage.sprite({ width: 20, height: 20 })
    stage.rect({ width: 20, height: 20, color: '#555', hitArea: { contains: () => false } })
    stage.rect({ x: 18, width: 3, height: 3, color: '#000' })
    const seen: HitTarget2D[] = []
    expect(stage.hitTest(6, 6)).toBe(badge)
    expect(stage.hitTest(6, 6, (node) => {
      seen.push(node)
      return node === button
    })).toBe(button)
    expect(seen).toEqual([badge, button])
    expect(stage.hitTest(6, 6, () => false)).toBeUndefined()
    expect(stage.hitTest(6, 6, node => node === badge)).toBe(badge)
  })

  it('shares current opt-in depth order between rendering and picking', () => {
    const { renderer, frame } = testRenderer()
    const { stage } = renderer
    const panel = stage.rect({ width: 10, height: 10, color: 'blue', zIndex: 3 })
    const marker = stage.rect({ width: 10, height: 10, color: 'red' })
    expect(stage.hitTest(2, 2)).toBe(marker)
    stage.sortableChildren = true
    expect(stage.hitTest(2, 2)).toBe(panel)
    const proxy = new Proxy(panel, {})
    expect(() => {
      proxy.zIndex = -10
    }).toThrow('reactive proxy')
    expect(panel.zIndex).toBe(3)
    expect(stage.hitTest(2, 2, node => node !== panel)).toBe(marker)
    renderer.render()
    expect(frame.map(entry => entry.color)).toEqual(['red', 'blue'])
    panel.zIndex = -0.5
    expect(stage.hitTest(2, 2)).toBe(marker)
    renderer.render()
    expect(frame.map(entry => entry.color)).toEqual(['blue', 'red'])
  })

  it('breaks equal depths by mount order and restores that order when disabled', () => {
    const stage = new Container2D()
    const earlier = stage.rect({ width: 10, height: 10, color: 'blue', zIndex: Infinity })
    const later = stage.rect({ width: 10, height: 10, color: 'red', zIndex: -1 })
    stage.sortableChildren = true
    expect(stage.hitTest(2, 2)).toBe(earlier)
    stage.sortableChildren = false
    expect(stage.hitTest(2, 2)).toBe(later)
    stage.sortableChildren = true
    later.zIndex = Infinity
    stage.rect({ width: 10, height: 10, color: 'black', zIndex: -10 })
    expect(stage.hitTest(2, 2)).toBe(later)
    stage.addChild(earlier)
    expect(stage.hitTest(2, 2)).toBe(earlier)
    earlier.zIndex = Number.NaN
    expect(earlier.zIndex).toBe(0)
    expect(stage.hitTest(2, 2)).toBe(later)
  })

  it('keeps sorting metadata separate from game-specific fields on subclasses', () => {
    class Tile extends Rect2D {
      drawDepth = 21
    }
    class Group extends Container2D {
      sortingEnabled = true
    }
    const group = new Group()
    const tile = new Tile(8, 8, 'blue')
    expect(tile.zIndex).toBe(0)
    tile.zIndex = 4
    group.addChild(tile)
    const marker = group.rect({ width: 8, height: 8, color: 'red' })
    expect(group.hitTest(2, 2)).toBe(marker)
    group.sortableChildren = true
    expect(group.hitTest(2, 2)).toBe(tile)
    group.sortableChildren = false
    expect(tile.drawDepth).toBe(21)
    expect(group.sortingEnabled).toBe(true)
  })

  it('does not keep a removed or reparented node in a sorted pick list', () => {
    const stage = new Container2D()
    const first = stage.group({ sortableChildren: true })
    const second = stage.group({ sortableChildren: true })
    const moving = first.rect({ width: 8, height: 8, color: '#ef9', zIndex: 10 })
    const firstBase = first.rect({ width: 8, height: 8, color: '#849' })
    const secondTop = second.rect({ width: 8, height: 8, color: '#94d', zIndex: 5 })
    second.rect({ width: 8, height: 8, color: '#333' })
    expect(first.hitTest(2, 2)).toBe(moving)
    expect(second.hitTest(2, 2)).toBe(secondTop)
    second.addChild(moving)
    expect(first.hitTest(2, 2)).toBe(firstBase)
    expect(second.hitTest(2, 2)).toBe(moving)
    second.removeChild(moving)
    expect(second.hitTest(2, 2)).toBe(secondTop)
  })

  it('keeps enlarged hit areas inside a mutable local clip and lets lower siblings receive misses', () => {
    const stage = new Container2D()
    const underlay = stage.rect({ width: 100, height: 100, color: '#246' })
    const bounds = { x: 10, y: 3, width: -8, height: 6 }
    const clipped = stage.group({ x: 50, y: 40, rotation: 0.37, clipRect: bounds })
    const tile = clipped.rect({ width: 1, height: 1, color: '#fff', hitArea: { contains: () => true } })
    function pick(x: number, y: number) {
      const point = clipped.toGlobal(x, y)
      return stage.hitTest(point.x, point.y)
    }
    expect(pick(3, 5)).toBe(tile)
    expect(pick(1, 5)).toBe(underlay)
    expect(pick(11, 5)).toBe(underlay)
    bounds.width = 3
    expect(pick(3, 5)).toBe(underlay)
    expect(pick(11, 5)).toBe(tile)
    clipped.clipRect = undefined
    expect(pick(1, 5)).toBe(tile)
  })

  it('keeps scoped picks inside every live ancestor clip and excludes disabled ancestors', () => {
    const stage = new Container2D()
    stage.clipRect = { y: 4, width: 20, height: 16 }
    const view = stage.group({
      x: 12,
      y: 10,
      rotation: Math.PI / 2,
      scaleX: -1,
      pivotX: 1,
      clipRect: { width: 10, height: 10 },
    })
    const scroll = view.group({ x: 2, y: 2 })
    const content = scroll.group({ x: 1, y: 1 })
    const button = content.rect({ width: 14, height: 12, color: '#fff' })
    const filter = vi.fn(() => true)
    expect(content.hitTest(3, 3, filter)).toBe(button)
    expect(content.hitTest(6, 3, filter)).toBeUndefined()
    stage.clipRect = undefined
    expect(content.hitTest(6, 3, filter)).toBe(button)
    expect(content.hitTest(9, 3, filter)).toBeUndefined()
    expect(filter).toHaveBeenCalledTimes(2)

    view.visible = false
    expect(content.hitTest(3, 3)).toBeUndefined()
    view.visible = true
    stage.pickable = false
    expect(content.hitTest(3, 3)).toBeUndefined()
    stage.pickable = true
    view.scaleX = 0
    expect(content.hitTest(3, 3)).toBeUndefined()
    view.scaleX = -1
    view.alpha = 0
    expect(content.hitTest(3, 3)).toBeUndefined()
    stage.addChild(scroll)
    expect(content.hitTest(3, 3)).toBe(button)
  })

  it('prunes empty and non-finite viewport bounds before drawing or picking children', () => {
    const { renderer, context, frame } = testRenderer()
    const underlay = renderer.stage.rect({ width: 8, height: 8, color: 'green' })
    const group = renderer.stage.group()
    group.rect({ width: 8, height: 8, color: 'red' })
    for (const clip of [
      { width: 0, height: 8 },
      { width: 8, height: 0 },
      { x: Number.NaN, width: 8, height: 8 },
      { width: 8, height: Infinity },
      { x: Number.MAX_VALUE, width: Number.MAX_VALUE, height: 8 },
    ]) {
      group.clipRect = clip
      renderer.render()
      expect(frame.map(entry => entry.color)).toEqual(['green'])
      expect(renderer.stage.hitTest(2, 2)).toBe(underlay)
    }
    expect(context.clip).not.toHaveBeenCalled()
  })

  it('restores the Canvas scope even when the host clip rejects the path', () => {
    const { renderer, context, frame, stack } = testRenderer()
    const group = renderer.stage.group({ clipRect: { width: 8, height: 8 } })
    group.rect({ width: 8, height: 8, color: 'red' })
    renderer.stage.rect({ width: 2, height: 2, color: 'green' })
    const failure = new Error('host clip failed')
    context.clip.mockImplementationOnce(() => {
      throw failure
    })
    expect(() => renderer.render()).toThrow(failure)
    expect(stack).toEqual([])
    renderer.render()
    expect(frame.map(entry => entry.color)).toEqual(['red', 'green'])
  })

  it('allows the bound hit test to be a tap picker without treating the pointer ID as a filter', () => {
    const stage = new Container2D()
    const button = stage.rect({ width: 20, height: 20, color: '#fff' })
    const onTap = vi.fn()
    const input = createTapGesture({ pick: stage.hitTest.bind(stage), onTap })
    input('start', 6, 6, 42)
    input('end', 6, 6, 42)
    expect(onTap.mock.calls).toEqual([[button, 6, 6, 42]])
  })

  it('draws text without blocking shapes, and does not leave stale glyphs when hidden', () => {
    const { renderer, context } = testRenderer()
    const button = renderer.stage.rect({ width: 10, height: 8, color: '#000' })
    const label = renderer.stage.text(0, { maxWidth: 8 })
    renderer.render()
    expect(context.fillText).toHaveBeenCalledExactlyOnceWith('0', 0, 0, 8)
    expect(renderer.stage.hitTest(1, 1)).toBe(button)
    label.visible = false
    renderer.render()
    expect(context.fillText).toHaveBeenCalledTimes(1)
    label.visible = true
    label.text = ''
    renderer.render()
    expect(context.fillText).toHaveBeenCalledTimes(1)
    renderer.stage.removeChild(button)
    label.text = 'replay'
    label.maxWidth = undefined
    renderer.render()
    expect(context.fillText).toHaveBeenLastCalledWith('replay', 0, 0)
    expect(renderer.stage.hitTest(1, 1)).toBeUndefined()
  })

  it('draws explicit line breaks at the same baseline spacing without measuring text', () => {
    const { renderer, context } = testRenderer()
    const text = '\n幕一\r\n\r\n🎮 下一关\r终点\n'
    const label = renderer.stage.text(text, { lineHeight: 12.5, maxWidth: 88 })
    renderer.render()
    expect(context.fillText.mock.calls).toEqual([
      ['幕一', 0, 12.5, 88],
      ['🎮 下一关', 0, 37.5, 88],
      ['终点', 0, 50, 88],
    ])
    context.fillText.mockClear()
    label.lineHeight = undefined
    label.maxWidth = undefined
    renderer.render()
    expect(context.fillText).toHaveBeenCalledExactlyOnceWith(text, 0, 0)
  })

  it.each([0, -1, Number.NaN, Infinity])('rejects invalid line spacing before drawing glyphs: %s', (lineHeight) => {
    const { renderer, context } = testRenderer()
    renderer.stage.text('a\nb', { lineHeight })
    expect(() => renderer.render()).toThrow('Text lineHeight must be positive and finite')
    expect(context.fillText).not.toHaveBeenCalled()
  })

  it('keeps default positioning when an optional anchor is undefined', () => {
    const { renderer, context } = testRenderer(false)
    const image = { width: 10, height: 8 }
    const sprite = renderer.stage.sprite(image, { anchorX: undefined, anchorY: 0.5 })
    renderer.render()
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 0, -4, 10, 8)
    expect(renderer.stage.hitTest(9, 3)).toBe(sprite)
    expect(renderer.stage.hitTest(10, 3)).toBeUndefined()
  })

  it('ignores an invalid hand-authored anchor pair without affecting a manual axis override', () => {
    const { renderer, context } = testRenderer(false)
    const image = { width: 12, height: 12 }
    const frame = { x: 2, y: 2, width: 8, height: 6, anchor: { x: Number.NaN, y: 1 } }
    const sprite = renderer.stage.sprite(image, { frame })
    renderer.render()
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 2, 2, 8, 6, 0, 0, 8, 6)
    expect(renderer.stage.hitTest(1, 1)).toBe(sprite)

    sprite.anchorY = 0.5
    renderer.render()
    expect(context.drawImage).toHaveBeenLastCalledWith(image, 2, 2, 8, 6, 0, -3, 8, 6)
    expect(renderer.stage.hitTest(1, -2)).toBe(sprite)
    expect(renderer.stage.hitTest(1, 3)).toBeUndefined()
  })

  it('picks the top visible object through nested rotation and negative scale', () => {
    const stage = new Container2D()
    const background = new Rect2D(60, 60, 'blue')
    const rotated = new Container2D()
    rotated.x = 30
    rotated.y = 20
    rotated.rotation = Math.PI / 2
    rotated.scaleX = -2
    const foreground = new Rect2D(10, 10, 'red')
    const unloaded = new Sprite2D({ width: 0, height: 0 }, 10, 10)
    stage.addChild(background)
    stage.addChild(rotated)
    rotated.addChild(foreground)
    rotated.addChild(unloaded)

    expect(stage.hitTest(25, 10)).toBe(foreground)
    expect(stage.hitTest(35, 10)).toBe(background)
    rotated.alpha = 0
    expect(stage.hitTest(25, 10)).toBe(background)
    expect(stage.hitTest(61, 61)).toBeUndefined()
  })

  it('converts between canvas and node coordinates using current ancestors without rendering', () => {
    const root = new Container2D()
    root.x = 100
    root.y = 50
    root.scaleX = 3
    const rotated = root.group({ x: 20, y: 4, rotation: Math.PI / 2, scaleX: -2 })
    const sprite = rotated.sprite({ width: 10, height: 10 }, { x: 4, y: 5, anchorX: 0.5 })
    const out = { x: 0, y: 0 }
    expect(sprite.toGlobal(2, 1, out)).toBe(out)
    // (2,1) -> (6,6) -> (14,-8) -> (142,42)
    expect(out.x).toBeCloseTo(142)
    expect(out.y).toBeCloseTo(42)
    expect(root.hitTest(out.x, out.y)).toBe(sprite)
    expect(sprite.toLocal(out.x, out.y, out)).toBe(out)
    expect(out.x).toBeCloseTo(2)
    expect(out.y).toBeCloseTo(1)

    const next = root.group({ x: -5, y: 1, visible: false })
    next.addChild(sprite)
    expect(sprite.toGlobal(2, 1)).toEqual({ x: 103, y: 57 })
    expect(sprite.toLocal(103, 57)).toEqual({ x: 2, y: 1 })
    expect(root.hitTest(103, 57)).toBeUndefined()
    next.removeChild(sprite)
    expect(sprite.toGlobal(2, 1)).toEqual({ x: 6, y: 6 })
  })

  it('keeps the pivot fixed through mirrored parent transforms and uses live pivots for picking', () => {
    const root = new Container2D()
    const group = root.group({ x: 80, y: 30, rotation: Math.PI / 2, scaleX: -2, pivotX: 10, pivotY: 4 })
    const shape = group.rect({ x: 15, y: 7, width: 12, height: 8, color: '#f00', pivotX: 4, pivotY: 2 })
    expect(shape.toGlobal(4, 2)).toEqual({ x: 77, y: 20 })
    const local = shape.toLocal(75, 12)!
    expect(local.x).toBeCloseTo(8)
    expect(local.y).toBeCloseTo(4)
    expect(root.hitTest(75, 12)).toBe(shape)

    shape.pivotX = 30
    expect(root.hitTest(75, 12)).toBeUndefined()
    shape.pivotX = Number.NaN
    expect(root.hitTest(75, 12)).toBe(shape)
    shape.pivotX = undefined
    expect(shape.toGlobal(0, 2)).toEqual({ x: 77, y: 20 })
  })

  it('does not leak another coordinate query while reading a custom pivot', () => {
    const root = new Container2D()
    const other = new Container2D()
    const shape = root.rect({ width: 10, height: 10, color: '#f00' })
    Object.defineProperty(shape, 'pivotX', {
      get() {
        other.toLocal(100, 100)
        return 2
      },
    })
    expect(shape.toLocal(5, 5)).toEqual({ x: 7, y: 5 })
    expect(root.hitTest(5, 5)).toBe(shape)
  })

  it('writes only final coordinates, even when the output is part of the scene', () => {
    const root = new Container2D()
    root.x = 10
    const child = root.group({ x: 5, y: 4 })
    const writes: number[] = []
    const stored = { x: 0, y: 0 }
    const out = {
      get x() {
        return stored.x
      },
      set x(value: number) {
        writes.push(value)
        stored.x = value
        expect(root.toLocal(40, 25)).toEqual({ x: 30, y: 25 })
      },
      get y() {
        return stored.y
      },
      set y(value: number) {
        writes.push(value)
        stored.y = value
      },
    }
    expect(child.toLocal(17, 7, out)).toBe(out)
    expect(writes).toEqual([2, 3])
    expect(child.toLocal(17, 7, child)).toBe(child)
    expect(child.x).toBe(2)
    expect(child.y).toBe(3)
  })

  it('does not invert collapsed chains or overwrite their caller-provided output', () => {
    const root = new Container2D()
    const parent = root.group({ x: 8, scaleX: 0 })
    const shape = parent.rect({ x: 12, width: 4, height: 5, color: 'red' })
    const out = { x: 8, y: 9 }
    expect(shape.toGlobal(2, 1)).toEqual({ x: 8, y: 1 })
    expect(shape.toLocal(8, 1, out)).toBeUndefined()
    expect(out).toEqual({ x: 8, y: 9 })
    expect(root.hitTest(8, 1)).toBeUndefined()
    parent.scaleX = 2
    shape.scaleY = 0
    expect(shape.toLocal(36, 0, out)).toBeUndefined()
    expect(out).toEqual({ x: 8, y: 9 })
    shape.scaleY = -2
    expect(shape.toLocal(36, -2, out)).toBe(out)
    expect(out).toEqual({ x: 2, y: 1 })
  })
})
