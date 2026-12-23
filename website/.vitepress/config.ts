import type { HeadConfig } from 'vitepress'
import type { DefaultTheme } from 'vitepress/theme'
import type { DocsThemeConfig } from './deployment/index.ts'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { docsPreviewRobots } from 'repoctl/docs-context'
import AutoImport from 'unplugin-auto-import/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import Components from 'unplugin-vue-components/vite'
import { defineConfig } from 'vitepress'
import {
  groupIconMdPlugin,
  groupIconVitePlugin,
} from 'vitepress-plugin-group-icons'
import llmstxt, {
  copyOrDownloadAsMarkdownButtons,
} from 'vitepress-plugin-llms'
import { withMermaid } from 'vitepress-plugin-mermaid'
import { createVueOxcTsconfigGuard } from '../../scripts/vite/vueOxcTsconfigGuard'
import { wevuApiSidebarItems } from './data/wevuApiSidebar'
import { docsDeploymentAssets } from './deployment/assets.ts'
import { getDocsDeployment } from './deployment/index.ts'
import { createSeoHead, transformPageDataForSeo } from './seo'
import { WEAPI_CAPABILITY_GROUPS } from './shared/weapiCapabilities'
import { siteBaseUrl } from './site'

const deployment = getDocsDeployment(process.env.REPO_DOCS_CHANNEL, process.env.REPO_DOCS_URL)

const vueSharedEsmPath = fileURLToPath(
  new URL(
    '../node_modules/@vue/shared/dist/shared.esm-bundler.js',
    import.meta.url,
  ),
)
const atomGitSocialSvg = readFileSync(
  fileURLToPath(new URL('../public/AtomGit.svg', import.meta.url)),
  'utf8',
).replace(/fill="#[0-9a-fA-F]{3,8}"/g, 'fill="currentColor"')
const EXTERNAL_LINK_REGEX = /^https?:\/\//

function sanitizeSidebarLinks(
  sidebar?: DefaultTheme.Sidebar,
): DefaultTheme.Sidebar | undefined {
  const cleanItems = (
    items?: DefaultTheme.SidebarItem[],
  ): DefaultTheme.SidebarItem[] =>
    (items ?? [])
      .map((item) => {
        const cleanedChildren = item.items ? cleanItems(item.items) : undefined
        const link = typeof item.link === 'string' ? item.link : ''
        const isExternal = EXTERNAL_LINK_REGEX.test(link)
        const isHashLink = link.includes('#')

        if (isHashLink || (isExternal && (!cleanedChildren || cleanedChildren.length === 0))) {
          return null
        }

        if (item.items && !link && cleanedChildren?.length === 0) {
          return null
        }

        return {
          ...item,
          ...(cleanedChildren ? { items: cleanedChildren } : {}),
        }
      })
      .filter(Boolean) as DefaultTheme.SidebarItem[]

  if (Array.isArray(sidebar)) {
    return cleanItems(sidebar)
  }

  if (sidebar && typeof sidebar === 'object') {
    return Object.fromEntries(
      Object.entries(sidebar).map(([base, items]) => [
        base,
        cleanItems(items as DefaultTheme.SidebarItem[]),
      ]),
    )
  }

  return sidebar
}

const guideSidebarItems: DefaultTheme.SidebarItem[] = [
  {
    text: '开始使用',
    collapsed: false,
    items: [
      { text: '快速开始', link: '/guide/' },
      {
        text: '什么是 Weapp-vite ?',
        link: '/guide/what-is-weapp-vite',
      },
      { text: 'CLI', link: '/guide/cli' },
      { text: 'VS Code 扩展', link: '/guide/vscode-extension' },
      { text: 'AI 协作', link: '/guide/ai' },
      { text: 'AI Skills', link: '/guide/skills' },
      { text: 'AI 任务工作流', link: '/guide/ai-workflows' },
      { text: '改动验收', link: '/guide/acceptance' },
      { text: '独立 Agent', link: '/guide/agent/' },
      { text: '目录结构', link: '/guide/directory-structure/' },
      { text: '手动集成', link: '/guide/manual-integration' },
    ],
  },
  {
    text: '原生增强',
    collapsed: false,
    items: [
      {
        text: 'Vue SFC 开发',
        link: '/guide/vue-sfc/',
      },
      { text: 'Alias 别名', link: '/guide/alias' },
      { text: '标准 Vite 插件 / Vite+', link: '/guide/vite-plugin' },
      { text: '自动构建 npm', link: '/guide/npm' },
      { text: '生成脚手架', link: '/guide/generate' },
      { text: '自动路由', link: '/guide/auto-routes' },
      { text: '页面 Layout', link: '/guide/layouts' },
      {
        text: '自动导入组件',
        collapsed: false,
        items: [
          { text: '自动导入组件', link: '/guide/auto-import' },
          { text: '自定义 Resolver', link: '/guide/auto-import-resolver' },
        ],
      },
      { text: 'WXML 增强', link: '/guide/wxml' },
      { text: 'WXSS 注意点', link: '/guide/wxss' },
      { text: 'JSON 智能提示', link: '/guide/json-intelli-sense' },
      { text: 'TS/JS 生成 JSON', link: '/guide/json-enhance' },
      { text: '分包指南', link: '/guide/subpackage' },
      { text: '共享 Chunk', link: '/guide/chunks' },
      {
        text: 'Prelude 与 Web 注入',
        collapsed: false,
        items: [
          { text: '功能概览', link: '/guide/app-prelude-web-runtime' },
          { text: 'App Prelude', link: '/guide/app-prelude' },
          { text: 'Web Runtime 全局对象注入', link: '/guide/web-runtime-globals' },
        ],
      },
      { text: '组件库构建', link: '/guide/lib-mode' },
      { text: '静态资源优化', link: '/guide/image-optimize' },
      { text: '插件开发', link: '/guide/plugin' },
      { text: '宿主识别', link: '/guide/vite-plugin-host' },
    ],
  },
  {
    text: '实验能力',
    collapsed: false,
    items: [
      { text: '多平台构建', link: '/guide/multi-platform' },
      {
        text: '上传与预览指南',
        link: '/guide/upload',
        collapsed: true,
        items: [
          { text: '环境与自动版本', link: '/guide/upload/environments' },
          { text: '微信', link: '/guide/upload/weapp' },
          { text: '小红书', link: '/guide/upload/xhs' },
          { text: '抖音', link: '/guide/upload/tt' },
          { text: '支付宝与淘宝边界', link: '/guide/upload/alipay' },
          { text: '京东', link: '/guide/upload/jd' },
          { text: '百度', link: '/guide/upload/swan' },
        ],
      },
      { text: 'WXS 增强', link: '/guide/wxs' },
      { text: 'Web 兼容矩阵', link: '/guide/web-compat-matrix' },
    ],
  },
  { text: '生态集成', link: '/integration/tailwindcss' },
  { text: '配置与 API', link: '/config/' },
  { text: '常见问题', link: '/troubleshoot/index' },
  { text: '调试与贡献', link: '/guide/debug' },
  { text: '模块化风格', link: '/guide/module' },
  {
    text: '深入 Weapp-vite',
    collapsed: false,
    items: [
      {
        text: 'Init 做了什么',
        link: '/deep/init',
      },
      {
        text: '依赖扫描',
        link: '/deep/scan',
      },
      {
        text: '配置服务',
        link: '/deep/config-service',
      },
      {
        text: '形式化状态机（TLA-ts）',
        link: '/deep/tla-statecharts',
      },
    ],
  },
]

const directoryStructureSidebarItems: DefaultTheme.SidebarItem[] = [
  {
    text: '目录结构',
    collapsed: false,
    items: [
      { text: '总览', link: '/guide/directory-structure/' },
      {
        text: '根目录',
        collapsed: false,
        items: [
          {
            text: 'vite.config.ts',
            link: '/guide/directory-structure/vite-config',
          },
          {
            text: 'project.config.json',
            link: '/guide/directory-structure/project-config',
          },
          {
            text: 'package.json',
            link: '/guide/directory-structure/package-json',
          },
          { text: 'public/', link: '/guide/directory-structure/public' },
        ],
      },
      {
        text: '源码根目录',
        collapsed: false,
        items: [
          {
            text: '&lt;srcRoot&gt;/',
            link: '/guide/directory-structure/src-root',
          },
        ],
      },
      {
        text: '应用入口',
        collapsed: false,
        items: [
          { text: 'app.(js|ts)', link: '/guide/directory-structure/app-ts' },
          { text: 'app.vue', link: '/guide/directory-structure/app-vue' },
          {
            text: 'app.json(.js|.ts)?',
            link: '/guide/directory-structure/app-json',
          },
          {
            text: 'app.(css|scss|wxss|...)',
            link: '/guide/directory-structure/app-style',
          },
          {
            text: 'custom-tab-bar/',
            link: '/guide/directory-structure/custom-tab-bar',
          },
          { text: 'app-bar/', link: '/guide/directory-structure/app-bar' },
        ],
      },
      {
        text: '页面与组件',
        collapsed: false,
        items: [
          { text: 'layouts/', link: '/guide/directory-structure/layouts' },
          { text: 'pages/', link: '/guide/directory-structure/pages' },
          {
            text: 'components/',
            link: '/guide/directory-structure/components',
          },
        ],
      },
      {
        text: '分包与共享',
        collapsed: false,
        items: [
          {
            text: '&lt;subPackageRoot&gt;/',
            link: '/guide/directory-structure/subpackages',
          },
          { text: 'shared/', link: '/guide/directory-structure/shared' },
          { text: 'utils/', link: '/guide/directory-structure/utils' },
          { text: 'workers/', link: '/guide/directory-structure/workers' },
        ],
      },
      {
        text: '生成文件',
        collapsed: false,
        items: [
          {
            text: '类型声明文件',
            link: '/guide/directory-structure/generated-files',
          },
        ],
      },
    ],
  },
]

const communitySidebarItems: DefaultTheme.SidebarItem[] = [
  {
    text: '社区',
    collapsed: false,
    items: [
      {
        text: '优秀案例展示',
        link: '/community/showcase',
      },
      {
        text: '加入技术交流群',
        link: '/community/group',
      },
    ],
  },
  {
    text: '生态集成',
    collapsed: false,
    items: [
      { text: 'Tailwindcss 集成', link: '/integration/tailwindcss' },
      { text: 'Vue-mini 集成', link: '/integration/vue-mini' },
      { text: 'Wot UI 与 uni-app', link: '/integration/wot-ui' },
      { text: 'uview-plus 与 uni-app', link: '/integration/uview-plus' },
      { text: 'Tdesign 集成', link: '/integration/tdesign' },
      { text: 'Vant Weapp 集成', link: '/integration/vant' },
      {
        text: 'miniprogram-computed 集成',
        link: '/integration/miniprogram-computed',
      },
    ],
  },
]

const blogSidebarItems: DefaultTheme.SidebarItem[] = [
  {
    text: '最新文章',
    collapsed: false,
    items: [
      {
        text: 'Weapp-vite@6：支持 Vue SFC！',
        link: '/blog/release6',
      },
      {
        text: 'Weapp-vite@6 原理拆解',
        link: '/blog/release6-principles',
      },
      {
        text: '4.0 版本发布',
        link: '/blog/release4',
      },
      {
        text: '1.7.x 更新',
        link: '/blog/release1_7',
      },
      {
        text: 'Weapp-vite 发布了!',
        link: '/blog/announce',
      },
    ],
  },
]

const wevuExtensionItems: DefaultTheme.SidebarItem[] = [
  { text: '@wevu/hooks', link: '/packages/wevu-hooks' },
  { text: '@wevu/echarts', link: '/packages/wevu-echarts' },
  { text: '@wevu/pixijs', link: '/packages/wevu-pixijs' },
  { text: '@wevu/a2ui（实验）', link: '/packages/wevu-a2ui' },
  { text: '@wevu/bloub', link: '/packages/wevu-bloub' },
]

const packagesSidebarItems: DefaultTheme.SidebarItem[] = [
  {
    text: '快速开始',
    collapsed: false,
    items: [
      { text: '周边包总览', link: '/packages/' },
      { text: 'create-weapp-vite', link: '/packages/create-weapp-vite' },
    ],
  },
  {
    text: '工程与交付',
    collapsed: true,
    items: [
      { text: 'weapp-ide-cli', link: '/packages/weapp-ide-cli' },
      { text: 'rolldown-require', link: '/packages/rolldown-require/index.zh' },
      { text: 'vite-plugin-performance', link: '/packages/vite-plugin-performance' },
      { text: '@weapp-vite/oxlint', link: '/packages/oxlint' },
      { text: '@weapp-vite/oxfmt', link: '/packages/oxfmt' },
      { text: '@weapp-vite/language-service', link: '/packages/language-service' },
      { text: '@weapp-vite/wxml', link: '/packages/wxml' },
      { text: '@weapp-vite/ast', link: '/packages/ast' },
      { text: '@weapp-vite/ast-native', link: '/packages/ast-native' },
      { text: '@weapp-vite/hmr', link: '/packages/hmr' },
      { text: '@weapp-vite/upload', link: '/packages/upload' },
      { text: '@weapp-vite/qr', link: '/packages/qr' },
      { text: '@weapp-vite/tailwindcss', link: '/packages/tailwindcss' },
      { text: '@weapp-vite/dashboard', link: '/packages/dashboard' },
      { text: '@weapp-vite/acceptance', link: '/packages/acceptance' },
      { text: '@weapp-vite/devtools-runtime', link: '/packages/devtools-runtime' },
      { text: '@weapp-vite/miniprogram-automator', link: '/packages/miniprogram-automator' },
      { text: 'mpcore 小程序测试', link: '/packages/mpcore-test' },
      { text: '@mpcore/core', link: '/packages/mpcore-core' },
      { text: '@mpcore/simulator', link: '/packages/mpcore-simulator' },
      { text: '@mpcore/vitest', link: '/packages/mpcore-vitest' },
      { text: '@mpcore/weapp-vite', link: '/packages/mpcore-weapp-vite' },
      { text: '@wevu/test-utils', link: '/packages/wevu-test-utils' },
    ],
  },
  {
    text: '运行时与跨端',
    collapsed: false,
    items: [
      { text: '@wevu/compiler', link: '/packages/wevu-compiler' },
      { text: '@wevu/json-render（实验）', link: '/packages/wevu-json-render' },
      { text: '@wevu/json-render-components', link: '/packages/wevu-json-render-components' },
      { text: '@wevu/query', link: '/packages/wevu-query' },
      ...wevuExtensionItems,
      { text: '@wevu/web-apis', link: '/packages/wevu-web-apis' },
      { text: '@weapp-vite/react', link: '/packages/react' },
      { text: '@weapp-vite/glass-easel-web-adapter', link: '/packages/glass-easel-web-adapter' },
      { text: '@weapp-core/api', link: '/packages/weapi/' },
      { text: '@wevu/api（兼容入口）', link: '/wevu/api-package' },
      { text: '@weapp-vite/i18n', link: '/packages/i18n' },
      { text: '@weapp-vite/web', link: '/packages/web' },
    ],
  },
  {
    text: 'AI 与编辑器',
    collapsed: false,
    items: [
      { text: '@weapp-vite/mcp', link: '/packages/mcp' },
      { text: '@weapp-agent/cli', link: '/packages/weapp-agent-cli' },
      { text: '@weapp-vite/volar', link: '/packages/volar' },
      { text: '@weapp-vite/eslint', link: '/packages/eslint' },
    ],
  },
  {
    text: '@weapp-core 基础包',
    collapsed: true,
    items: [
      { text: '@weapp-core/constants', link: '/packages/core-constants' },
      { text: '@weapp-core/init', link: '/packages/core-init' },
      { text: '@weapp-core/logger', link: '/packages/core-logger' },
      { text: '@weapp-core/schematics', link: '/packages/core-schematics' },
      { text: '@weapp-core/shared', link: '/packages/core-shared' },
      { text: '@weapp-core/types', link: '/packages/core-types' },
    ],
  },
  {
    text: '参考手册',
    collapsed: true,
    items: [
      {
        text: 'rolldown-require 中文',
        collapsed: true,
        items: [
          { text: '介绍', link: '/packages/rolldown-require/index.zh' },
          { text: 'API 与选项', link: '/packages/rolldown-require/options.zh' },
          { text: '加载流程与缓存', link: '/packages/rolldown-require/cache.zh' },
        ],
      },
      {
        text: 'rolldown-require English',
        collapsed: true,
        items: [
          { text: 'Overview', link: '/packages/rolldown-require/' },
          { text: 'API & options', link: '/packages/rolldown-require/options' },
          { text: 'Loading flow & cache', link: '/packages/rolldown-require/cache' },
        ],
      },
    ],
  },
]

const wevuSidebarItems: DefaultTheme.SidebarItem[] = [
  {
    text: 'Wevu',
    collapsed: false,
    items: [
      { text: '概览', link: '/wevu/' },
      { text: '快速上手', link: '/wevu/quick-start' },
      { text: '运行时与生命周期', link: '/wevu/runtime' },
      { text: 'defineComponent（组件）', link: '/wevu/component' },
      { text: 'Store（状态管理）', link: '/wevu/store' },
      { text: 'Store 迁移指南', link: '/wevu/store-migration' },
      {
        text: 'API 参考',
        link: '/wevu/api/',
        target: '_blank',
        rel: 'noreferrer',
      },
    ],
  },
  {
    text: 'Vue SFC 开发',
    collapsed: false,
    items: [
      { text: '总览', link: '/wevu/vue-sfc/' },
      { text: '基础与组成', link: '/wevu/vue-sfc/basics' },
      { text: '配置与宏', link: '/wevu/vue-sfc/config' },
      { text: '模板与指令', link: '/wevu/vue-sfc/template' },
      { text: '示例', link: '/wevu/vue-sfc/examples' },
      { text: '调试与排错', link: '/wevu/vue-sfc/troubleshoot' },
    ],
  },
  {
    text: 'Wevu 扩展包',
    collapsed: false,
    items: wevuExtensionItems,
  },
  {
    text: 'Namespace 导出',
    collapsed: false,
    items: [
      { text: 'wevu/api', link: '/wevu/api-package' },
      { text: 'wevu/fetch', link: '/wevu/fetch' },
      { text: 'wevu/router', link: '/wevu/router' },
      { text: 'JSX 类型入口', link: '/wevu/jsx-runtime' },
    ],
  },
  {
    text: '进阶与迁移',
    collapsed: false,
    items: [
      {
        text: '兼容性与注意事项',
        link: '/wevu/compatibility',
      },
      { text: 'Vue 3 兼容性说明（完整）', link: '/wevu/vue3-compat' },
      {
        text: '从原生小程序迁移到 Vue SFC',
        link: '/wevu/migration/from-native-to-vue-sfc',
      },
      { text: 'Wevu vs Vue 3（核心差异）', link: '/wevu/vue3-vs-wevu' },
    ],
  },
  {
    text: '扩展阅读',
    collapsed: false,
    items: [
      {
        text: '为什么没有使用 @vue/runtime-core 的 createRenderer 来实现',
        link: '/wevu/why-not-runtime-core-create-renderer',
      },
      {
        text: 'Wevu 中的 setData 什么时候触发？',
        link: '/wevu/when-setdata-triggers',
      },
    ],
  },
]

const weapiSidebarItems: DefaultTheme.SidebarItem[] = [
  {
    text: '@weapp-core/api',
    collapsed: false,
    items: [
      { text: 'Docs 首页', link: '/packages/weapi/' },
      { text: 'wpi 概览', link: '/packages/weapi/overview' },
      { text: '兼容总览', link: '/packages/weapi/compat-overview' },
      {
        text: 'API 全量清单',
        link: '/packages/weapi/wx-method-list',
        collapsed: false,
        items: WEAPI_CAPABILITY_GROUPS.map(group => ({
          text: group.label,
          link: `/packages/weapi/wx-method-list/${group.key}`,
        })),
      },
      {
        text: '支付宝兼容矩阵',
        link: '/packages/weapi/alipay-compat-matrix',
        collapsed: true,
        items: WEAPI_CAPABILITY_GROUPS.map(group => ({
          text: group.label,
          link: `/packages/weapi/alipay-compat-matrix/${group.key}`,
        })),
      },
      {
        text: '抖音兼容矩阵',
        link: '/packages/weapi/douyin-compat-matrix',
        collapsed: true,
        items: WEAPI_CAPABILITY_GROUPS.map(group => ({
          text: group.label,
          link: `/packages/weapi/douyin-compat-matrix/${group.key}`,
        })),
      },
      { text: '兼容差异说明', link: '/packages/weapi/gap-notes' },
      {
        text: '平台独有 API 清单',
        link: '/packages/weapi/platform-only-methods',
      },
    ],
  },
]

const _handbookSidebarItems: DefaultTheme.SidebarItem[] = [
  {
    text: '开始上手',
    collapsed: false,
    items: [
      { text: '创建项目，跑起来', link: '/handbook/' },
      { text: '目录怎么放', link: '/handbook/project-structure' },
      { text: '环境变量和配置', link: '/handbook/env-and-config' },
      { text: '构建产物长什么样', link: '/handbook/build-and-output' },
    ],
  },
  {
    text: '写页面',
    collapsed: false,
    items: [
      { text: '.vue 怎么变成小程序', link: '/handbook/sfc/' },
      { text: '模板和事件怎么写', link: '/handbook/sfc/template' },
      { text: '脚本逻辑怎么组织', link: '/handbook/sfc/script-setup' },
      { text: '样式和资源怎么处理', link: '/handbook/sfc/style' },
      { text: '组件怎么拆', link: '/handbook/sfc/components' },
      { text: '常用写法速查', link: '/handbook/sfc/cookbook' },
    ],
  },
  {
    text: '理解运行时',
    collapsed: false,
    items: [
      { text: 'Wevu 是什么，不是什么', link: '/handbook/wevu/' },
      { text: '响应式和生命周期', link: '/handbook/wevu/runtime' },
      { text: '组件通信', link: '/handbook/wevu/component' },
      { text: '状态管理', link: '/handbook/wevu/store' },
      { text: 'Store 迁移指南', link: '/wevu/store-migration' },
      { text: '表单和双向绑定', link: '/handbook/wevu/bind-model' },
    ],
  },
  {
    text: '做业务',
    collapsed: false,
    items: [
      { text: '页面跳转', link: '/handbook/navigation' },
      { text: '网络请求', link: '/handbook/network' },
      { text: '调用原生能力', link: '/handbook/native-apis' },
      { text: '分包', link: '/handbook/subpackages' },
    ],
  },
  {
    text: '上线和维护',
    collapsed: false,
    items: [
      { text: '性能优化', link: '/handbook/performance' },
      { text: '调试排错', link: '/handbook/debugging' },
      { text: '构建和发布', link: '/handbook/publish' },
      { text: '从旧项目迁移', link: '/handbook/migration' },
      { text: '速查索引', link: '/handbook/reference' },
    ],
  },
]

const configSidebarItems: DefaultTheme.SidebarItem[] = [
  {
    text: '配置总览',
    collapsed: false,
    items: [{ text: '配置概览', link: '/config/' }],
  },
  {
    text: '项目基础',
    collapsed: false,
    items: [
      { text: '基础目录与资源收集', link: '/config/paths' },
      { text: '构建输出与兼容', link: '/config/build-and-output' },
      { text: 'TypeScript 支持文件', link: '/config/typescript' },
      { text: 'Analyze 报告配置', link: '/config/analyze' },
    ],
  },
  {
    text: '应用结构与路由',
    collapsed: false,
    items: [
      { text: 'Route Rules 与 Layout', link: '/config/route-rules' },
      { text: '分包配置', link: '/config/subpackages' },
      { text: 'Worker 配置', link: '/config/worker' },
    ],
  },
  {
    text: 'Vue / Wevu 与模板编译',
    collapsed: false,
    items: [
      { text: 'JSON 配置', link: '/config/json' },
      { text: 'JS 配置', link: '/config/js' },
      { text: 'Vue SFC 配置', link: '/config/vue' },
      { text: 'Wevu 编译期配置', link: '/config/wevu' },
      { text: 'i18n 配置', link: '/config/i18n' },
      { text: '开发态 HMR 配置', link: '/config/hmr' },
      { text: 'WXML 配置', link: '/config/wxml' },
      { text: 'WXS 配置', link: '/config/wxs' },
      { text: '平台语言配置', link: '/config/language' },
      { text: '共享配置', link: '/config/shared' },
    ],
  },
  {
    text: 'Prelude 与 Web 注入',
    collapsed: false,
    items: [
      { text: 'App Prelude 配置', link: '/config/app-prelude' },
      { text: 'Web Runtime 全局对象注入配置', link: '/config/web-runtime-globals' },
    ],
  },
  {
    text: '组件、依赖与产物',
    collapsed: false,
    items: [
      { text: '自动导入组件配置', link: '/config/auto-import-components' },
      { text: '共享 Chunk 配置', link: '/config/chunks' },
      { text: 'npm 配置', link: '/config/npm' },
      { text: '库模式配置', link: '/config/lib' },
      { text: '生成脚手架配置', link: '/config/generate' },
    ],
  },
  {
    text: '实验能力',
    collapsed: false,
    items: [{ text: 'Web 运行时配置', link: '/config/web' }],
  },
]
// https://vitepress.dev/reference/site-config
// https://github.com/emersonbottero/vitepress-plugin-mermaid/issues/47
export default withMermaid(
  defineConfig<DocsThemeConfig>({
    lang: 'zh-CN',
    title: 'Weapp-vite',
    description:
      '面向小程序的现代工程化工具链，覆盖开发、构建、Vue SFC、Wevu、自动化、MCP 与多平台能力。',
    srcExclude: ['dist/**'],
    outDir: 'dist',
    // CI 环境不包含 gitignore 的 typedoc 产物，仅放行该目录的死链检查。
    ignoreDeadLinks: [/^\/wevu\/api(?:\/|$)/],
    themeConfig: {
      docsDeployment: { preview: deployment.preview, stableOrigin: deployment.stableOrigin },
      // https://vitepress.dev/reference/default-theme-config
      nav: [
        { text: '指引', link: '/guide/' },
        { text: '教程', link: '/handbook/' },
        { text: '配置', link: '/config/' },
        { text: 'Wevu', link: '/wevu/' },
        { text: 'Wevu API', link: '/wevu/api/' },
        { text: 'Wpi', link: '/packages/weapi/' },
        { text: '周边包', link: '/packages/' },
        { text: 'AI', link: '/ai' },
        { text: '社区', link: '/community/group' },
        { text: '迁移', link: '/migration/' },
        {
          text: '博客',
          link: blogSidebarItems?.[0]?.items?.[0]?.link as string,
        },
      ],
      logo: '/logo.svg',

      sidebar: {
        '/guide/directory-structure/': directoryStructureSidebarItems,
        //  [{
        //   text: '配置',
        //   collapsed: false,
        //   items: typedocSidebar,
        // }],
        '/guide/': guideSidebarItems,
        '/deep/': guideSidebarItems,
        '/troubleshoot/': guideSidebarItems,
        '/community/': communitySidebarItems,
        '/integration/': communitySidebarItems,
        '/blog/': blogSidebarItems,
        '/config/': configSidebarItems,
        '/packages/weapi/': weapiSidebarItems,
        '/packages/': packagesSidebarItems,
        '/wevu/api/': wevuApiSidebarItems,
        '/wevu/api-reference/': wevuApiSidebarItems,
        '/wevu/': wevuSidebarItems,
        '/handbook/': _handbookSidebarItems,
        // '/config/': [
        //   {
        //     text: '参考',
        //     items: [
        //       // {
        //       //   text: 'weapp-vite 配置项',
        //       //   link: '/config/',
        //       // },
        //       {
        //         text: '配置 Vite',
        //         link: 'https://cn.vitejs.dev/config/',
        //       },
        //     ],
        //   },
        // ],
        '/migration/': [
          {
            text: '迁移指南',
            items: [
              {
                text: '索引',
                link: '/migration/index',
              },
              {
                text: '从原生小程序迁移到 Weapp-vite / Wevu',
                link: '/wevu/migration/from-native-to-vue-sfc',
              },
              {
                text: '从 v5.x 迁移到 v6.x',
                link: '/migration/v6',
              },
              {
                text: '从 v4.x 迁移到 v5.x',
                link: '/migration/v5',
              },
              {
                text: '从 v3.x 迁移到 v4.x',
                link: '/migration/v4',
              },
              {
                text: '从 v2.x 迁移到 v3.x',
                link: '/migration/v3',
              },
            ],
          },
        ],
      },

      socialLinks: [
        {
          ariaLabel: 'AtomGit',
          icon: { svg: atomGitSocialSvg },
          link: 'https://atomgit.com/sonofmagic/weapp-vite',
        },
        { icon: 'github', link: 'https://github.com/weapp-vite/weapp-vite' },
      ],
      editLink: {
        pattern:
          'https://github.com/weapp-vite/weapp-vite/edit/main/website-weapp-vite/:path',
        text: '为此页提供修改建议',
      },
      outline: {
        label: '本页目录',
        level: [2, 3],
      },
      footer: {
        message: `Released under the MIT License.`,
        copyright:
          'Copyright © 2024-present <a target="_blank" ref="nofollow" href="https://github.com/sonofmagic">sonofmagic</a>',
      },
      search: {
        provider: 'local',
      },
    },
    markdown: {
      languageAlias: {
        env: 'ini',
        wxml: 'html',
      },
      languageLabel: {
        env: 'ENV',
        wxml: 'WXML',
      },
      config(md) {
        md.use(groupIconMdPlugin)
        md.use(copyOrDownloadAsMarkdownButtons)
      },
    },
    mermaid: {
      theme: 'default',
    },
    transformPageData(pageData) {
      transformPageDataForSeo(pageData, deployment.preview)
    },
    transformHead({ pageData }) {
      // VitePress 内建 404 不经过 Markdown 页面转换，单独补齐静态爬虫策略。
      return pageData.relativePath === '404.md' ? createSeoHead(pageData, deployment.preview) : []
    },
    head: [
      // 全站策略也覆盖运行时生成的未知路由与 404 页面。
      ...(deployment.preview ? [['meta', { name: 'robots', content: docsPreviewRobots }] as HeadConfig] : []),
      ['meta', { name: 'theme-color', content: '#95ec69' }],
      ['link', { rel: 'icon', type: 'image/svg+xml', href: '/logo.svg' }],
      ['link', { rel: 'icon', type: 'image/png', href: '/logo.png' }],
      // google analytics start
      [
        'script',
        {
          async: 'true',
          src: 'https://www.googletagmanager.com/gtag/js?id=G-89RF58SCYG',
        },
      ],
      [
        'script',
        {},
        `window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      gtag('js', new Date());
      gtag('config', 'G-89RF58SCYG');`,
      ],
      //  // google analytics end
      [
        'script',
        {},
        `var _hmt = _hmt || [];
(function() {
  var hm = document.createElement("script");
  hm.src = "https://hm.baidu.com/hm.js?b19c15773e6c3ca95c3fb6087148a99b";
  var s = document.getElementsByTagName("script")[0]; 
  s.parentNode.insertBefore(hm, s);
})();`,
      ],
    ],
    sitemap: deployment.preview
      ? undefined
      : {
          hostname: siteBaseUrl,
          transformItems: items => items.filter((item) => {
            return !String(item.url).includes('/react')
          }),
        },
    lastUpdated: true,
    vite: {
      server: {
        host: true,
      },
      resolve: {
        alias: {
          // 保留插件的 Markdown 转换，由网站组件管理渲染和主题监听，避免全局属性触发重绘。
          'vitepress-plugin-mermaid/Mermaid.vue': fileURLToPath(new URL('./components/mermaid/index.vue', import.meta.url)),
          // Fix SSR build error: mark.js deep import without extension in ESM
          'mark.js/src/vanilla.js': 'mark.js/dist/mark.es6.js',
          // Element Plus references @vue/shared directly in some ESM entries.
          // Map it explicitly to the browser ESM build to keep docs build stable under pnpm.
          '@vue/shared': vueSharedEsmPath,
        },
      },
      build: {
        chunkSizeWarningLimit: 2048,
      },
      // https://github.com/vuejs/vitepress/issues/3145
      // ssr: {
      //   noExternal: ['element-plus', 'gridstack', 'vue-echarts', 'echarts'],
      // },
      plugins: [
        docsDeploymentAssets(deployment),
        createVueOxcTsconfigGuard(),
        tailwindcss(),
        llmstxt({
          excludeBlog: false,
          ignoreFiles: ['dist/**', 'config/react.md', 'integration/react.md'],
          sidebar: configSidebar => sanitizeSidebarLinks(configSidebar),
        }),
        AutoImport({
          resolvers: [ElementPlusResolver()],
        }),
        Components({
          resolvers: [ElementPlusResolver()],
        }),
        groupIconVitePlugin(),
      ],
      css: {
        preprocessorOptions: {
          scss: {
            silenceDeprecations: ['legacy-js-api'],
          },
        },
      },
    },
  }),
)
