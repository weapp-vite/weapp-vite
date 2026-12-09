import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => {
  const game = mode === 'monument' || mode === 'architecture' ? mode : 'dungeon'
  const title = { dungeon: '火把地牢', monument: '浮阶谜径', architecture: '榫卯营造' }[game]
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
