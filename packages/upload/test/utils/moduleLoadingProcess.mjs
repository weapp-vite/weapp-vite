import { execFile } from 'node:child_process'
import process from 'node:process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/**
 * 在独立进程记录真实 ESM 与 require 加载，不替换依赖实现或复用测试 worker 缓存。
 * @template T
 * @param {string} body 子进程执行的 JavaScript 源码
 * @returns {Promise<T>} 子进程输出的 JSON 结果
 */
export async function runModuleLoadingProcess(body) {
  const { stdout } = await execFileAsync(process.execPath, ['--import', 'tsx', '--input-type=module', '--eval', `
    import { createRequire, registerHooks } from 'node:module'
    import { pathToFileURL } from 'node:url'
    const nodeRequire = createRequire(import.meta.url)
    const moduleLoads = []
    registerHooks({
      load(url, context, nextLoad) {
        moduleLoads.push(url)
        return nextLoad(url, context)
      },
    })
    const loadedModules = () => [...new Set([
      ...moduleLoads,
      ...Object.keys(nodeRequire.cache).map(filename => pathToFileURL(filename).href),
    ])]
    ${body}
  `], { timeout: 15_000, maxBuffer: 1024 * 1024, windowsHide: true })
  return JSON.parse(stdout)
}
