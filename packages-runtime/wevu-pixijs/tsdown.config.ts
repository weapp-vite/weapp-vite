import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    'index': './src/index.ts',
    '2d': './src/2d/index.ts',
    '3d': './src/3d/index.ts',
    'game': './src/game.ts',
    'game/web': './src/gameWeb.ts',
    'game/douyin': './src/gameDouyin.ts',
    'game/alipay': './src/gameAlipay.ts',
  },
  format: ['esm'],
  target: 'es2018',
  dts: true,
  clean: true,
  sourcemap: true,
})
