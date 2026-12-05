import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { build } from 'vite'

const root = path.resolve(import.meta.dirname, '..')
const games = JSON.parse(await readFile(path.join(root, 'games.json'), 'utf8'))
const selected = process.argv.slice(2)
for (const id of selected) {
  if (!Object.hasOwn(games, id)) {
    throw new Error(`Unknown game: ${id}`)
  }
}

const appid = process.env.WEVU_MINIGAME_APPID || 'touristappid'
if (appid !== 'touristappid' && !/^wx[0-9a-f]{16}$/i.test(appid)) {
  throw new Error('WEVU_MINIGAME_APPID must be a WeChat Mini Game AppID')
}

for (const id of selected.length ? new Set(selected) : Object.keys(games)) {
  const entry = '\0wevu-wechat-game'
  await build({
    root,
    configFile: false,
    publicDir: path.join(root, 'public', id),
    logLevel: 'warn',
    plugins: [{
      name: 'wevu-minigame-entry',
      resolveId(id) {
        return id === 'virtual:wevu-wechat-game' ? entry : undefined
      },
      load(source) {
        if (source === entry) {
          return `import { createGame } from '/src/games/${id}.ts';
import { startWeChatGame } from '/src/wechat.ts';
startWeChatGame(createGame);`
        }
      },
      generateBundle() {
        const configs = {
          'game.json': {
            deviceOrientation: 'portrait',
            ...(id === 'architecture' && { subpackages: [{ name: 'roof', root: 'roof/' }] }),
          },
          'project.config.json': {
            appid,
            projectname: games[id],
            compileType: 'game',
            libVersion: 'latest',
            setting: { es6: false, enhance: false },
          },
        }
        for (const [fileName, value] of Object.entries(configs)) {
          this.emitFile({ type: 'asset', fileName, source: `${JSON.stringify(value, null, 2)}\n` })
        }
      },
    }],
    build: {
      target: 'es2018',
      outDir: path.join(root, 'dist', id),
      emptyOutDir: true,
      rolldownOptions: {
        input: 'virtual:wevu-wechat-game',
        external: id === 'architecture' ? ['./roof/game.js'] : undefined,
        // 分包入口相对于构建后的 game.js，而不是源码文件。
        makeAbsoluteExternalsRelative: id === 'architecture' ? false : undefined,
        output: { format: id === 'architecture' ? 'cjs' : 'iife', entryFileNames: 'game.js', codeSplitting: false },
      },
    },
  })
  console.log(`${games[id]}: dist/${id}/game.js`)
}
