import path from 'node:path'
import process from 'node:process'
import { build } from 'vite'
import { selectGames } from './selectGames.mjs'

const root = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const douyin = args[0] === '--tt'
if (douyin && args.length > 1) {
  throw new Error('build:tt only builds dungeon and does not take game IDs')
}
const entries = selectGames(douyin ? ['dungeon'] : args)
const entryName = douyin ? 'wevu-douyin-game' : 'wevu-wechat-game'
const entryId = `virtual:${entryName}`
const entry = `\0${entryName}`
const startGame = douyin ? 'startDouyinGame' : 'startWeChatGame'
const hostModule = douyin ? '@wevu/pixijs/game/douyin' : '/src/wechat.ts'
const appid = douyin ? process.env.WEVU_DOUYIN_GAME_APPID : process.env.WEVU_MINIGAME_APPID || 'touristappid'
if (!douyin && appid !== 'touristappid' && !/^wx[0-9a-f]{16}$/i.test(appid)) {
  throw new Error('WEVU_MINIGAME_APPID must be a WeChat Mini Game AppID')
}

for (const [id, title] of entries) {
  const outDir = `dist/${douyin ? 'tt/' : ''}${id}`
  const hasRoof = id === 'architecture'
  await build({
    root,
    configFile: false,
    publicDir: path.join(root, 'public', id),
    logLevel: 'warn',
    plugins: [{
      name: 'wevu-minigame-entry',
      resolveId(id) {
        return id === entryId ? entry : undefined
      },
      load(source) {
        if (source === entry) {
          return `import { createGame } from '/src/games/${id}.ts';
import { ${startGame} } from '${hostModule}';
${startGame}(createGame);`
        }
      },
      generateBundle() {
        const configs = {
          'game.json': {
            deviceOrientation: 'portrait',
            ...(hasRoof && { subpackages: [{ name: 'roof', root: 'roof/' }] }),
          },
          'project.config.json': douyin
            ? { ...(appid && { appid }), projectname: title }
            : {
                appid,
                projectname: title,
                compileType: 'minigame',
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
      outDir: path.join(root, outDir),
      emptyOutDir: true,
      rolldownOptions: {
        input: entryId,
        external: hasRoof ? ['./roof/game.js'] : undefined,
        // 分包入口相对于构建后的 game.js，而不是源码文件。
        makeAbsoluteExternalsRelative: hasRoof ? false : undefined,
        output: { format: hasRoof ? 'cjs' : 'iife', entryFileNames: 'game.js', codeSplitting: false },
      },
    },
  })
  console.log(`${title}: ${outDir}/game.js`)
}
