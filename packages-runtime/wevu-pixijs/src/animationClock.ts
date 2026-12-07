/** 为当前动画会话选定毫秒时钟；不混用小游戏性能接口的微秒读数。 */
export function createElapsedTimeReader(): () => number {
  // eslint-disable-next-line mini-program/no-implicit-runtime-polyfill -- 仅探测标准毫秒时钟；不存在时沿用 Date.now。
  const clock = typeof globalThis === 'undefined' ? undefined : globalThis.performance
  const now = clock?.now
  return typeof now === 'function' ? now.bind(clock) : Date.now
}
