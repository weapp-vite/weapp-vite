import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  publicDir: 'public/dungeon',
  build: { outDir: 'dist/web/dungeon' },
})
