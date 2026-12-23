import { readdir, readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'
import path from 'pathe'
import { build } from 'vite'
import { expect, it } from 'vitest'
import { waitForAssetBuild } from '../../../test/helpers/watchFixture'
import { weapp } from '../../vite'
import { createSubpackageOutputFixture } from './nativeFixture'

it('uses the transformed WXML image consumers for automatic sharing on each watch generation', async () => {
  const fixture = await createSubpackageOutputFixture()
  try {
    const [main, feature] = fixture.routes
    const source = (file: string) => path.join(fixture.root, 'src', file)
    await writeFile(source(`${main}.js`), 'Page({})')
    await writeFile(source(`${main}.wxml`), '<view id="image-container"/>')
    await writeFile(source(`${main}.wxss`), '')
    const dependency = 'use-image.txt'
    const dependencyPath = path.join(fixture.root, dependency)
    await writeFile(dependencyPath, 'off')
    let mainTransforms = 0
    let resolvedWatcher: { usePolling?: boolean, pollInterval?: number } | undefined
    let resolvedChokidar: { usePolling?: boolean, interval?: number } | undefined
    const watcher = await build({
      root: fixture.root,
      configFile: false,
      logLevel: 'silent',
      plugins: [weapp(), {
        name: 'capture-watch-options',
        configResolved(config) {
          resolvedWatcher = config.build.watch?.watcher
          resolvedChokidar = config.build.watch?.chokidar
        },
      }],
      weapp: {
        srcRoot: 'src',
        vue: { enable: false },
        autoRoutes: false,
        autoImport: false,
        autoImportComponents: false,
        npm: { enable: false },
        wxml: {
          async transform(code, context) {
            if (context.fileName !== `${main}.wxml`) {
              return
            }
            mainTransforms++
            context.addWatchFile(dependencyPath)
            if (await readFile(dependencyPath, 'utf8') !== 'on') {
              return
            }
            return code.replace('<view id="image-container"/>', '<image src="/packages/feature/image.png"/>')
          },
        },
      },
      build: { watch: {}, assetsDir: '[subpackage]/assets', assetsInlineLimit: 0 },
    })
    if (!('on' in watcher)) {
      throw new Error('Expected a watch build')
    }
    try {
      if (process.platform === 'darwin') {
        expect(resolvedWatcher).toMatchObject({ usePolling: true, pollInterval: 100 })
        expect(resolvedChokidar).toMatchObject({ usePolling: true, interval: 100 })
      }
      const dist = path.join(fixture.root, 'dist')
      const template = () => readFile(path.join(dist, `${main}.wxml`), 'utf8')
      const imageFiles = async () => (await readdir(dist, { recursive: true })).map(file => path.normalize(file)).filter(file => /(?:^|\/)image(?:-[^/]+)?\.png$/.test(file))
      const style = () => readFile(path.join(dist, `${feature}.wxss`), 'utf8')
      // 模板先于本轮监听注册完成时就可能可读，等 END 后再修改外部依赖。
      await waitForAssetBuild(watcher, async () => (await template()).includes('image-container'))
      const initial = await imageFiles()
      expect(initial).toEqual([expect.stringMatching(/^packages\/feature\/assets\/image-/)])
      expect(await style()).toContain(`/${initial[0]}`)
      expect(mainTransforms).toBe(1)

      await waitForAssetBuild(watcher, async () => (await template()).includes('<image '), () => writeFile(dependencyPath, 'on'), 20_000)
      const shared = await imageFiles()
      expect(shared).toEqual([expect.stringMatching(/^assets\/image-/)])
      expect(await template()).toContain(`src="/${shared[0]}"`)
      expect(await style()).toContain(`/${shared[0]}`)
      expect(mainTransforms).toBe(2)

      await waitForAssetBuild(watcher, async () => (await template()).includes('image-container'), () => writeFile(dependencyPath, 'off'), 20_000)
      expect(await imageFiles()).toEqual(initial)
      expect(await style()).toContain(`/${initial[0]}`)
      expect(mainTransforms).toBe(3)
    }
    finally {
      await watcher.close()
    }
  }
  finally {
    await fixture.close()
  }
}, 60_000)
