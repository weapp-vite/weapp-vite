import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { WEAPP_VITE_STATEFUL_HMR_CONTROL_FILE, WEAPP_VITE_STATEFUL_HMR_CONTROL_KEY } from '@weapp-core/constants'
import { tsImport } from 'tsx/esm/api'
import { expect, it } from 'vitest'
import { assertConsumerStatefulStartup } from './startupClassic.mjs'

it('rejects a launchable page with a published control but no installed client', async () => {
  const { verifyConnectedConsumer } = await tsImport('./connected.ts', import.meta.url)
  const root = await mkdtemp(path.join(os.tmpdir(), 'consumer-disconnected-'))
  try {
    const files = {
      'project.config.json': '{"miniprogramRoot":"dist"}',
      'project.private.config.json': '{"setting":{"compileHotReLoad":true}}',
      'config-calls.txt': 'loaded\n',
      'dist/app.json': '{"pages":["pages/native/index"]}',
      'dist/app.js': 'App({})',
      'dist/pages/native/index.js': 'Page({ data: { message: "native-host" }, readMessage() { return "native-host" } })',
      'dist/pages/native/index.wxml': '<view>{{message}}</view>',
      [`dist/${WEAPP_VITE_STATEFUL_HMR_CONTROL_FILE}`]: `globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_CONTROL_KEY)}] = {"url":"http://localhost:5173/__weapp_vite_stateful_hmr__"};`,
    }
    for (const [file, source] of Object.entries(files)) {
      const target = path.join(root, file)
      await mkdir(path.dirname(target), { recursive: true })
      await writeFile(target, source)
    }
    await assertConsumerStatefulStartup({ root, output: '' })
    await expect(verifyConnectedConsumer(root, files['dist/pages/native/index.js'], path.join(root, 'profile.jsonl'))).rejects.toThrow('did not install its stateful client')
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})
