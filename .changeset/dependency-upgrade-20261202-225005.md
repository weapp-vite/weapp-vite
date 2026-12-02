---
'@mpcore/core': patch
'@mpcore/simulator': patch
'@mpcore/test': patch
'@mpcore/vitest': patch
'@mpcore/weapp-vite': patch
'@weapp-agent/cli': patch
'@weapp-core/api': patch
'@weapp-core/constants': patch
'@weapp-core/init': patch
'@weapp-core/logger': patch
'@weapp-core/schematics': patch
'@weapp-core/shared': patch
'@weapp-core/types': patch
'@weapp-vite/acceptance': patch
'@weapp-vite/ast': patch
'@weapp-vite/ast-native': patch
'@weapp-vite/ast-native-darwin-arm64': patch
'@weapp-vite/ast-native-darwin-x64': patch
'@weapp-vite/ast-native-linux-arm64-gnu': patch
'@weapp-vite/ast-native-linux-x64-gnu': patch
'@weapp-vite/ast-native-win32-arm64-msvc': patch
'@weapp-vite/ast-native-win32-x64-msvc': patch
'@weapp-vite/dashboard': patch
'@weapp-vite/devtools-runtime': patch
'@weapp-vite/eslint': patch
'@weapp-vite/glass-easel-web-adapter': patch
'@weapp-vite/hmr': patch
'@weapp-vite/i18n': patch
'@weapp-vite/language-service': patch
'@weapp-vite/mcp': patch
'@weapp-vite/miniprogram-automator': patch
'@weapp-vite/oxfmt': patch
'@weapp-vite/oxlint': patch
'@weapp-vite/qr': patch
'@weapp-vite/react': patch
'@weapp-vite/tailwindcss': patch
'@weapp-vite/volar': patch
'@weapp-vite/web': patch
'@weapp-vite/wxml': patch
'@wevu/a2ui': patch
'@wevu/api': patch
'@wevu/compiler': patch
'@wevu/json-render': patch
'@wevu/json-render-components': patch
'@wevu/query': patch
'@wevu/test-utils': patch
'@wevu/web-apis': patch
'create-weapp-vite': patch
'rolldown-require': patch
'vite-plugin-performance': patch
'weapp-ide-cli': patch
'weapp-vite': patch
'wevu': patch
---

chore(deps): 自动补充依赖升级发布记录。
涉及包：
- @mpcore/simulator：dependencies.css-what
- @wevu/a2ui：dependencies.@a2ui/web_core
- @weapp-vite/glass-easel-web-adapter：devDependencies.playwright
- @weapp-vite/ast-native：Rust Oxc 0.161 AST API 迁移
- weapp-vite：dependencies.rolldown-plugin-dts、dependencies.vite-tsconfig-paths
- socket-io-chat 与 website：通过 workspace overrides 修复 engine.io、Wrangler/miniflare 与 ws 高危依赖
- create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板
