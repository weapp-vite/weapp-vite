import { defineConfig } from 'weapp-vite'

export default defineConfig({
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  weapp: {
    srcRoot: 'src',
    react: { renderMode: 'auto' },
  },
})
