// 显示尺寸为零时保留原偏移，避免正在收起的画布在释放按键时产生非有限坐标。
export function toWebLayoutOffset(offset: number, displaySize: number, layoutSize: number): number {
  return displaySize > 0 ? offset * (layoutSize / displaySize) : offset
}
