import path from 'node:path'
import process from 'node:process'
import { build } from 'vite'
import { selectGames } from './selectGames.mjs'

const root = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const platform = ['--tt', '--my', '--swan'].includes(args[0]) ? args.shift().slice(2) : 'wx'
if ((platform === 'my' || platform === 'swan') && args.length) {
  throw new Error(`build:${platform} only builds dungeon and does not take game IDs`)
}
if (platform === 'tt' && args.some(id => id !== 'dungeon' && id !== 'architecture')) {
  throw new Error('build:tt supports: dungeon, architecture')
}
const entries = selectGames(platform === 'wx' || args.length ? args : ['dungeon'])
const entryName = `wevu-${platform}-game`
const entryId = `virtual:${entryName}`
const entry = `\0${entryName}`
const startGame = {
  wx: 'startWeChatGame',
  tt: 'startDouyinGame',
  my: 'startAlipayGame',
  swan: 'startBaiduGame',
}[platform]
const hostModule = platform === 'wx' ? '/src/wechat.ts' : '@wevu/pixijs/game'
const wechatAppId = platform === 'wx' ? process.env.WEVU_MINIGAME_APPID || 'touristappid' : undefined
if (wechatAppId && wechatAppId !== 'touristappid' && !/^wx[0-9a-f]{16}$/i.test(wechatAppId)) {
  throw new Error('WEVU_MINIGAME_APPID must be a WeChat Mini Game AppID')
}

for (const [id, title] of entries) {
  const outDir = `dist/${platform === 'wx' ? '' : `${platform}/`}${id}`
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
          'game.json': platform === 'my'
            ? { screenOrientation: 'portrait' }
            : {
                deviceOrientation: 'portrait',
                ...(hasRoof && { [platform === 'tt' ? 'subPackages' : 'subpackages']: [{ name: 'roof', root: 'roof/' }] }),
              },
        }
        if (platform === 'tt') {
          const appid = process.env.WEVU_DOUYIN_GAME_APPID
          configs['project.config.json'] = { ...(appid && { appid }), projectname: title }
        }
        else if (platform === 'swan') {
          const appid = process.env.WEVU_BAIDU_GAME_APPID
          configs['project.swan.json'] = {
            ...(appid && { appid }),
            compileType: 'game',
            bundle: { entry: 'game.js' },
          }
        }
        else if (platform === 'wx') {
          configs['project.config.json'] = {
            appid: wechatAppId,
            projectname: title,
            compileType: 'minigame',
            libVersion: 'latest',
            setting: { es6: false, enhance: false },
          }
        }
        else {
          configs['mini.project.json'] = { include: ['assets/torch.json'] }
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
