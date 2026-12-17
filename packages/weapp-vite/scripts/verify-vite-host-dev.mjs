import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { readEmittedStylesheet } from '../../../e2e/utils/emittedStylesheet.ts'
import { probeConsumerHmrHost } from './consumerHmr/hostCapabilities.mjs'
import { createNativeHostControl } from './consumerHmr/hostControl/index.mjs'
import { verifyReactTemplateHmr } from './consumerHmr/reactTemplate.mjs'
import { assertConsumerPrivateConfigRestored, consumerProcessEnvironment, readConsumerPrivateConfig, stopConsumerProcess } from './consumerHmr/shutdown.mjs'
import { assertConsumerClassicOutput, assertConsumerClassicSession, assertConsumerStatefulStartup } from './consumerHmr/startupClassic.mjs'
import { verifyStylesheetHmr } from './consumerHmr/stylesheet.mjs'

const root = path.resolve(process.argv[2])
const toolchain = process.argv[3]
const operation = process.argv[4] ?? 'dev'
const profile = process.argv[5] ?? 'basic'
assert(['basic', 'react', 'independent', 'worker', 'plugin', 'lib', 'platform', 'tailwind'].includes(profile))
assert(['dev', 'build-watch', 'stateful-dev'].includes(operation))
const platform = process.argv[6] ?? 'weapp'
const templateExt = { weapp: 'wxml', alipay: 'axml', tt: 'ttml', swan: 'swan', jd: 'jxml', xhs: 'xhsml' }[platform]
const require = createRequire(path.join(root, 'package.json'))
const consumer = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
assert(consumer.private && consumer.name.startsWith('weapp-vite-host-'))
assert(['wv', 'vite', 'vite-plus'].includes(toolchain))
const packageName = toolchain === 'wv' ? 'weapp-vite' : toolchain
const cli = path.join(path.dirname(require.resolve(`${packageName}/package.json`)), toolchain === 'wv' ? 'bin/weapp-vite.js' : toolchain === 'vite-plus' ? 'bin/vp' : 'bin/vite.js')
const originalPrivateConfig = operation === 'build-watch' ? undefined : await readConsumerPrivateConfig(root)
await rm(path.join(root, 'dist'), { recursive: true, force: true })
if (profile === 'plugin') {
  await rm(path.join(root, 'dist-plugin'), { recursive: true, force: true })
}
await writeFile(path.join(root, 'config-calls.txt'), '')
let logs = ''
let exited = false
const originals = new Map()
// 从独立安装的宿主判断预期，不能让进程自己输出的回退日志决定是否通过。
const missingCapability = operation === 'stateful-dev'
  ? await probeConsumerHmrHost(require.resolve('weapp-vite/package.json'))
  : undefined
const statefulCapabilityFallback = missingCapability !== undefined
const deliveryProfile = operation === 'stateful-dev' && profile === 'basic' && !statefulCapabilityFallback
  ? path.join(root, '.weapp-vite/consumer-hmr.jsonl')
  : undefined
if (deliveryProfile) {
  await rm(deliveryProfile, { force: true })
}
const independentSource = 'src/subpackages/independent-wevu/pages/entry/index.vue'
const independentOutput = 'subpackages/independent-wevu/pages/entry/index.wxml'
for (const file of profile === 'platform' ? ['src/pages/index/index.vue', 'vite.config.mts'] : profile === 'lib' ? ['src/components/interactive-native/index.ts', 'src/components/interactive-vue/index.vue', 'vite.config.mts'] : profile === 'plugin' ? ['shared/shared-data.ts', 'plugin/plugin.json', 'vite.config.mts'] : profile === 'react' ? ['src/pages/static/view.tsx', 'vite.config.mts'] : profile === 'independent' ? [independentSource, 'vite.config.mts'] : profile === 'worker' ? ['src/workers/messages/message.ts', 'vite.config.mts'] : ['src/pages/native/index.ts', 'src/pages/vue/index.vue', 'src/pages/native/index.wxml', 'vite.config.mts']) {
  originals.set(file, await readFile(path.join(root, file), 'utf8'))
}
if (operation === 'stateful-dev') {
  await writeFile(path.join(root, 'vite.config.mts'), originals.get('vite.config.mts').replace('runtime: \'classic\'', 'runtime: \'stateful-experimental\''))
}
const args = operation === 'build-watch' ? ['build', '--watch', '--logLevel', 'info'] : ['dev', ...toolchain === 'wv' ? [] : ['--host', '127.0.0.1', '--port', '0', '--logLevel', 'info']]
const hostControl = toolchain === 'wv' ? undefined : await createNativeHostControl(root, 'vite.config.mts')
if (hostControl) {
  args.push('--config', hostControl.configFile)
}
const env = consumerProcessEnvironment(operation, process.env, { explicitControl: Boolean(hostControl) })
if (deliveryProfile) {
  env.WEAPP_VITE_HMR_PROFILE_JSON = deliveryProfile
}
const child = execFile(process.execPath, [cli, ...args], { cwd: root, detached: process.platform !== 'win32', maxBuffer: 10 * 1024 * 1024, env })
const done = new Promise((resolve) => {
  child.once('error', error => resolve({ error }))
  child.once('exit', (code, signal) => {
    exited = true
    resolve({ code, signal })
  })
})
child.stdout.on('data', (data) => {
  logs += data
})
child.stderr.on('data', (data) => {
  logs += data
})

async function waitForOutput(file, text) {
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    if (exited) {
      break
    }
    const filename = path.join(root, 'dist', file)
    const output = await (file.endsWith('.wxss') ? readEmittedStylesheet(filename) : readFile(filename, 'utf8')).catch(() => '')
    if (typeof text === 'string' ? output.includes(text) : text.test(output)) {
      return output
    }
    await delay(50)
  }
  throw new Error(`Native ${toolchain} ${operation} did not emit ${file}: ${logs}`)
}

async function waitForWatchRound(count) {
  if (operation !== 'build-watch') {
    return
  }
  const deadline = Date.now() + 20_000
  const rounds = () => [...logs.matchAll(/built in \d+ms/g)].length
  while (rounds() < count && Date.now() < deadline) {
    if (exited) {
      break
    }
    await delay(50)
  }
  assert(rounds() >= count, `Native watch did not finish round ${count}: ${logs}`)
}

async function waitForDevReady(pattern = /开发服务已就绪|小程序开发产物已就绪/, stage = 'dev') {
  if (operation === 'build-watch') {
    return
  }
  const deadline = Date.now() + 20_000
  const ready = () => pattern.test(logs)
  while (!ready() && Date.now() < deadline) {
    if (exited) {
      break
    }
    await delay(50)
  }
  assert(ready(), `Native ${toolchain} ${stage} did not become ready: ${logs}`)
}

async function assertRequestedRuntime() {
  if (statefulCapabilityFallback) {
    await assertConsumerClassicSession({ root, operation, output: logs, expectedReason: 'runtime-contract', expectedConfigLoads: 1 })
  }
  else {
    await assertConsumerStatefulStartup({ root, output: logs })
  }
}

const errors = []
try {
  if (profile === 'platform') {
    await waitForOutput(`${platform}/dist/pages/index/index.${templateExt}`, 'platform-marker')
  }
  else if (profile === 'lib') {
    await waitForOutput('library/native/index.js', 'Native library')
    await waitForOutput('library/vue/index.wxml', 'Vue library')
  }
  else if (profile === 'plugin') {
    await waitForOutput('../dist-plugin/index.js', '[shared:')
    await waitForOutput('app.json', 'hello-plugin')
  }
  else if (profile === 'react') {
    await waitForOutput('pages/static/index.wxml', 'weapp-vite React static bindings')
    await waitForOutput('pages/static/index.js', /\S/)
  }
  else if (profile === 'worker') {
    await waitForOutput('workers/messages/index.js', 'worker hello')
  }
  else if (profile === 'independent') {
    await waitForOutput(independentOutput, '__WSP_INDEPENDENT_ENTRY__')
    await waitForOutput('subpackages/independent-wevu/pages/entry/index.js', /\S/)
  }
  else {
    await waitForOutput('pages/native/index.js', 'native-host')
    await waitForOutput('pages/vue/index.js', 'vue-host')
  }
  await waitForWatchRound(1)
  await waitForDevReady()
  if (operation === 'stateful-dev') {
    if (statefulCapabilityFallback) {
      await waitForDevReady(/\[weapp-vite\] HMR classic ready /, 'startup classic fallback')
      assert.match(logs, missingCapability === 'renderPatch'
        ? /\[weapp-vite\] HMR fallback .*renderPatch/
        : /\[weapp-vite\] HMR fallback .*无法加载宿主配套的 Rolldown/)
    }
    await assertRequestedRuntime()
  }
  if (profile === 'tailwind') {
    await verifyStylesheetHmr({
      root,
      operation,
      originalTemplate: originals.get('src/pages/native/index.wxml'),
      waitForOutput,
      waitForClassicReady: () => waitForDevReady(/\[weapp-vite\] HMR classic ready /, 'classic handoff'),
      readOutput: () => logs,
      startupFallback: statefulCapabilityFallback,
    })
    console.log(`${toolchain}: native ${operation} stylesheet updates and restorations passed with the expected configuration handoff`)
  }
  else if (profile === 'platform') {
    const file = 'src/pages/index/index.vue'
    await writeFile(path.join(root, file), originals.get(file).replace('SFC 响应式交互检查', 'Updated platform interaction'))
    await waitForOutput(`${platform}/dist/pages/index/index.${templateExt}`, 'Updated platform interaction')
    await waitForWatchRound(2)
    await writeFile(path.join(root, file), originals.get(file))
    await waitForOutput(`${platform}/dist/pages/index/index.${templateExt}`, 'SFC 响应式交互检查')
    await waitForWatchRound(3)
    assert.equal(await readFile(path.join(root, 'config-calls.txt'), 'utf8'), 'loaded\n')
    console.log(`${toolchain}: ${platform} native ${operation} update and restore passed`)
  }
  else if (profile === 'lib') {
    const native = 'src/components/interactive-native/index.ts'
    const vue = 'src/components/interactive-vue/index.vue'
    await writeFile(path.join(root, native), originals.get(native).replace('Native library', 'Updated native library'))
    await waitForOutput('library/native/index.js', 'Updated native library')
    if (operation === 'build-watch') {
      await waitForOutput('library/native/index.d.ts', 'Updated native library')
    }
    await writeFile(path.join(root, vue), originals.get(vue).replace('Vue library', 'Updated Vue library'))
    await waitForOutput('library/vue/index.wxml', 'Updated Vue library')
    console.log(`${toolchain}: native library ${operation} updates passed`)
  }
  else if (profile === 'plugin') {
    const file = 'shared/shared-data.ts'
    await writeFile(path.join(root, file), originals.get(file).replace('[shared:', '[updated-shared:'))
    await waitForOutput('../dist-plugin/index.js', '[updated-shared:')
    await waitForWatchRound(2)
    await writeFile(path.join(root, file), originals.get(file))
    await waitForOutput('../dist-plugin/index.js', '[shared:')
    await waitForWatchRound(3)
    const manifestFile = 'plugin/plugin.json'
    const manifest = JSON.parse(originals.get(manifestFile))
    delete manifest.pages['hello-page']
    await writeFile(path.join(root, manifestFile), JSON.stringify(manifest))
    const removedPage = path.join(root, 'dist-plugin/pages/hello-page/index.js')
    const deadline = Date.now() + 20_000
    while (Date.now() < deadline && await readFile(removedPage).then(() => true, () => false)) {
      await delay(50)
    }
    await assert.rejects(readFile(removedPage), { code: 'ENOENT' })
    await writeFile(path.join(root, manifestFile), originals.get(manifestFile))
    await waitForOutput('../dist-plugin/pages/hello-page/index.wxml', '插件页直接使用 Vue SFC')
    await waitForOutput('../dist-plugin/pages/hello-page/index.js', /\S/)
    assert.equal(await readFile(path.join(root, 'config-calls.txt'), 'utf8'), 'loaded\n')
    console.log(`${toolchain}: native plugin ${operation} shared import update, page removal and restoration passed with the expected configuration handoff`)
  }
  else if (profile === 'react') {
    await verifyReactTemplateHmr({
      root,
      operation,
      original: originals.get('src/pages/static/view.tsx'),
      waitForOutput,
      waitForWatchRound,
      waitForClassicReady: () => waitForDevReady(/\[weapp-vite\] HMR classic ready /, 'React classic handoff'),
      readOutput: () => logs,
      startupFallback: statefulCapabilityFallback,
    })
    console.log(`${toolchain}: native React ${operation} template update and restore passed with the expected configuration handoff`)
  }
  else if (profile === 'worker') {
    const file = 'src/workers/messages/message.ts'
    await writeFile(path.join(root, file), originals.get(file).replace('worker hello', 'worker updated'))
    await waitForOutput('workers/messages/index.js', 'worker updated')
    await waitForWatchRound(2)
    await writeFile(path.join(root, file), originals.get(file))
    await waitForOutput('workers/messages/index.js', 'worker hello')
    await waitForWatchRound(3)
    assert.equal(await readFile(path.join(root, 'config-calls.txt'), 'utf8'), 'loaded\n')
    console.log(`${toolchain}: native worker ${operation} import update and restore passed with the expected configuration handoff`)
  }
  else if (profile === 'independent') {
    await writeFile(path.join(root, independentSource), originals.get(independentSource).replace('__WSP_INDEPENDENT_ENTRY__', 'independent host updated template'))
    await waitForOutput(independentOutput, 'independent host updated template')
    await waitForWatchRound(2)
    await writeFile(path.join(root, independentSource), originals.get(independentSource))
    await waitForOutput(independentOutput, '__WSP_INDEPENDENT_ENTRY__')
    await waitForWatchRound(3)
    assert.equal(await readFile(path.join(root, 'config-calls.txt'), 'utf8'), 'loaded\n')
    console.log(`${toolchain}: native independent ${operation} template update and restore passed with the expected configuration handoff`)
  }
  else if (operation === 'stateful-dev') {
    const template = path.join(root, 'src/pages/native/index.wxml')
    await writeFile(template, '<view>stateful-template {{message}}</view>')
    await waitForOutput('pages/native/index.wxml', 'stateful-template')
    await writeFile(template, originals.get('src/pages/native/index.wxml'))
    await waitForOutput('pages/native/index.wxml', '<view>{{message}}</view>')
    const script = path.join(root, 'src/pages/native/index.ts')
    await writeFile(script, originals.get('src/pages/native/index.ts').replace('native-host', 'native-stateful-update'))
    await waitForOutput('pages/native/index.js', 'native-stateful-update')
    await writeFile(script, originals.get('src/pages/native/index.ts'))
    await waitForOutput('pages/native/index.js', 'native-host')
    const vue = path.join(root, 'src/pages/vue/index.vue')
    await writeFile(vue, originals.get('src/pages/vue/index.vue').replace('vue-host', 'vue-stateful-update'))
    await waitForOutput('pages/vue/index.js', 'vue-stateful-update')
    await writeFile(vue, originals.get('src/pages/vue/index.vue'))
    await waitForOutput('pages/vue/index.js', 'vue-host')
    assert.equal(await readFile(path.join(root, 'config-calls.txt'), 'utf8'), 'loaded\n')
    if (deliveryProfile) {
      // 离线产物验证完成后才连接，避免把完整重构的文件变化当作客户端执行确认。
      const { tsImport } = await import('tsx/esm/api')
      const { verifyConnectedConsumer } = await tsImport('./consumerHmr/connected.ts', import.meta.url)
      await verifyConnectedConsumer(root, originals.get('src/pages/native/index.ts'), deliveryProfile)
      console.log(`${toolchain}: native/Vue publication and connected native client pull, execution ACK and restoration passed`)
    }
    else {
      console.log(`${toolchain}: native/Vue edits and restoration passed in classic (missing ${missingCapability})`)
    }
  }
  else {
    const script = path.join(root, 'src/pages/native/index.ts')
    await writeFile(script, (await readFile(script, 'utf8')).replace('native-host', 'native-dev-update'))
    const output = await waitForOutput('pages/native/index.js', 'native-dev-update')
    assert(!output.includes('/@vite/client'))
    await waitForWatchRound(2)
    const vue = path.join(root, 'src/pages/vue/index.vue')
    await writeFile(vue, (await readFile(vue, 'utf8')).replace('vue-host', 'vue-dev-update'))
    await waitForOutput('pages/vue/index.js', 'vue-dev-update')
    await waitForWatchRound(3)
    assert.equal(await readFile(path.join(root, 'config-calls.txt'), 'utf8'), 'loaded\n')
    console.log(`${toolchain}: native ${operation} initial output and TS/Vue updates passed with the expected configuration handoff`)
  }
  if (operation === 'stateful-dev' && profile !== 'tailwind' && profile !== 'react') {
    await assertRequestedRuntime()
  }
}
catch (error) {
  process.stderr.write(logs)
  errors.push(error)
}
finally {
  let stopped = false
  try {
    await stopConsumerProcess({
      child,
      done,
      operation,
      toolchain,
      requestShutdown: hostControl && (() => hostControl.requestClose()),
      disposeShutdown: hostControl && (() => hostControl.dispose()),
    })
    stopped = true
  }
  catch (error) {
    errors.push(new Error(`Consumer shutdown failed: ${logs}`, { cause: error }))
  }
  if (originalPrivateConfig !== undefined) {
    await assertConsumerPrivateConfigRestored(root, originalPrivateConfig).catch(error => errors.push(error))
  }
  if (stopped) {
    if (profile === 'react' || profile === 'tailwind' || (operation === 'stateful-dev' && statefulCapabilityFallback)) {
      await assertConsumerClassicOutput(root).catch(error => errors.push(new Error(`Consumer final classic output failed: ${logs}`, { cause: error })))
    }
    if (deliveryProfile) {
      await rm(deliveryProfile, { force: true }).catch(error => errors.push(error))
    }
    for (const [file, content] of originals) {
      await writeFile(path.join(root, file), content).catch(error => errors.push(error))
    }
  }
}
if (errors.length) {
  throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Consumer verification and cleanup failed', { cause: errors[0] })
}
