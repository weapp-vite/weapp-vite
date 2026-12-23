import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { rolldown } from 'rolldown'
import { expect, it } from 'vitest'

it('initializes Core and validates/resolves/streams without any dynamic evaluation attempt', async () => {
  const bundle = await rolldown({ input: fileURLToPath(new URL('./probe.ts', import.meta.url)), platform: 'neutral' })
  try {
    const { output } = await bundle.generate({ format: 'iife', name: 'demoProbe' })
    let attempts = 0
    function forbidden() {
      attempts++
      throw new Error('动态求值被禁止')
    }
    const context = vm.createContext({ Function: forbidden, eval: forbidden, console }, { codeGeneration: { strings: false, wasm: false } })
    expect(() => vm.runInContext('new Function("")', context)).toThrow('动态求值被禁止')
    expect(attempts).toBe(1)
    attempts = 0
    vm.runInContext(output[0]!.code, context)
    expect(vm.runInContext('demoProbe.probe()', context)).toBe('兼容检查')
    expect(attempts).toBe(0)
  }
  finally {
    await bundle.close()
  }
})

const WEVU_PEER_REQUEST_RE = /^wevu(?:\/.*)?$/
const REQUIRE_SPECIFIER_RE = /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g

async function bundleWevuPeerSubpaths(requests: string[]) {
  const input = Object.fromEntries(
    requests.map((request, index) => [`entry-${index}`, fileURLToPath(import.meta.resolve(request))]),
  )
  const bundle = await rolldown({
    input,
    platform: 'neutral',
    transform: { define: { 'import.meta': '{}' } },
  })
  try {
    const { output } = await bundle.generate({ format: 'cjs' })
    const entryFiles = new Map<string, string>()
    const virtualFiles = new Map<string, string>()
    for (const chunk of output) {
      if (chunk.type !== 'chunk') {
        continue
      }
      const virtualPath = path.posix.join('/__wevu_peer__', chunk.fileName)
      virtualFiles.set(virtualPath, chunk.code)
      if (chunk.isEntry) {
        const index = Number(chunk.name.replace('entry-', ''))
        const request = requests[index]
        if (request) {
          entryFiles.set(request, virtualPath)
        }
      }
    }
    return { entryFiles, virtualFiles }
  }
  finally {
    await bundle.close()
  }
}

it('loads the native package without evaluation and registers each precompiled component once', async () => {
  let attempts = 0
  let registrations = 0
  function forbidden() {
    attempts++
    throw new Error('动态求值被禁止')
  }
  const context = vm.createContext({
    Function: forbidden,
    eval: forbidden,
    console,
    setTimeout,
    clearTimeout,
    Component() { registrations++ },
  }, { codeGeneration: { strings: false, wasm: false } })
  const directory = fileURLToPath(new URL('../../../packages-runtime/json-render-components/dist/miniprogram/', import.meta.url))
  const entryFiles = [
    path.join(directory, 'renderer/index.js'),
    path.join(directory, 'fallback/index.js'),
  ]
  const peerRequests = new Set<string>()
  for (const file of entryFiles) {
    const code = readFileSync(file, 'utf8')
    for (const match of code.matchAll(REQUIRE_SPECIFIER_RE)) {
      const request = match[1]
      if (request && WEVU_PEER_REQUEST_RE.test(request)) {
        peerRequests.add(request)
      }
    }
  }
  const peerBundle = peerRequests.size > 0
    ? await bundleWevuPeerSubpaths([...peerRequests])
    : { entryFiles: new Map<string, string>(), virtualFiles: new Map<string, string>() }

  const cache = new Map<string, { exports: unknown }>()
  function load(file: string): unknown {
    const cached = cache.get(file)
    if (cached) {
      return cached.exports
    }
    const module = { exports: {} }
    cache.set(file, module)
    const isVirtualPeer = peerBundle.virtualFiles.has(file)
    const source = isVirtualPeer ? peerBundle.virtualFiles.get(file)! : readFileSync(file, 'utf8')
    const run = vm.runInContext(`(function(exports, require, module) {\n${source}\n})`, context)
    run(module.exports, (request: string) => {
      if (!isVirtualPeer && WEVU_PEER_REQUEST_RE.test(request)) {
        const peerEntry = peerBundle.entryFiles.get(request)
        expect(peerEntry).toBeDefined()
        return load(peerEntry!)
      }
      expect(request.startsWith('.')).toBe(true)
      const resolved = isVirtualPeer
        ? path.posix.resolve(path.posix.dirname(file), request)
        : path.resolve(path.dirname(file), request)
      return load(resolved)
    }, module)
    return module.exports
  }
  for (const file of entryFiles) {
    load(file)
  }
  expect(registrations).toBe(2)
  expect(attempts).toBe(0)
})
