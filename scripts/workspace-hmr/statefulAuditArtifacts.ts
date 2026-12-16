import type { DevRuntime as RolldownRuntime } from 'rolldown/experimental/runtime'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse } from '@babel/parser'
import traverseModule from '@babel/traverse'
import { resolveHostRolldownRuntime } from '../../packages/weapp-vite/src/runtime/viteHost/engine'

const traverse = (traverseModule as unknown as { default?: typeof traverseModule }).default ?? traverseModule

function inspectCalls(source: string, method: string) {
  const values: unknown[] = []
  traverse(parse(source, { sourceType: 'unambiguous' }), {
    CallExpression(nodePath) {
      const callee = nodePath.node.callee
      if (callee.type !== 'MemberExpression' || callee.computed || callee.property.type !== 'Identifier' || callee.property.name !== method) {
        return
      }
      const argument = nodePath.get('arguments')[0]
      if (argument?.isObjectExpression()) {
        const result = argument.evaluate()
        if (!result.confident) {
          throw new Error(`Cannot inspect emitted HMR ${method} metadata.`)
        }
        values.push(result.value)
      }
    },
  })
  return values as Array<Record<string, unknown>>
}

/** 只读取真实编译产物和图元数据，不运行应用工厂；消费确认不构成宿主执行证明。 */
export class StatefulHmrAuditArtifacts {
  private runtime?: RolldownRuntime

  constructor(private readonly outputRoot: string) {}

  async consumeBatch(
    buildId: string,
    sessionId: string,
    targetVersion: number,
    report: (action: 'pull' | 'payload-executed' | 'release', query: string) => Promise<{ type?: string }>,
    signal?: AbortSignal,
  ) {
    signal?.throwIfAborted()
    const filename = path.join(this.outputRoot, '__weapp_vite_hmr/update.js')
    const source = await readFile(filename, { encoding: 'utf8', signal })
    // 旧基线直接发布工厂；只在新协议通知中消费拉取载荷。
    if (!source.includes('.markStale(')) {
      return
    }
    const batch = inspectCalls(source, 'receiveBatch').find(meta => meta.buildId === buildId && meta.targetVersion === targetVersion)
    if (!batch || !Array.isArray(batch.changedIds) || batch.changedIds.some(id => typeof id !== 'string')) {
      throw new Error('Stateful HMR audit batch does not match the published version.')
    }
    if (!this.runtime) {
      const { DevRuntime } = await import(pathToFileURL(resolveHostRolldownRuntime()).href) as typeof import('rolldown/experimental/runtime')
      const runtime = new DevRuntime()
      const files = await readdir(this.outputRoot, { recursive: true })
      for (const file of files) {
        signal?.throwIfAborted()
        if (!file.endsWith('.js') || file.split(path.sep).includes('__weapp_vite_hmr')) {
          continue
        }
        const code = await readFile(path.join(this.outputRoot, file), { encoding: 'utf8', signal })
        if (!code.includes('.registerGraph(')) {
          continue
        }
        for (const graph of inspectCalls(code, 'registerGraph')) {
          runtime.registerGraph(graph as unknown as Parameters<RolldownRuntime['registerGraph']>[0])
        }
      }
      if (runtime.epoch === undefined) {
        throw new Error('Stateful HMR audit cannot find the emitted module graph epoch.')
      }
      this.runtime = runtime
    }
    // 复用实际 Vite 宿主的集合编码，不声明任何应用模块已经执行。
    const query = this.runtime.encodeHave(new Set(batch.changedIds as string[]))
    const published = await report('pull', query)
    if (published.type !== 'payload-published') {
      throw new Error('Stateful HMR audit pull did not publish a payload.')
    }
    const payload = await readFile(filename, { encoding: 'utf8', signal })
    const metadata = inspectCalls(payload, 'receivePayload').find(meta => meta.buildId === buildId && meta.sessionId === sessionId && meta.query === query)
    if (!metadata) {
      throw new Error('Stateful HMR audit payload belongs to another request.')
    }
    for (const graph of inspectCalls(payload, 'registerGraph')) {
      this.runtime.registerGraph(graph as unknown as Parameters<RolldownRuntime['registerGraph']>[0])
    }
    await report('payload-executed', query)
    await report('release', query)
  }
}
