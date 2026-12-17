import type { HeadlessSession } from '../../../../mpcore/packages/simulator/src/runtime'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY, WEAPP_VITE_STATEFUL_HMR_CONTROL_FILE, WEAPP_VITE_STATEFUL_HMR_UPDATE_FILE } from '@weapp-core/constants'
import { installStatefulHmrTransport } from '../../../../e2e/ide/statefulHmrDom/transport'
import { replaceFileByRename, waitForStatefulHmrControl } from '../../../../e2e/utils/hmr-helpers'
import { createHeadlessSession } from '../../../../mpcore/packages/simulator/src/runtime'

interface ClientReport {
  action: string
  buildId: string
  sessionId: string
  query?: string
  version: number
}

/** 只旁观真实客户端的请求和回执，补丁文件加载及执行仍由 headless 宿主负责。 */
function observePulls(session: HeadlessSession, endpoint: string) {
  const wx = session.getWx()
  const request = wx.request
  const pending = new Set<string>()
  const executed = new Set<number>()
  let registration: Pick<ClientReport, 'buildId' | 'sessionId'> | undefined
  wx.request = (option) => {
    if (option.url !== endpoint) {
      return request(option)
    }
    const report = option.data as ClientReport
    return request({
      ...option,
      success(result) {
        const { data } = result
        if (result.statusCode === 200 && data && typeof data === 'object' && 'type' in data) {
          if (report.action === 'register' && data.type === 'registered') {
            registration = { buildId: report.buildId, sessionId: report.sessionId }
            pending.clear()
            executed.clear()
          }
          else if (registration && report.query && report.buildId === registration.buildId && report.sessionId === registration.sessionId) {
            const key = `${report.version}:${report.query}`
            if (report.action === 'pull' && data.type === 'payload-published') {
              pending.add(key)
            }
            if (report.action === 'payload-executed' && data.type === 'acknowledged' && pending.delete(key)) {
              executed.add(report.version)
            }
          }
        }
        option.success?.(result)
      },
    })
  }
  return { executed, pending, registration: () => registration }
}

async function completedDeliveries(profile: string, buildId: string) {
  const source = await readFile(profile, 'utf8')
  let count = 0
  // 写入器按行追加；最后一行尚未结束时不能把它当作完成回执。
  for (const line of source.split('\n').slice(0, -1)) {
    const sample = JSON.parse(line)
    if (sample.buildId === buildId && sample.completionBoundary === 'delivery-acknowledged' && sample.status === 'complete') {
      count++
    }
  }
  return count
}

/** 在同一已安装产物的页面实例上验证修改与还原，拒绝以文件重写或重新启动替代执行。 */
export async function verifyConnectedConsumer(root: string, original: string, profile: string) {
  const dist = path.join(root, 'dist')
  const control = await waitForStatefulHmrControl(path.join(dist, WEAPP_VITE_STATEFUL_HMR_CONTROL_FILE), 20_000)
  const session = createHeadlessSession({ projectPath: root })
  let disconnect: (() => Promise<void>) | undefined
  try {
    const transport = installStatefulHmrTransport(session, control.url, path.join(dist, WEAPP_VITE_STATEFUL_HMR_UPDATE_FILE), false)
    disconnect = transport.close
    const pulls = observePulls(session, control.url)
    const page = session.reLaunch('/pages/native/index')
    const waitForVersion = async (version: number) => {
      const deadline = Date.now() + 20_000
      while (Date.now() < deadline) {
        transport.assertHealthy()
        const state = session.evaluateRuntime<{ version: number, phase: string, initialReady: boolean } | undefined>(`() => globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY)}]?.getTransportState()`)
        assert(state, 'The emitted app did not install its stateful client')
        assert(state.phase !== 'stopped' && state.version <= version, `Unexpected consumer transport: ${JSON.stringify(state)}`)
        const registration = pulls.registration()
        if (registration && state.phase === 'polling' && state.initialReady && state.version === version) {
          if (version === 0 || await completedDeliveries(profile, registration.buildId) >= version) {
            return registration
          }
        }
        await delay(50)
      }
      throw new Error(`No connected consumer execution confirmation for version ${version}`)
    }
    const initial = await waitForVersion(0)
    assert.equal(page.readMessage(), 'native-host')
    page.setData({ message: 'held-input' })
    for (const [version, marker] of [[1, 'native-connected-update'], [2, 'native-host']] as const) {
      await replaceFileByRename(path.join(root, 'src/pages/native/index.ts'), original.replace('native-host', marker))
      assert.equal(await waitForVersion(version), initial, 'The original client must execute both patches without re-registering')
      assert(pulls.executed.has(version - 1), `Missing successful pull and payload-executed ACK for version ${version}`)
      assert.equal(pulls.pending.size, 0, 'Every pulled payload must receive an execution ACK')
      assert.equal(session.getCurrentPages().at(-1), page)
      assert.equal(page.data.message, 'held-input')
      assert.equal(page.readMessage(), marker)
    }
  }
  finally {
    try {
      await disconnect?.()
    }
    finally {
      session.close()
    }
  }
}
