import type { OutputBundle } from 'rolldown'

// 消费插件在 generateBundle 阶段还会发射页面 JSON、模板等资产；npm 本地根改写只应覆盖
// 消费开始前就存在的原生资产，才能保持核心产物收尾改为 post 顺序之前的语义。
const capturedFileNames = new WeakMap<object, ReadonlySet<string>>()

/** 在本代消费插件发射页面资产之前记录当前输出文件名。 */
export function capturePreConsumerOutputFileNames(state: object, bundle: OutputBundle) {
  if (capturedFileNames.has(state)) {
    return
  }
  capturedFileNames.set(state, new Set(Object.keys(bundle)))
}

/** 返回本代消费开始前的输出文件名；未记录时返回 `undefined`，调用方按原有范围处理。 */
export function readPreConsumerOutputFileNames(state: object) {
  return capturedFileNames.get(state)
}
