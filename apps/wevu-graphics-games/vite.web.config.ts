import { defineConfig } from 'vite'
import games from './games.json' with { type: 'json' }

export default defineConfig(({ mode }) => {
  const game = mode === 'monument' || mode === 'architecture' || mode === 'kart' || mode === 'tanks' || mode === 'fleet' ? mode : 'dungeon'
  const title = games[game]
  const canvasLabel = `${title}${game === 'dungeon' ? '棋盘' : '游戏画布'}`
  const factory = game === 'tanks' ? 'createWebGame as createGame' : 'createGame'
  const entry = 'virtual:wevu-web-game'
  const resolvedEntry = `\0${entry}`

  return {
    base: './',
    publicDir: `public/${game}`,
    build: { outDir: `dist/web/${game}` },
    plugins: [{
      name: 'wevu-graphics-web-game',
      resolveId: id => id === entry ? resolvedEntry : undefined,
      load: id => id === resolvedEntry ? `export { ${factory} } from '/src/games/${game}.ts'` : undefined,
      transformIndexHtml(html) {
        // Web 宿主只把按键派发给当前聚焦的画布。
        const page = game === 'tanks' || game === 'fleet' ? html.replace('<canvas ', `<canvas class="${game}" tabindex="0" autofocus `) : html
        return page.replace('%GAME_TITLE%', title).replace('%GAME_CANVAS_LABEL%', canvasLabel)
      },
    }],
  }
})
