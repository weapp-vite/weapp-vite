import type { UploadReport } from '@weapp-vite/upload'
import process from 'node:process'

export type UploadRuntime = typeof import('@weapp-vite/upload')

const LOAD_HINT = '无法加载随 weapp-vite 安装的 @weapp-vite/upload，请重新安装项目依赖后重试。'
const EXPORT_HINT = '已安装的 @weapp-vite/upload 未提供上传报告实现，请确认版本匹配并重新安装后重试。'

/** 按需加载独立上传包，并在加载失败时给出可操作的提示。 */
export function createUploadRuntimeLoader(
  load: () => Promise<UploadRuntime> = () => import('@weapp-vite/upload'),
): () => Promise<UploadRuntime> {
  let loaded: Promise<UploadRuntime> | undefined
  return () => {
    loaded ??= load().catch((cause: unknown) => {
      loaded = undefined
      throw new Error(LOAD_HINT, { cause })
    })
    return loaded
  }
}

export const loadUploadRuntime = createUploadRuntimeLoader()

/** 上传包加载失败时无法调用其报告函数，由类型契约保证报告结构一致。 */
async function writeFailedUploadReport(json: boolean, error: unknown): Promise<void> {
  if (!json) {
    throw error
  }
  const message = error instanceof Error ? error.message : String(error)
  const cause = error instanceof Error ? error.cause : undefined
  const causeMessage = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : undefined
  const report: UploadReport = {
    schemaVersion: 1,
    action: 'upload',
    status: 'failed',
    results: [],
    // JSON 只有一个错误字段，把底层原因并入，避免已安装但损坏时被误导为缺少安装。
    error: causeMessage && !message.includes(causeMessage) ? `${message} 原因：${causeMessage}` : message,
  }
  await new Promise<void>((resolve, reject) => {
    process.stdout.write(`${JSON.stringify(report)}\n`, 'utf8', error => error ? reject(error) : resolve())
  })
  process.exitCode = 1
}

/** 上传包加载失败或导出缺失时仍按 JSON 契约输出，非 JSON 模式保留原错误。 */
export async function outputUploadReportWithFallback(
  json: boolean,
  run: () => Promise<UploadReport>,
  loadRuntime: () => Promise<UploadRuntime> = loadUploadRuntime,
): Promise<void> {
  let runtime: UploadRuntime
  try {
    runtime = await loadRuntime()
  }
  catch (error) {
    await writeFailedUploadReport(json, error)
    return
  }
  if (typeof runtime.outputUploadReport !== 'function') {
    await writeFailedUploadReport(json, new Error(EXPORT_HINT))
    return
  }
  await runtime.outputUploadReport(json, run)
}
