import type { FileWatchConfig, FileWatcher, FileWatchOptions, FileWatchTargets } from './types'
import { createPollingFileWatcher } from './polling'

export type { FileWatchChange, FileWatchConfig, FileWatcher, FileWatchIgnore, FileWatchOptions, FileWatchReadiness, FileWatchTargets } from './types'

/** 生产文件观察统一依赖共享契约；无宿主 watcher 的兼容路径由轮询实现提供。 */
export function createFileWatcher(config: FileWatchConfig, targets: FileWatchTargets, options: FileWatchOptions): FileWatcher {
  return createPollingFileWatcher(config, targets, options)
}
