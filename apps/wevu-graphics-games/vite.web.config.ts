import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => {
  const game = mode === 'monument' ? 'monument' : 'dungeon'
  const title = game === 'monument' ? '浮阶谜径' : '火把地牢'
  const canvasLabel = `${title}${game === 'monument' ? '游戏画布' : '棋盘'}`

  return {
    base: './',
    publicDir: `public/${game}`,
    build: { outDir: `dist/web/${game}` },
    plugins: [{
      name: 'wevu-graphics-game-labels',
      transformIndexHtml: html => html
        .replace('%GAME_TITLE%', title)
        .replace('%GAME_CANVAS_LABEL%', canvasLabel),
    }],
  }
})
