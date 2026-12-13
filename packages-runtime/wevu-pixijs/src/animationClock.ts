/** 为当前动画会话选定毫秒时钟；不混用小游戏性能接口的微秒读数。 */
export function createElapsedTimeReader(): () => number {
  // eslint-disable-next-line mini-program/no-implicit-runtime-polyfill -- 仅探测标准毫秒时钟；不存在时沿用 Date.now。
  const clock = typeof globalThis === 'undefined' ? undefined : globalThis.performance
  const now = clock?.now
  return typeof now === 'function' ? now.bind(clock) : Date.now
}

/** 坏样本没有可用的时间基准；不要将其跨帧累积或切换到另一种时钟。 */
export function finiteAnimationTime(now: number): number | undefined {
  return Number.isFinite(now) ? now : undefined
}

/** 帧回调内可能同步卸载场景；旧订阅不能继续发事件。 */
export const frameOwnerActive = Symbol('wevu.frameOwnerActive')
