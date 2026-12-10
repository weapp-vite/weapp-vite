---
outline:
  - 2
  - 4
title: 快速开始
description: 从零创建或接入 weapp-vite 项目，快速跑通开发、构建、IDE 打开、CLI 透传与后续能力扩展。
keywords:
  - Weapp-vite
  - 微信小程序
  - guide
  - 快速开始
  - CLI
  - weapp-ide-cli
  - Vue SFC
---

# 快速开始 {#getting-started}

`weapp-vite` 当前已经不只是“把原生小程序改成 Vite 构建”这么简单。围绕一个项目，你通常会同时用到这几层能力：

- `weapp-vite`：开发、构建、分包策略、自动导入组件、自动路由、Web 预览、MCP。
- `weapp-ide-cli`：打开 IDE、预览、上传、automator 自动化，以及 CI 场景下的命令透传。
- `wevu`：当你使用 Vue SFC 或组合式运行时时，负责响应式、生命周期与最小化 `setData` 更新。
- `create-weapp-vite`：通过官方模板快速创建项目，并对齐目录、脚本与依赖。

如果你只是第一次接触，按本页流程走完即可。想深入某个功能时，再跳到后续专题页。

> [!TIP]
> `weapp-vite` CLI 同时支持完整命令 `weapp-vite` 与简写命令 `wv`，两者完全等价。模板脚本通常会封装成 `pnpm dev` / `pnpm build` / `pnpm open`，如果你直接调用 CLI，可以任选其一。

> [!IMPORTANT]
> 官方脚手架的 Node.js 支持范围为 **Node.js 22（至少 `22.23.4`）、24（至少 `24.22.1`）或 26（至少 `26.12.1`）及以上版本**。建议使用受支持 LTS 分支的最新安全补丁版本，并全局安装 `pnpm`（`npm i -g pnpm`）。

## Node.js 支持范围

框架及编译依赖链的官方支持范围为 `^22.23.4 || ^24.22.1 || >=26.12.1`：Node 22 至少 22.23.4、Node 24 至少 24.22.1，或 Node 26.12.1 及以上版本。Node 20、23、25 及低于上述最低版本的环境不在官方支持范围内。

CLI（含 `prepare`）与 Tailwind 集成发现实际 Node 版本超出该范围时，会提示升级并继续尝试执行，不会仅因版本号退出。旧版 Node 若缺少依赖所需的语法或 API，仍可能导致加载或执行失败；直接通过 Vite 或程序 API 消费时也受实际依赖兼容性限制。

建议升级至受支持 LTS 分支的最新安全补丁版本，再安装或更新依赖。包的 `engines.node` 声明保持不变；如果项目或团队启用了严格 engines 校验，包管理器仍可能拒绝安装。

`create-weapp-vite` 与框架采用相同的 Node 支持范围；Vite+ 模板要求 `^24.22.1 || >=26.12.1`。

发布候选在构建环境中打包，再在独立临时消费者中以严格 engines/peer 校验安装；CI 覆盖 Linux、Windows、macOS 的 Node 24.22.1、26.12.1 及 24/26 当前补丁版本，验证原生和 SFC 构建、prepare 与公开类型；Node 22 仍在支持范围内，但 CI 不再对其执行验证。

## 0. 准备工作

1. 下载并安装最新版 [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)。
2. 启动开发者工具，并先确认当前账号已登录。`weapp-ide-cli` / `weapp-vite` 现在会在调用前自动尝试预热 DevTools 安全设置，但首次仍建议手动确认开发者工具可正常工作。
3. 如果你希望命令行默认自动信任项目，可执行：
   ```sh
   weapp config set autoBootstrapDevtools true
   weapp config set autoTrustProject true
   ```
4. 如果你使用 VS Code，建议安装扩展市场里的 `weapp-vite` 扩展，获得命令入口、页面树、生成器、配置提示和 WXML 编辑器增强。详见 [VS Code 扩展](/guide/vscode-extension)。

## 1. 使用官方模板

<!-- tutorial-e2e:guide-create:start -->

### 1. 创建项目

执行以下命令，创建一个集成了 `weapp-vite` 的项目：

::: code-group

```sh [pnpm]
pnpm create weapp-vite
```

```sh [yarn]
yarn create weapp-vite
```

```sh [npm]
npm create weapp-vite@latest
```

```sh [bun]
bun create weapp-vite
```

:::

> [!TIP]
> pnpm 12.5.1 默认要求新版本发布满 24 小时（`minimumReleaseAge=1440`），因此 `pnpm create weapp-vite` / `pnpm create weapp-vite@latest` 在冷却期内可能选中成熟的旧版，即使官方源与缓存都正常。默认非严格模式支持为明确指定的精确版本记录例外；严格模式仍需等待或按 pnpm 提示与团队策略审批。遇到文档与旧版行为不同，先看[发布冷却期与精确版本恢复](/packages/create-weapp-vite#pnpm-release-age)，无需全局关闭安全检查。

::: details 生成的 `my-app` 项目中，默认包含以下内容:

```sh
.
├── README.md
├── package.json
├── project.config.json
├── project.private.config.json
├── src
│   ├── app.json
│   ├── app.scss
│   ├── app.ts
│   ├── components
│   │   └── HelloWorld
│   │       ├── HelloWorld.json
│   │       ├── HelloWorld.scss
│   │       ├── HelloWorld.ts
│   │       └── HelloWorld.wxml
│   ├── pages
│   │   └── index
│   │       ├── index.json
│   │       ├── index.scss
│   │       ├── index.ts
│   │       └── index.wxml
│   ├── sitemap.json
│   ├── theme.json
│   ├── utils
│   │   └── util.ts
│   └── vite-env.d.ts
├── tsconfig.json
├── tsconfig.node.json
└── vite.config.ts / weapp-vite.config.ts
```

:::

脚手架提供原生小程序、Wevu、Varo、TailwindCSS、TDesign 等模板。

要创建带 Varo 的微信小程序，可以在「选择模板」中选择 **Wevu + Varo 电商模板**，也可以直接指定模板名：

```sh
pnpm create weapp-vite@latest my-app wevu-varo
```

示例包含商品浏览与筛选、详情、购物车和模拟下单。「我的」提供订单记录与示例收货地址。Varo 组件源码可直接修改。已有项目可参考 [Varo Registry 指南](https://varo.weapp.dev/guide/shadcn-mode) 按需接入。

脚手架可选安装当前模板的 AI skills，默认跳过。也可在项目中手动安装，例如原生模板：

```sh
npx --yes skills add sonofmagic/skills --skill weapp-vite-best-practices
```

也可选择 pnpm 随依赖安装。Wevu / SFC、React 的命令和配置见 [AI Skills 使用指南](/guide/skills)。

脚手架生成的 `AGENTS.md` 带有可识别的生成标记，项目定制规则请放在 `AGENTS.local.md`，这样后续重新生成时不会被覆盖。

### 2. 安装依赖

::: code-group

```sh [pnpm]
pnpm i
```

```sh [yarn]
yarn
```

```sh [npm]
npm i
```

```sh [bun]
bun i
```

:::

### 3. 开始开发

#### 执行 `dev` 命令（已开启服务端口后再添加 `--open`）

::: code-group

```sh [pnpm]
pnpm dev
pnpm dev --open # 已开启服务端口时自动打开微信开发者工具
```

```sh [yarn]
yarn dev --open # 已开启服务端口时自动打开微信开发者工具
```

```sh [npm]
npm run dev -- --open # 已开启服务端口时自动打开微信开发者工具
```

```sh [bun]
bun dev --open # 已开启服务端口时自动打开微信开发者工具
```

:::

> [!TIP]
> 如果你当前是在 Codex、Claude Code、Cursor CLI 这类 AI 终端里工作，且配置保持默认 `weapp.forwardConsole.enabled = 'auto'`，那么 `pnpm dev --open` 在打开微信开发者工具后还会自动尝试把小程序 `console` 日志桥接回当前终端。
>
> 想手动进入持续监听模式时，可直接执行：
>
> ```sh
> wv ide logs --open
> # 或
> wv ide logs --open
> ```

### 4. 打开开发者工具

#### 执行 `open` 命令

::: code-group

```sh [pnpm]
pnpm open
```

```sh [yarn]
yarn open
```

```sh [npm]
npm run open
```

```sh [bun]
bun open
```

:::

> [!TIP]
> 如果命令行提示 “请先在微信开发者工具中开启服务端口”，请回到「微信开发者工具 → 设置 → 安全设置」重新勾选该选项，并重启开发者工具后再次运行命令。

<!-- tutorial-e2e:guide-create:end -->

## 2. 手动接入现有项目

### 1. 先准备一个原生项目

如果你不想用脚手架，也可以先用开发者工具创建一个“原生小程序”，再手动接入 Weapp-vite：

打开微信开发者工具 → 点击 `+` → 依次选择：

- `开发模式: 小程序`
- `后端服务: 不使用云服务`
- `模板选择: 基础（JS）`

> 使用 `JS` 基础模板创建项目，依然可以使用 `TypeScript`

![微信开发者工具创建基础项目](/images/create-project.png)

> 如果你创建的是 **TS 模板项目**，请在 `vite.config.ts` 或 `weapp-vite.config.ts` 中设置 [`weapp.srcRoot`](../config/paths.md#weapp-srcroot) 为 `'./miniprogram'`。

### 2. 接入 `weapp-vite`

如果你已经有运行中的小程序，希望在原目录上直接接入 Weapp-vite，请跳转到[《手动集成》](/guide/manual-integration)查看完整步骤（依赖安装、脚本配置、目录迁移等）。这里的快速开始章节仅演示模板创建流程。

完成依赖与脚本配置后，执行一次安装命令，确保 `node_modules` 就绪：

::: code-group

```sh [pnpm]
pnpm i
```

```sh [yarn]
yarn
```

```sh [npm]
npm i
```

```sh [bun]
bun i
```

:::

完成后，小程序 API 类型声明、`weapp-vite` 生成的支持文件，以及后续可选的自动路由 / 自动导入组件类型文件，都会逐步接入到编辑器提示体系里。

> 想要一步步把现有项目接入 Weapp-vite：参考[《手动集成》](/guide/manual-integration)。想知道 CLI 初始化做了哪些改动：阅读 [`wv init 做了什么?`](/deep/init)。

## 常用命令

完整参数、透传规则与更多示例可查看 [CLI 命令参考](/guide/cli)。

### 开发命令

```sh
pnpm dev
pnpm dev --open # 自动预热 DevTools 配置后打开微信开发者工具
pnpm dev -o # 自动预热 DevTools 配置后打开微信开发者工具
wv ide logs --open # 持续监听 DevTools console，并桥接回终端
```

命令会启动监听构建。保存后会自动重新编译并同步到开发目录；配合 `--open` 时，会先尝试预热 DevTools 配置，再直接拉起微信开发者工具。

### 构建命令

```sh
pnpm build
pnpm build --open # 预热 DevTools 配置后打开微信开发者工具，见下方
pnpm build -o # 预热 DevTools 配置后打开微信开发者工具，见下方
```

此时会执行生产构建，重新生成输出目录，并应用压缩、静态资源处理和分包产物整理。

### 打开微信开发者工具命令

```sh
pnpm open
wv ide setup .
```

`pnpm open` 会直接打开微信开发者工具；`wv ide setup .` 则只做 DevTools 配置预热，不会立即打开 IDE。

也可以通过 `weapp-vite` 直接调用 `weapp-ide-cli` 的完整命令能力（预览、上传、automator、config 等）：

```sh
# 直接透传（推荐在脚本中使用）
wv ide preview --project ./dist/build/mp-weixin
wv ide upload --project ./dist/build/mp-weixin -v 1.0.0 -d "release"
wv config lang en
wv screenshot --project ./dist/build/mp-weixin --json
wv compare --project ./dist/build/mp-weixin --baseline .screenshots/baseline/index.png --max-diff-pixels 100 --json

# 或使用命名空间透传
wv ide preview --project ./dist/build/mp-weixin
wv ide config show
wv ide setup .
```

> [!WARNING]
> `weapp-vite` 通常优先执行自己的原生命令，仅 catalog 命中的 IDE 命令才透传。兼容例外是旧顶层上传：`wv upload --project ./dist --version 1.2.3 --desc "release"` 或 `wv upload -p ./dist -v 1.2.3 -d "release"` 仍保持原行为，每次提示一次未来弃用；稳定的 `wv ide upload` 不弃用。`-p` 有旧标记时是 IDE 项目目录，否则是平台，不根据路径猜测；SDK 与旧参数混用会报错。六端构建使用 `wv upload/preview -p <platform>`，IDE 预览使用 `wv ide preview`；旧顶层预览不在兼容范围内。迁移到 SDK 时从源码项目根配置新凭据，用 `wv build --upload -p weapp --uv 1.2.3 --desc "release"`，不要把旧产物目录当作源码 root。帮助与完整分流规则见 [CLI 文档](/guide/cli#legacy-upload)。

## 下一步建议

- 想了解命令行能力边界：看 [CLI 命令参考](/guide/cli)。
- 想开始使用 Vue 单文件组件：看 [Vue SFC 开发](/guide/vue-sfc/) 和 [Wevu 概览](/wevu/)。
- 想减少手写 `app.json.pages` 与 `usingComponents`：看 [自动路由](/guide/auto-routes) 与 [自动导入组件](/guide/auto-import)。
- 想做 AI 协作或本地 MCP：看 [AI 协作](/guide/ai) 与 [@weapp-vite/mcp](/packages/mcp)。
  > 默认情况下 CLI 会自动尝试预热 DevTools 服务端口配置；如果你不希望自动处理，可执行 `weapp config set autoBootstrapDevtools false`。

> [!WARNING]
> Linux 目前没有官方微信开发者工具，请安装社区版：[msojocs/wechat-web-devtools-linux](https://github.com/msojocs/wechat-web-devtools-linux)，并把 `wechat-devtools-cli` 链接到系统 `PATH`，例如：

```sh
sudo ln -s /opt/apps/io.github.msojocs.wechat-devtools-linux/files/bin/bin/wechat-devtools-cli /usr/local/bin/
```

### 生成组件命令

```sh
pnpm g [filename]
```

用于快速生成页面/组件/App 等基础文件，详见 [生成脚手架](/guide/generate)。

## 简易配置项

如果你用微信开发者工具创建的是 **TypeScript 模板**（源码目录为 `miniprogram/`），需要把 `weapp.srcRoot` 指向它；否则按模板默认的 `src/` 即可。

配置项可以与 `vite` 通用，同时加入了 `weapp-vite` 的扩展:

`vite.config.[m]ts` 或 `weapp-vite.config.[m]ts`:

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    // 让 weapp-vite 知道 app.json / pages/ 在哪个目录下
    srcRoot: './miniprogram',
  },
})
```

Tailwind CSS 4 项目可以直接使用内置的 `weapp.tailwindcss` 配置，无需注册 `weapp-tailwindcss/vite` 插件；未配置时，实际引入 `@import "tailwindcss"` 会自动启用。旧项目如果仍注册外部插件，`weapp-vite` 会输出迁移警告并自动移除它。

更多配置见：[/config/](/config/)

如果两个文件同时存在，`weapp-vite` 会合并其中的 `weapp` 配置，优先级为 `weapp-vite.config.*` 高于 `vite.config.*`。
