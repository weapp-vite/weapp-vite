import { defineConfig } from 'vite'
import games from './games.json' with { type: 'json' }

export default defineConfig(({ mode }) => {
  const game = mode === 'monument' || mode === 'architecture' || mode === 'kart' ? mode : 'dungeon'
  const title = games[game]
  const canvasLabel = `${title}${game === 'dungeon' ? '棋盘' : '游戏画布'}`
  const entry = 'virtual:wevu-web-game'
  const resolvedEntry = `\0${entry}`

  return {
    base: './',
    publicDir: `public/${game}`,
    build: { outDir: `dist/web/${game}` },
    plugins: [{
      name: 'wevu-graphics-web-game',
      resolveId: id => id === entry ? resolvedEntry : undefined,
      load: id => id === resolvedEntry ? `export { createGame } from '/src/games/${game}.ts'` : undefined,
      transformIndexHtml: html => html
        .replace('%GAME_TITLE%', title)
        .replace('%GAME_CANVAS_LABEL%', canvasLabel),
    }],
  }
})
