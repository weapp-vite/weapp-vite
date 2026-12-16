import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { build, loadEnv } from 'vite'
import { selectGames } from './selectGames.mjs'

const root = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const platform = ['--tt', '--my', '--swan', '--jd', '--xhs', '--container'].includes(args[0]) ? args.shift().slice(2) : 'wx'
if (platform === 'container') {
  if (!args.length) {
    args.push('tanks')
  }
  if (args.some(id => id !== 'tanks' && id !== 'fleet')) {
    throw new Error('build:container supports: tanks, fleet')
  }
}
else if (platform !== 'wx') {
  const additional = {
    tt: ['architecture'],
    my: ['architecture'],
    swan: [],
    jd: ['architecture'],
    xhs: ['architecture'],
  }[platform]
  const supported = ['dungeon', 'monument', 'kart', ...additional]
  if (args.some(id => !supported.includes(id))) {
    throw new Error(`build:${platform} supports: ${supported.join(', ')}`)
  }
}
const entries = selectGames(platform === 'wx' || args.length ? args : [platform === 'xhs' ? 'monument' : 'dungeon'])
const entryName = `wevu-${platform}-game`
const entryId = `virtual:${entryName}`
const entry = `\0${entryName}`
const startGame = {
  wx: 'startWeChatGame',
  container: 'startContainerGame',
  tt: 'startDouyinGame',
  my: 'startAlipayGame',
  swan: 'startBaiduGame',
  jd: 'startJdGame',
  xhs: 'startXiaohongshuGame',
}[platform]
const hostModule = platform === 'wx' ? '/src/wechat.ts' : '@wevu/pixijs/game'
const torchImage = 'assets/torch.png'
const wechatAppId = platform === 'wx'
  ? loadEnv('production', root, 'WEVU_MINIGAME_APPID').WEVU_MINIGAME_APPID || 'touristappid'
  : undefined
if (wechatAppId && wechatAppId !== 'touristappid' && !/^wx[0-9a-f]{16}$/i.test(wechatAppId)) {
  throw new Error('WEVU_MINIGAME_APPID must be a WeChat Mini Game AppID')
}

for (const [id, title] of entries) {
  const outDir = `dist/${platform === 'wx' ? '' : `${platform}/`}${id}`
  const hasRoof = id === 'architecture'
  const gameAssets = path.join(root, 'public', id)
  const torchOnly = platform === 'xhs' && id === 'dungeon'
  const inlineFleet = platform === 'container' && id === 'fleet'
  await build({
    root,
    configFile: false,
    publicDir: torchOnly || inlineFleet ? false : gameAssets,
    logLevel: 'warn',
    plugins: [{
      name: 'wevu-minigame-entry',
      resolveId(id) {
        return id === entryId ? entry : undefined
      },
      load(source) {
        if (source === entry) {
          const showShareMenu = id === 'monument' && (platform === 'swan' || platform === 'xhs')
            ? `
if (typeof ${platform}.onShareAppMessage === 'function'
    && typeof ${platform}.offShareAppMessage === 'function'
    && typeof ${platform}.showShareMenu === 'function') {
  ${platform}.showShareMenu(${platform === 'xhs' ? '{ shareTypes: "normal" }' : '{}'});
}`
            : ''
          const images = inlineFleet
            ? `import ports from '/public/fleet/assets/ports.png?inline';
import fleet from '/public/fleet/assets/fleet.png?inline';
const imageSources = { 'assets/ports.png': ports, 'assets/fleet.png': fleet };`
            : ''
          return `import { createGame } from '/src/games/${id}.ts';
import { ${startGame} } from '${hostModule}';
${images}
${startGame}(createGame${inlineFleet ? ', { imageSources }' : ''});${showShareMenu}`
        }
      },
      async generateBundle() {
        if (torchOnly) {
          this.emitFile({ type: 'asset', fileName: torchImage, source: await readFile(path.join(gameAssets, torchImage)) })
        }
        const configs = {
          'game.json': {
            ...(platform === 'my' ? { screenOrientation: 'portrait' } : platform !== 'xhs' && { deviceOrientation: 'portrait' }),
            ...(platform === 'jd' && id === 'dungeon' && { canvasType: '2d' }),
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
        output: { format: 'iife', entryFileNames: 'game.js', codeSplitting: false },
      },
    },
  })
  console.log(`${title}: ${outDir}/game.js`)
}
