import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, relative, sep } from 'node:path'
import { stdout } from 'node:process'

// 直接执行微信构建的 CommonJS 入口，不根据压缩后的变量名或共享块名推测依赖。
const load = createRequire(import.meta.url)
const entry = load.resolve('../dist/pages/echarts/lazy.js')
const root = dirname(entry)
const { canvasEngine, createVisitorOption } = load(entry)
assert.equal(typeof canvasEngine.init, 'function')
assert.equal(createVisitorOption(false).series[0].type, 'pie')
assert.equal(createVisitorOption(true).series[0].type, 'bar')

const files = new Set()
let bytes = 0
function collect(chunk) {
  const file = relative(root, chunk.filename)
  if (files.has(file)) {
    return
  }
  assert(chunk.filename.startsWith(root + sep), `图表入口同步引用了分包外的文件：${file}`)
  files.add(file)
  bytes += statSync(chunk.filename).size
  for (const child of chunk.children) {
    collect(child)
  }
}
collect(load.cache[entry])
const limit = 512 * 1024
stdout.write(`${JSON.stringify({ files: [...files], bytes, limit })}\n`)
assert(bytes <= limit, `异步图表入口同步加载了 ${bytes} 字节，超过 ${limit} 字节预算`)
