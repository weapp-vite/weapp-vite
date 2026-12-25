import { createServer } from 'node:http'
import { parentPort, workerData } from 'node:worker_threads'

// repoctl 同步执行 pnpm，版本查询必须由独立线程响应。
const { names, version, distTag = 'beta', reportRequestMetadata = false } = workerData
const server = createServer((request, response) => {
  const name = decodeURIComponent(request.url.slice(1))
  if (request.method !== 'GET' || !names.includes(name)) {
    response.writeHead(404).end()
    return
  }
  parentPort.postMessage(reportRequestMetadata
    ? { method: request.method, path: request.url, host: request.headers.host }
    : name)
  response.writeHead(200, { 'content-type': 'application/json' })
  response.end(JSON.stringify({
    'name': name,
    'dist-tags': { [distTag]: version },
    'versions': { [version]: { name, version } },
  }))
})
server.listen(0, '127.0.0.1', () => parentPort.postMessage(`http://127.0.0.1:${server.address().port}/`))
