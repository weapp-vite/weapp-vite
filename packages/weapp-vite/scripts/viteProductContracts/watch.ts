import type { ViteDevServer } from 'vite'
import type { ProductFailure } from './support'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createDevViteServer } from '../../src/devLifecycle/vite'
import { watcherIgnored } from './ignored'
import { watcherInputs } from './inputs'
import { closeServers, event, fixture, serverConfig, waitFor } from './support'

async function transformed(server: ViteDevServer, value: string) {
  const output = await waitFor(() => server.transformRequest('/source.js'), result => result?.code.includes(value) === true, `Product transform did not publish ${value}`)
  assert.ok(output?.code.includes(value))
}

/** 宿主 watcher 的 getWatched 只在首轮扫描后出现；轮询后端还需跨过一个 interval 才具有稳定基线。 */
async function waitForWatcherBaseline(server: ViteDevServer, interval = 40) {
  await waitFor(
    () => Object.keys(server.watcher.getWatched()).length > 0,
    Boolean,
    'Product watcher must finish its initial scan before the save',
  )
  await new Promise(resolve => setTimeout(resolve, interval + 80))
}

export async function polling() {
  // Vite 宿主是唯一 watcher owner；契约不再安装第二个独立原生监听。
  await fixture({ 'package.json': '{"type":"module"}', 'source.js': 'export const value = 41' }, async (root) => {
    const source = path.join(root, 'source.js')
    const servers: ViteDevServer[] = []
    let failure: ProductFailure | undefined
    try {
      const server = await createDevViteServer({
        ...serverConfig(root),
        server: { ...serverConfig(root).server, watch: { usePolling: true, interval: 20 } },
      })
      servers.push(server)
      await waitForWatcherBaseline(server, 20)
      await server.transformRequest('/source.js')
      await event(server, source, async () => {
        await writeFile(source, 'export const value = 42; // polling owner must deliver this save')
      })
      await transformed(server, '42')
      await server.close()
      await server.close()
    }
    catch (error) { failure = { error } }
    finally {
      await closeServers(servers, failure)
    }
  })
  return { closeOrders: ['single'], values: [42], viteHostOwnsWatcher: true }
}

export async function ready() {
  await fixture({ 'package.json': '{"type":"module"}', 'source.js': 'export const value = 1' }, async (root) => {
    let server: ViteDevServer | undefined
    let failure: ProductFailure | undefined
    let retiredWatcher: ViteDevServer['watcher'] | undefined
    let retiredEvents = 0
    const source = path.join(root, 'source.js')
    const retiredChanged = (file: string) => {
      if (path.resolve(file) === source) {
        retiredEvents++
      }
    }
    try {
      server = await createDevViteServer({
        ...serverConfig(root),
        envDir: path.join(root, 'missing-env'),
        publicDir: path.join(root, 'missing-public'),
        server: { ...serverConfig(root).server, watch: { usePolling: true, interval: 10 } },
      })
      await waitForWatcherBaseline(server, 10)
      retiredWatcher = server.watcher
      retiredWatcher.on('change', retiredChanged)
      await server.transformRequest('/source.js')
      await event(server, source, async () => {
        await writeFile(source, 'export const value = 42; // first save after startup baseline')
      })
      await transformed(server, '42')
      assert.ok(retiredEvents > 0, 'The original owner must observe the startup save')

      await server.restart()
      assert.notEqual(server.watcher, retiredWatcher, 'Product restart must acquire a replacement watcher owner')
      await waitForWatcherBaseline(server, 10)
      const stopped = retiredEvents
      await event(server, source, async () => {
        await writeFile(source, 'export const value = 43; // first save after restart baseline')
      })
      await transformed(server, '43')
      assert.equal(retiredEvents, stopped, 'Retired owner must not receive saves after restart')
    }
    catch (error) { failure = { error } }
    finally {
      retiredWatcher?.off('change', retiredChanged)
      await closeServers([server], failure)
    }
  })
  const inputs = await watcherInputs()
  const ignored = await watcherIgnored()
  return { missingEnvAndPublic: true, sourceRegistered: true, firstSaveDelivered: true, restartFirstSaveDelivered: true, retiredOwnerStopped: true, inputs, ignored }
}
