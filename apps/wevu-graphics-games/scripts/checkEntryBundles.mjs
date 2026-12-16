import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, normalizePath } from 'vite'

const gamePackage = '@wevu/pixijs/game'
const distPrefix = `${normalizePath(dirname(fileURLToPath(import.meta.resolve(gamePackage))))}/`
const root = fileURLToPath(new URL('..', import.meta.url))
const entry = 'virtual:wevu-entry-bundle-check'
const resolvedEntry = `\0${entry}`
const entries = [
  ['微信', 'startMiniGame'],
  ['weapp-container', 'startContainerGame'],
  ['抖音', 'startDouyinGame'],
  ['支付宝', 'startAlipayGame'],
  ['百度', 'startBaiduGame'],
  ['京东', 'startJdGame'],
  ['小红书', 'startXiaohongshuGame'],
  ['H5 / App WebView', 'startWebGame'],
]

for (const [platform, start] of entries) {
  const bundle = await build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    plugins: [{
      name: 'wevu-entry-bundle-check',
      resolveId: id => id === entry ? resolvedEntry : undefined,
      load: id => id === resolvedEntry
        ? `import { ${start} } from '${gamePackage}'; globalThis.wevuGameStartup = ${start};`
        : undefined,
    }],
    build: {
      write: false,
      target: 'es2018',
      rolldownOptions: {
        input: entry,
        output: { format: start === 'startWebGame' ? 'es' : 'iife', codeSplitting: false },
      },
    },
  })
  const retained = new Set()
  let bytes = 0
  for (const output of bundle.output) {
    if (output.type !== 'chunk') {
      continue
    }
    bytes += Buffer.byteLength(output.code)
    for (const [id, { renderedExports }] of Object.entries(output.modules)) {
      if (normalizePath(id).startsWith(distPrefix)) {
        for (const name of renderedExports) {
          if (/^start\w*Game$/.test(name)) {
            retained.add(name)
          }
        }
      }
    }
  }
  assert.deepEqual([...retained], [start], `${platform}: expected only ${start}; retained ${[...retained].join(', ')}`)
  console.log(`${platform}: ${start} (${bytes} bytes) — no other host entries`)
}
