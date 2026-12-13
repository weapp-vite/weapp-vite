/** 超时只约束单个平台的 SDK 进程，不含构建；未指定时不改变原有等待行为。 */
export function resolveUploadTimeout(value: string | number | undefined): number | undefined {
  if (value === undefined) {
    return undefined
  }
  const seconds = typeof value === 'number' ? value : Number(value)
  const milliseconds = Math.round(seconds * 1000)
  if ((typeof value !== 'string' && typeof value !== 'number')
    || !Number.isFinite(milliseconds) || milliseconds / 1000 !== seconds
    || milliseconds <= 0 || milliseconds > 2147483647) {
    throw new Error('--timeout 必须为正数秒，精度不超过毫秒且不能超过 2147483.647 秒。')
  }
  return milliseconds
}
