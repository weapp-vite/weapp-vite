import { createServer } from 'node:http'
import { parentPort, workerData } from 'node:worker_threads'

// 真实 pnpm 由 repoctl 同步调用，注册表不能与阻塞的测试线程共用事件循环。
const registry = createServer((request, response) => {
  const expected = request.method === 'GET' && decodeURIComponent(request.url) === `/${workerData}`
  response.writeHead(expected ? 404 : 400, { 'content-type': 'application/json' })
  response.end(JSON.stringify({ error: expected ? 'Not found' : 'Unexpected fixture registry request' }))
})
registry.listen(0, '127.0.0.1', () => parentPort.postMessage(`http://127.0.0.1:${registry.address().port}/`))
