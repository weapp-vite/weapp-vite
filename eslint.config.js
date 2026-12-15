import { createJiti } from 'jiti'
import { defineEslintConfig } from 'repoctl/tooling'
import { fixtureOverrides } from './scripts/eslint/fixtureOverrides.js'

const jiti = createJiti(import.meta.url)
const {
  createMiniProgramRuntimeConfig,
  miniProgramRuntimePlugin,
} = await jiti.import('./packages/eslint/src/miniProgramRuntime.ts')

export default await defineEslintConfig({
  options: {
    miniProgram: true,
    vue: true,
    // 禁用外部格式化器，遵循仓库仅使用 ESLint/Stylelint 的约定。
    formatters: false,
    // tailwindcss: true,
    ignores: [
      '**/fixtures/**',
      // 冻结语料与证据按原字节校验，由 corpus:check 验证，不交给格式化器改写。
      'packages/wxml/test/corpus/**',
      // 独立样式由 Stylelint 校验，生成的路由声明由构建器维护。
      '**/*.{css,scss,less,wxss,acss,ttss,qss,jxss}',
      '**/typed-router.d.ts',
      'test/fixture-projects/**',
      // 保留第三方 SDK 和官方对照示例的原始代码。
      'apps/vite-native/utils/cos-wx-sdk-v5.js',
      'apps/tdesign-miniprogram-starter-retail/**',
      'website/guide/npm.md',
      'website/guide/wxs.md',
      'website/guide/json-intelli-sense.md',
      'website/config/*.md',
      'website/snippets',
      '**/*.auto.{js,ts}',
      '**/node_modules/**',
      // 发布模板由准备流程生成并使用消费者工具链检查，避免仓库规则二次改写。
      'packages/create-weapp-vite/templates/**',
      // 官方平台声明由生成器保留原始签名与许可证，生成副本不参与源码格式检查。
      '@weapp-core/types/.generated/**',
      '**/dist/**',
      '**/dist-*/**',
      '**/dist-plugin/**',
      '**/dist-web/**',
      '**/build/**',
      '!packages/weapp-vite/src/cli/commands/build/',
      '!packages/weapp-vite/src/cli/commands/build/**',
      '**/coverage/**',
      '!scripts/templateCorpus/coverage/',
      '!scripts/templateCorpus/coverage/**',
      '**/miniprogram_npm/**',
      '**/.vite/**',
      '**/.vite-inspect/**',
      '**/.turbo/**',
      '**/.cache/**',
      '**/.smartapp-automator/**',
      '**/__temp__/**',
      '**/.tmp/**',
      '**/.weapp-vite/**',
      '**/.wevu-config/**',
      'website/blog/release1_7.md',
      'node_modules/**',
      'packages/vite-plugin-performance/*.md',
      'website/guide/module.md',
      'packages/weapp-vite/modules/**',
      'packages/miniprogram-automator/src/internal/qr/vendor/reader/**',
      'packages/miniprogram-automator/src/internal/qr/vendor/terminal/**',
      'packages/qr/src/vendor/reader/**',
      'packages/qr/src/vendor/terminal/**',
      'templates/weapp-vite-wevu-tailwindcss-tdesign-retail-template/src/pages/category/components/goods-category/components/c-sidebar/README.md',
      'website/blog/release6.md',
      'docs/core-architecture.md',
      'apps/**/project.config.json',
      'apps/**/project.private.config.json',
      'e2e-apps/**/project.config.json',
      'e2e-apps/**/project.private.config.json',
      'templates/**/project.config.json',
      'templates/**/project.private.config.json',
      'e2e-apps/**/dist/**',
      'e2e-apps/**/dist-*/**',
      'e2e-apps/**/miniprogram_dist/**',
      'docs/reports/**',
      '.qoder/**',
      '.changeset/**',
    ],
    configs: [{
      rules: {
        'vue/no-useless-template-attributes': 'off',
      },
    }, {
      files: [
        'packages/dashboard/**/*.{js,ts,mjs,cjs,vue}',
        'apps/socket-io-chat/web/**/*.{js,ts,vue}',
        'website/**/*.{js,ts,vue}',
        'packages/weapp-vite/example/**/*.{js,ts,tsx,vue}',
        'mpcore/demos/web/**/*.{js,ts,tsx,vue}',
        'mpcore/packages/simulator/e2e/**/*.{js,ts,tsx,vue}',
      ],
      rules: {
        'wevu/no-risky-api': 'off',
        'wevu/no-unsupported-api': 'off',
        'wevu/no-unsupported-template-feature': 'off',
      },
    }, {
      files: ['**/*.md', '**/*.md/**'],
      rules: {
        'wevu/no-risky-api': 'off',
        'wevu/no-unsupported-api': 'off',
        'wevu/no-unsupported-template-feature': 'off',
      },
    }, {
      files: ['**/*.vue'],
      rules: {
        'vue/valid-v-on': ['error', { modifiers: ['catch', 'mut', 'capture'] }],
      },
    }, {
      ...createMiniProgramRuntimeConfig({
        files: [
          'packages-runtime/react/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
          'packages-runtime/wevu/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
          'packages-runtime/wevu-pixijs/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
          'packages-runtime/wevu-query/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
          'packages-runtime/json-render/src/{catalog,compat,core,path,projection,renderer,stream,types,useRenderer,validation}.ts',
          'packages-runtime/web-apis/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
          '@weapp-core/shared/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
          'apps/wevu-graphics-games/src/**/*.ts',
          'e2e-apps/*/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
          'templates/*/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
        ],
      }),
    }, {
      files: [
        'packages-runtime/react/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
        'packages-runtime/wevu/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
        'packages-runtime/wevu-pixijs/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
        'packages-runtime/wevu-query/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
        'packages-runtime/json-render/src/{catalog,compat,core,path,projection,renderer,stream,types,useRenderer,validation}.ts',
        '@weapp-core/shared/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}',
        'apps/wevu-graphics-games/src/**/*.ts',
      ],
      ignores: [
        '**/*.test.*',
        '**/*.spec.*',
        '**/src/node.{js,mjs,cjs,jsx,ts,mts,cts,tsx}',
      ],
      plugins: {
        'mini-program': miniProgramRuntimePlugin,
      },
      rules: {
        'mini-program/no-unsupported-runtime-api': 'error',
        'mini-program/no-implicit-runtime-polyfill': 'error',
      },
    }, {
      files: ['packages-runtime/web-apis/src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}'],
      plugins: {
        'mini-program': miniProgramRuntimePlugin,
      },
      rules: {
        // web-apis 是显式兼容层实现，读取宿主能力后自行提供 fallback。
        'mini-program/no-implicit-runtime-polyfill': 'off',
      },
    }, {
      files: [
        'packages/**/src/**/*.{js,ts,mjs,cjs,vue}',
        'packages-runtime/**/src/**/*.{js,ts,mjs,cjs,vue}',
        '@weapp-core/**/src/**/*.{js,ts,mjs,cjs,vue}',
        'apps/**/src/**/*.{js,ts,mjs,cjs,vue}',
        'e2e-apps/**/src/**/*.{js,ts,mjs,cjs,vue}',
        'templates/**/src/**/*.{js,ts,mjs,cjs,vue}',
      ],
      rules: {
        'e18e/prefer-object-has-own': 'off',
        'prefer-object-has-own': 'off',
      },
    }, {
      files: ['packages/**/src/**/*.{js,ts,mjs,cjs}', '@weapp-core/**/src/**/*.{js,ts,mjs,cjs}', 'scripts/**/*.{js,ts,mjs,cjs}'],
      rules: {
        'no-restricted-imports': ['error', {
          paths: [
            {
              name: 'chalk',
              message: '请使用 @weapp-core/logger 暴露的 colors 统一进行终端染色。',
            },
            {
              name: 'picocolors',
              message: '请使用 @weapp-core/logger 暴露的 colors 统一进行终端染色。',
            },
            {
              name: 'colorette',
              message: '请使用 @weapp-core/logger 暴露的 colors 统一进行终端染色。',
            },
            {
              name: 'kleur',
              message: '请使用 @weapp-core/logger 暴露的 colors 统一进行终端染色。',
            },
            {
              name: 'ansi-colors',
              message: '请使用 @weapp-core/logger 暴露的 colors 统一进行终端染色。',
            },
            {
              name: 'yoctocolors',
              message: '请使用 @weapp-core/logger 暴露的 colors 统一进行终端染色。',
            },
          ],
        }],
        'no-restricted-syntax': ['error', {
          selector: 'Literal[raw*="\\u001B["]',
          message: '请勿手写 ANSI 转义，改为使用 @weapp-core/logger 暴露的 colors。',
        }, {
          selector: 'Literal[raw*="\\u001b["]',
          message: '请勿手写 ANSI 转义，改为使用 @weapp-core/logger 暴露的 colors。',
        }, {
          selector: 'Literal[raw*="\\x1B["]',
          message: '请勿手写 ANSI 转义，改为使用 @weapp-core/logger 暴露的 colors。',
        }, {
          selector: 'Literal[raw*="\\x1b["]',
          message: '请勿手写 ANSI 转义，改为使用 @weapp-core/logger 暴露的 colors。',
        }, {
          selector: 'TemplateElement[value.raw*="\\u001B["]',
          message: '请勿手写 ANSI 转义，改为使用 @weapp-core/logger 暴露的 colors。',
        }, {
          selector: 'TemplateElement[value.raw*="\\u001b["]',
          message: '请勿手写 ANSI 转义，改为使用 @weapp-core/logger 暴露的 colors。',
        }, {
          selector: 'TemplateElement[value.raw*="\\x1B["]',
          message: '请勿手写 ANSI 转义，改为使用 @weapp-core/logger 暴露的 colors。',
        }, {
          selector: 'TemplateElement[value.raw*="\\x1b["]',
          message: '请勿手写 ANSI 转义，改为使用 @weapp-core/logger 暴露的 colors。',
        }],
      },
    }, {
      files: ['@weapp-core/logger/src/index.ts'],
      rules: {
        'no-restricted-imports': 'off',
      },
    }, {
      files: ['./packages/rolldown-require/**/*.ts'],
      rules: {
        'style/max-statements-per-line': 'off',
        'ts/no-use-before-define': 'off',
        'no-cond-assign': 'off',
        'ts/no-unsafe-function-type': 'off',
      },
    }, {
      files: ['apps/weapp-vite-web-demo/src/**/*.ts'],
      rules: {
        'no-console': 'off',
      },
    }, {
      files: ['package.json'],
      rules: {
        'e18e/ban-dependencies': 'off',
      },
    }, {
      files: ['packages/upload/package.json'],
      rules: {
        // 上传凭据保留 .env 声明顺序与 dotenv-expand 引用展开；升版复用 npm 的 semver 与 tinyexec 子进程语义。
        'e18e/ban-dependencies': 'off',
      },
    }, {
      files: ['packages/oxfmt/package.json', 'packages/oxlint/package.json', 'packages/language-service/package.json'],
      rules: {
        // 格式入口依赖跨平台进程启动及与 Vite Plus 一致的路径 glob 语义。
        'e18e/ban-dependencies': ['warn', { allowed: ['execa', 'fast-glob'] }],
      },
    }, {
      files: ['@weapp-core/shared/package.json', '@weapp-core/shared/test-d/get-value.test-d.ts'],
      rules: {
        // 既有公开 get 导出保留上游重载与 Options，发布声明需要同一依赖。
        'e18e/ban-dependencies': ['warn', { allowed: ['get-value'] }],
      },
    }, {
      files: [
        'packages/weapp-vite/package.json',
        'packages/create-weapp-vite/package.json',
        'packages/upload/src/autoMetadata.ts',
      ],
      rules: {
        // 构建器、脚手架与上传升版复用 npm 的 semver caret、预发布和版本递增语义。
        'e18e/ban-dependencies': 'off',
      },
    }, {
      files: ['scripts/templateCorpus/collect/github.ts', 'scripts/templateCorpus/generate/run.ts', 'scripts/templateCorpus/generate/input.ts'],
      rules: {
        // 受控编译保留跨平台进程语义，冻结源码投影沿用完整 glob 与隐藏文件匹配。
        'e18e/ban-dependencies': ['warn', { allowed: ['execa', 'micromatch'] }],
      },
    }, {
      files: ['packages-private/dimina-playground/package.json'],
      rules: {
        // 实验工具使用 execa 隔离编译进程，并保持 Windows 命令解析语义。
        'e18e/ban-dependencies': 'off',
      },
    }, {
      files: ['packages/tailwindcss/package.json'],
      rules: {
        // 来源匹配保留上游 micromatch 的 glob、隐藏文件与异常短路语义。
        'e18e/ban-dependencies': 'off',
      },
    }, {
      // Preserve Windows command resolution, abort handling and process cleanup semantics.
      files: ['packages/weapp-ide-cli/package.json', 'packages/agent-core/package.json', 'packages/agent-mini-program/package.json', 'packages/agent-cli/package.json', 'packages/acceptance/package.json'],
      rules: {
        'e18e/ban-dependencies': 'off',
      },
    }, {
      files: ['e2e-apps/request-clients-real/package.json', 'apps/socket-io-chat/package.json'],
      rules: {
        // 请求客户端与 Socket.IO 示例保留 Express 服务端集成，避免依赖升级改变示例协议。
        'e18e/ban-dependencies': 'off',
      },
    }, {
      files: ['packages/miniprogram-automator/src/Element.ts'],
      rules: {
        'ts/no-use-before-define': 'off',
      },
    }, {
      files: ['apps/wevu-vue-demo/src/**/*.vue'],
      rules: {
        'no-console': 'off',
        'ts/no-unused-vars': 'off',
      },
    }, {
      files: ['templates/weapp-vite-wevu-tailwindcss-tdesign-retail-template/src/**/*.{ts,vue,md}'],
      rules: {
        'no-console': 'off',
        'ts/no-use-before-define': 'off',
        'ts/no-unused-vars': 'off',
        'ts/no-redeclare': 'off',
        'ts/no-require-imports': 'off',
        'eqeqeq': 'off',
        'vue/eqeqeq': 'off',
        'vue/valid-v-for': 'off',
        'vue/no-unused-vars': 'off',
        'vue/no-use-v-if-with-v-for': 'off',
        'vue/no-parsing-error': 'off',
        'vue/no-template-shadow': 'off',
        'vue/valid-define-options': 'off',
        'style/max-statements-per-line': 'off',
        'style/no-mixed-operators': 'off',
        'prefer-promise-reject-errors': 'off',
        'regexp/no-useless-quantifier': 'off',
        'unicorn/no-new-array': 'off',
        'unicorn/prefer-number-properties': 'off',
        'jsdoc/check-param-names': 'off',
        'jsdoc/require-returns-description': 'off',
        'eslint-comments/no-unlimited-disable': 'off',
        'markdown/heading-increment': 'off',
        'no-self-assign': 'off',
      },
    }, {
      // 打包副本沿用源码元数据规则，保证先构建再 lint 与直接 lint 的结果一致。
      files: ['**/skills/*/agents/openai.yaml'],
      rules: {
        'yaml/plain-scalar': 'off',
      },
    }, {
      // 原样保留 repoctl 生成的工作流：publisher 核验 builder 完整字节的 SHA256。
      files: ['.github/workflows/repoctl-snapshot-build.yml', '.github/workflows/repoctl-snapshot-publish.yml'],
      rules: {
        'yaml/plain-scalar': 'off',
        'yaml/quotes': 'off',
      },
    }, {
      files: ['**/*.json'],
      rules: {
        'style/eol-last': 'off',
      },
    }, {
      files: ['**/*.test.{ts,js,mjs,cjs}', '**/*.spec.{ts,js,mjs,cjs}'],
      rules: {
        'e18e/prefer-static-regex': 'off',
      },
    }, {
      files: ['packages/miniprogram-automator/src/internal/compat.ts'],
      rules: {
        'e18e/prefer-static-regex': 'off',
      },
    }, {
      files: ['packages/miniprogram-automator/src/internal/compat/strings.ts'],
      rules: {
        'e18e/prefer-static-regex': 'off',
      },
    }, ...fixtureOverrides],
  },
})
