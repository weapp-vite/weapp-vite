type Ring = readonly [radius: number, y: number]

/** 用绕 Y 轴的轮廓生成带顶点光照的三角网格。 */
export function lathe(profile: readonly Ring[], color: number, sides: number) {
  const tint = [(color >> 16 & 255) / 255, (color >> 8 & 255) / 255, (color & 255) / 255]
  const vertices = new Float32Array((profile.length - 1) * sides * 36)
  let index = 0
  function vertex(ring: number, slice: number) {
    const [radius, y] = profile[ring]!
    const angle = (slice % sides) * Math.PI * 2 / sides
    const x = Math.cos(angle)
    const z = Math.sin(angle)
    const light = 0.76 + 0.2 * Math.max(0, z * 0.65 - x * 0.5) + 0.13 * ring / (profile.length - 1)
    vertices[index++] = x * radius
    vertices[index++] = y
    vertices[index++] = z * radius
    for (const channel of tint) {
      vertices[index++] = Math.min(channel * light + 0.025, 1)
    }
  }
  for (let ring = 1; ring < profile.length; ring++) {
    for (let slice = 0; slice < sides; slice++) {
      vertex(ring - 1, slice)
      vertex(ring, slice)
      vertex(ring, slice + 1)
      vertex(ring - 1, slice)
      vertex(ring, slice + 1)
      vertex(ring - 1, slice + 1)
    }
  }
  return vertices
}

/** 预生成四边倒圆的圆柱轮廓，半径与高度用世界单位。 */
export function roundedCylinder(radius: number, height: number, bevel: number, color: number) {
  return lathe([
    [0, 0],
    [radius - bevel, 0],
    [radius - bevel * 0.28, bevel * 0.3],
    [radius, bevel],
    [radius, height - bevel],
    [radius - bevel * 0.28, height - bevel * 0.3],
    [radius - bevel, height],
    [0, height],
  ], color, 32)
}

/** 圆形轮廓及颜色在初始化时生成，不逐帧上传网格。 */
export function sparkGeometry(color: number) {
  return lathe(Array.from({ length: 7 }, (_, i) => {
    const angle = Math.PI * i / 6
    return [Math.sin(angle), -Math.cos(angle)] as const
  }), color, 8)
}
