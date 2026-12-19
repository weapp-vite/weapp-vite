import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, relative, resolve, sep } from 'node:path'
import { stdout } from 'node:process'
import ts from 'typescript'

// 直接执行微信构建的 CommonJS 入口，不根据压缩后的变量名或共享块名推测依赖。
const load = createRequire(import.meta.url)
const entry = load.resolve('../dist/pages/echarts/lazy.js')
const root = dirname(entry)
const dist = dirname(load.resolve('../dist/app.json'))
const manifest = load('../dist/app.json')
const chartPages = ['pages/chart-loader/index', 'pages/subpackage-scenarios/index']
const chartPackage = manifest.subPackages.find(pkg => resolve(dist, pkg.root) === root)
const gallery = manifest.subPackages.find(pkg => pkg.root === 'pages/chart-gallery')
assert(gallery?.independent && gallery.pages.includes('index'), '画廊入口必须位于微信独立分包')
const galleryRoot = resolve(dist, gallery.root)
assert(chartPackage && !chartPackage.independent, '图表异步入口必须位于已声明的普通分包')
assert.equal(manifest.lazyCodeLoading, 'requiredComponents', '微信应按需注入组件')

function resolveRequest(file, request) {
  return request.startsWith('/') ? resolve(dist, request.slice(1)) : resolve(dirname(file), request)
}

function checkGalleryBoundary(file, target) {
  const fromGallery = file.startsWith(galleryRoot + sep)
  const toGallery = target.startsWith(galleryRoot + sep)
  assert(fromGallery === toGallery, `画廊独立分包引用越界：${relative(dist, file)} → ${relative(dist, target)}`)
}

// 微信原生异步调用可能位于页面共享块中；按生成文件所在目录解析路径。
const dependencies = new Map()
function readDependencies(file) {
  if (dependencies.has(file)) {
    return dependencies.get(file)
  }
  const sync = new Set()
  const asyncTargets = new Set()
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, false, ts.ScriptKind.JS)
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression
      const arg = node.arguments[0]
      const direct = ts.isIdentifier(callee) && callee.text === 'require'
      const native = ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)
        && callee.expression.text === 'require' && callee.name.text === 'async'
      if ((direct || native) && arg && ts.isStringLiteralLike(arg) && /^[./]/.test(arg.text)) {
        const path = load.resolve(resolveRequest(file, arg.text))
        checkGalleryBoundary(file, path)
        if (direct) {
          assert(file.startsWith(root + sep) || !path.startsWith(root + sep), `主包同步引用图表分包：${relative(dist, file)} → ${relative(dist, path)}`)
          sync.add(path)
        }
        else {
          asyncTargets.add(path)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  const result = { sync, asyncTargets }
  dependencies.set(file, result)
  return result
}

function reachesLoader(file, visited = new Set()) {
  if (visited.has(file)) {
    return false
  }
  visited.add(file)
  const { sync, asyncTargets } = readDependencies(file)
  let found = asyncTargets.has(entry)
  for (const child of sync) {
    if (reachesLoader(child, visited)) {
      found = true
    }
  }
  return found
}

// 微信通过 JSON 注册组件，组件脚本不一定出现在页面的 require 图里。
for (const part of readdirSync(galleryRoot, { recursive: true })) {
  const file = resolve(galleryRoot, part)
  if (part.endsWith('.js')) {
    readDependencies(file)
  }
  else if (part.endsWith('.json')) {
    const components = load(file).usingComponents ?? {}
    if (part === 'index.json') {
      assert(components['e-charts'], '画廊未注册微信图表组件')
    }
    for (const request of Object.values(components)) {
      const component = resolveRequest(file, request)
      checkGalleryBoundary(file, component)
      assert(load(`${component}.json`).component === true, `无效的画廊组件：${request}`)
      load.resolve(`${component}.js`)
    }
  }
}

const trend = `${chartPackage.root}/index`
const monitor = `${chartPackage.root}/aed`
for (const page of new Set(['app', trend, monitor, manifest.pages[0], ...chartPages])) {
  if (page !== 'app' && page !== trend && page !== monitor) {
    assert(manifest.pages.includes(page), `未找到主包页面：${page}`)
  }
  const preload = manifest.preloadRule?.[page]?.packages ?? []
  for (const pkg of [chartPackage, gallery]) {
    assert(!preload.some(name => name === pkg.root || name === pkg.name), `${page} 不应预下载图表分包 ${pkg.root}`)
  }
  const fileForPage = resolve(dist, `${page}.js`)
  const found = reachesLoader(fileForPage)
  const components = load(resolve(dist, `${page}.json`)).usingComponents ?? {}
  for (const request of Object.values(components)) {
    checkGalleryBoundary(fileForPage, resolveRequest(fileForPage, request))
  }
  if (page === trend || page === monitor || chartPages.includes(page)) {
    const component = components['e-charts']
    assert(component?.startsWith('/'), `${page} 未注册微信图表组件`)
    const target = resolveRequest(fileForPage, component)
    assert(load(`${target}.json`).component === true, `${page} 注册的不是微信组件`)
    const componentFile = load.resolve(`${target}.js`)
    if (chartPages.includes(page)) {
      assert(found, `${page} 缺少指向图表入口的微信 require.async`)
      assert(!componentFile.startsWith(root + sep), `${page} 的画布组件不能静态依赖图表分包`)
      reachesLoader(componentFile)
    }
  }
}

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
