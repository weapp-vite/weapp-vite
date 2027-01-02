import type { HeadlessSession, HeadlessWxNetworkRequestTask, HeadlessWxRequestOption } from '../../../mpcore/packages/simulator/src'
import { readFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { createRequestTask } from '../../../mpcore/packages/simulator/src/runtime/request/task'
import { observeHeadlessHmrConfigReload } from '../../utils/headlessHmrConfigReload'
import { resolvePublishedStatefulHmrModule } from '../../utils/hmr-helpers'

/** 将当前 CLI 控制文件声明的回环端点交给真实 HTTP，并核对 AppService 可读取的发布模块。 */
export function installStatefulHmrTransport(session: HeadlessSession, endpoint: string, updateFile: string, observeReload = true) {
  const url = new URL(endpoint)
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname)
    || Number(url.port) <= 0 || url.username || url.password || url.search || url.hash
    || url.pathname !== '/__weapp_vite_stateful_hmr__') {
    throw new Error('Expected the current CLI loopback HMR endpoint')
  }
  const wx = session.getWx()
  const original = wx.request
  const pending = new Set<HeadlessWxNetworkRequestTask>()
  let disposed = false
  let publicationError: unknown
  let publication = Promise.resolve()
  const closeReload = observeReload
    ? observeHeadlessHmrConfigReload(session, runtime => installStatefulHmrTransport(runtime, endpoint, updateFile, false).close)
    : undefined
  wx.request = (option: HeadlessWxRequestOption & { timeout?: number }) => {
    if (disposed || option.url !== endpoint || option.method !== 'POST') {
      return original.call(wx, option)
    }
    const request = httpRequest(url, { method: 'POST', headers: option.header, agent: false })
    const task = createRequestTask(option, () => request.destroy())
    const deadline = setTimeout(() => {
      request.destroy(new Error('request:fail timeout'))
    }, option.timeout ?? 30_000)
    const finish = () => {
      clearTimeout(deadline)
      pending.delete(task.task)
    }
    pending.add(task.task)
    request.on('error', (error) => {
      finish()
      task.fail(error)
    })
    request.on('close', finish)
    request.on('response', (response) => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', (chunk) => {
        text += chunk
      })
      response.on('error', (error) => {
        finish()
        task.fail(error)
      })
      response.on('end', () => {
        finish()
        let data: unknown
        try {
          data = JSON.parse(text)
        }
        catch (error) {
          task.fail(error instanceof Error ? error : new Error(String(error)))
          return
        }
        const header = Object.fromEntries(Object.entries(response.headers)
          .filter((entry): entry is [string, string | string[]] => entry[1] !== undefined)
          .map(([name, value]) => [name, Array.isArray(value) ? value.join(', ') : value]))
        const isPublishedModule = data && typeof data === 'object' && 'type' in data
          && (data.type === 'batch-published' || data.type === 'payload-published')
        const deliver = async () => {
          if (isPublishedModule) {
            const modulePath = 'modulePath' in data ? data.modulePath : undefined
            const publishedFile = resolvePublishedStatefulHmrModule(updateFile, modulePath)
            await readFile(publishedFile, 'utf8')
          }
          if (!disposed) {
            task.succeed({ data, statusCode: response.statusCode ?? 0, header, cookies: [], errMsg: 'request:ok' })
          }
        }
        publication = publication.then(deliver).catch((error: unknown) => {
          publicationError = error
          task.fail(error instanceof Error ? error : new Error(String(error)))
        })
      })
    })
    request.end(typeof option.data === 'string' ? option.data : JSON.stringify(option.data))
    return task.task
  }
  return {
    endpoint,
    assertHealthy() {
      if (publicationError) {
        throw publicationError
      }
    },
    async close() {
      if (disposed) {
        return
      }
      disposed = true
      wx.request = original
      for (const task of pending) {
        task.abort()
      }
      pending.clear()
      await Promise.all([publication, closeReload?.()])
    },
  }
}
