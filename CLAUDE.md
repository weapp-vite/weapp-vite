# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

weapp-vite is a modern build tool for WeChat miniprograms, built on top of Vite and Rolldown. It provides a Vite-like development experience for miniprogram development, supporting WXML, WXSS, TypeScript, Vue SFC, and component auto-imports.

### Vue Support

Vue SFC support is now **built directly into `weapp-vite`**.

- Vue files (`.vue`) are automatically processed
- Runtime API available at `weapp-vite/runtime`
- See [packages/weapp-vite/test/vue/README.md](packages/weapp-vite/test/vue/README.md) for details

## Common Commands

### Development

```bash
pnpm dev              # Watch mode for all packages (excludes apps, templates, website)
pnpm dev --filter=<package-name>  # Watch specific package
```

### Building

```bash
pnpm build            # Build core workspace packages and extensions
pnpm build:all        # Build every workspace, including apps/templates/e2e fixtures
pnpm build:pkgs       # Build packages/* and @weapp-core/* only
pnpm build:apps       # Build apps/* and templates/* only
pnpm ci               # CI build (excludes apps, templates, website)
```

### Testing

```bash
pnpm test             # Run tests
pnpm test:coverage    # Run tests with coverage
pnpm test:dev         # Watch mode for tests
pnpm e2e              # Run E2E tests
pnpm e2e:dev          # Watch mode for E2E tests
```

### Linting & Publishing

```bash
pnpm lint                    # Run linters via turbo
pnpm change                  # Add a pnpm change intent
pnpm change status           # Inspect pending release changes
pnpm release:stable:prepare  # Prepare the stable Release PR
pnpm release:stable:publish  # Publish stable packages
```

### Utility Scripts

```bash
pnpm builtin          # Fetch WeChat official components from docs
pnpm auto-import:components  # Update component resolvers (TDesign, Vant, WeUI)
pnpm vite:patch       # Patch Vite for .wxss support
pnpm script:init      # Initialize monorepo workspace
pnpm script:sync      # Sync workspace configuration
pnpm script:clean     # Clean generated files
pnpm script:mirror    # Mirror configuration across packages
```

### pnpm Versioning

```bash
pnpm change                 # Add a change intent under .changeset/
pnpm change status          # Show pending version changes
pnpm release:pre:alpha      # Enter the alpha lane
pnpm release:pre:beta       # Enter the beta lane
pnpm release:pre:rc         # Enter the rc lane
pnpm release:pre:next       # Enter the next lane
pnpm release:pre:publish    # Publish the current prerelease lane
pnpm release:pre:exit       # Exit prerelease mode
```

`.changeset/` is pnpm's change-intent storage directory. This repository does not use the Changesets CLI.

## Project Skills (Codex + Claude Code)

This repo maintains contributor skill source in `./skills`; package-owned consumer skills live directly in their owner package. This is an index, not a default installation list:

Repository-owned skills:

- `weapp-acceptance`
- `docs-and-website-sync`
- `release-and-changeset-best-practices`
- `weapp-devtools-e2e-best-practices`
- `native-to-weapp-vite-wevu-migration`

Package-owned consumer skills:

<!-- package-skills:start -->
- `mpcore/packages/test/skills/`: `mpcore-test`
- `packages-runtime/a2ui/skills/`: `wevu-a2ui-best-practices`
- `packages-runtime/json-render/skills/`: `wevu-json-render-best-practices`
- `packages-runtime/react/skills/`: `weapp-vite-react-best-practices`
- `packages-runtime/wevu/skills/`: `wevu-best-practices`
- `packages/weapp-vite/skills/`: `weapp-vite-best-practices`, `weapp-vite-vue-sfc-best-practices`
<!-- package-skills:end -->
- `skills/scripts/package-skills.mjs` discovers both source locations; there is no root distribution registry or generated package skill tree.
- Project-specific Claude skills can also live in `./.claude/skills` (for example: `playwright-cli`).

### Consumer projects

For a native project, install the source skill with npm, Yarn or any pnpm version:

```bash
npx skills add sonofmagic/skills --skill weapp-vite-best-practices
```

For Wevu / SFC, select core + SFC + Wevu skills; for React, core + React. Migration is optional.

pnpm >=12.11.0 also supports dependency installation: merge `skills: { dirs: [".agents/skills"] }` into `pnpm-workspace.yaml`, preserving team settings; run `pnpm install`, then interactive `pnpm approve`. Keep approval manual and let pnpm manage its links. Full commands, version differences and manual-entry safety: [AI Skills guide](https://vite.weapp.dev/guide/skills).

### Repository contributors

项目级 `AGENTS.md` 由 `scripts/agents/` 的结构化规则生成。修改规则后运行 `pnpm agents:generate`，提交前运行 `pnpm agents:check`；项目定制约束放在 `AGENTS.local.md`，不要直接修改带生成标记的 `AGENTS.md`。

To use this checkout's skills in local CLI environments (no global package install):

```bash
pnpm skills:link
```

Dry run:

```bash
pnpm skills:link:dry
```

Notes:

- Maintainer-only skills live in `maintainers/skills/*` and should not be treated as user-facing defaults.
- Running `pnpm skills:link` syncs repository-owned `skills/*`, package-local consumer skills, and `./.claude/skills/*`, so Codex can directly use project Claude skills too.
- When tasks clearly match one of the skill scopes above, load the corresponding `SKILL.md` and follow its workflow and references.
- 近期能力路由：编译产物页面/组件测试归 `mpcore-test`；stateful HMR、pluginRoot/dist-plugin、Web runtime、native AST、多平台原生构建归 `weapp-vite-best-practices`；React 19 JSX/TSX、render mode 和组件 bridge 归 `weapp-vite-react-best-practices`；Wevu JSX/TSX 与 `wevu/router` 归 `wevu-best-practices`；json-render catalog/spec 与 SpecStream 归 `wevu-json-render-best-practices`；A2UI 1.0 surface 与投影交互归 `wevu-a2ui-best-practices`；真实 DevTools/headless parity 归 `weapp-devtools-e2e-best-practices`。
- 每个公开 skill 的隐式触发元数据与其 `SKILL.md` 位于同一技能目录的 `agents/openai.yaml`；新增或调整 skill 时同步触发回归清单，评分脚本从清单派生用例清单。

## Architecture Overview

### Monorepo Structure

```
weapp-vite/
├── packages/weapp-vite/    # Main bundler package
├── @weapp-core/            # Shared core utilities
│   ├── init/               # Project initialization
│   ├── logger/             # Logging system
│   ├── schematics/         # Code generation
│   └── shared/             # Shared utilities
├── packages/rolldown-require/  # Custom require for Rolldown
├── packages/vite-plugin-performance/  # Performance monitoring
├── packages/weapp-ide-cli/  # CLI utilities
├── packages/@weapp-vite/   # Supporting packages
├── templates/              # Project templates
├── apps/                   # Demo apps
└── website/                # Documentation
```

### Core Build Pipeline

The system uses a **service-oriented architecture** centered around `CompilerContext`:

1. **ConfigService** - Loads and merges project configurations (`vite.config.ts`, `project.config.json`)
2. **ScanService** - Discovers project structure and entry points (pages, components)
3. **NpmService** - Manages npm packages and generates `miniprogram_npm`
4. **WxmlService** - Processes WXML templates, handles component resolution
5. **JsonService** - Processes JSON configuration files
6. **AutoImportService** - Handles component and API auto-imports
7. **AutoRoutesService** - Generates route configurations from file structure
8. **BuildService** - Orchestrates the Rolldown build process
9. **WatcherService** - File watching for hot reload

### Key Concepts

#### Rolldown Integration

- Uses Rolldown (Rust-based bundler) instead of Rollup for faster builds
- Custom `rolldown-require` package handles miniprogram-specific module resolution
- Rolldown is patched via `node_modules/.pnpm_patches/` for .wxss support

#### Auto-import System

- **Components**: Automatically imports components from WeChat APIs and UI libraries (TDesign, Vant, WeUI)
- **APIs**: Platform-specific API imports (weapp/h5)
- Component lists are scraped from official docs using `scripts/builtin.ts` and `scripts/update-auto-import-components.ts`

#### WXML Processing

- WXML templates are parsed and compiled to JavaScript
- Component discovery and dependency tracking
- Event binding extraction and virtual DOM generation

#### Platform Support

- **Native**: Traditional WeChat miniprogram rendering
- **Skyline**: New renderer with enhanced capabilities
- **Web**: Progressive Web App support

## Important Implementation Notes

### Package Manager

- **Must use pnpm** (enforced by `preinstall` script and `only-allow`)
- `shamefullyHoist: true` in `pnpm-workspace.yaml` for compatibility

### Build Tools

- **tsdown** builds TypeScript packages; development uses watch rebuilds instead of source stubs. Some packages also use tsc for declarations or Vite for application assets.
- **Vite 8** for development and application builds
- **Rolldown** for bundling
- **Turbo** for task orchestration

### Testing

- **Vitest** for unit tests
- E2E tests in `./e2e/` directory
- Test fixtures in `packages/weapp-vite/test/fixtures/`

### File Extensions

- `.wxss` is the miniprogram equivalent of `.css`
- `.wxml` is the miniprogram equivalent of `.html`
- The `vite:patch` script modifies Vite to support `.wxss` resolution

### Type Generation

- Volar support in `@weapp-vite/volar` package
- Auto-generated types for components and APIs

## AI 代码规范

### 语言规范

- 所有 AI 添加的 JSDoc 代码注释必须使用中文
- 所有 AI 添加的 pnpm change-intent 摘要段落必须使用中文

### 编码规范

- TypeScript + ESM + 2空格缩进
- 包名：kebab-case（如 `weapp-vite`）
- 变量/文件：camelCase（如 `myVariable`）
- 类/类型：PascalCase（如 `MyClass`）
- 优先使用命名导出，除非文件明确只导出一个默认导出
- Rust/native 加速路径默认把 JS ↔ Rust 通信次数视为首要性能约束之一；同一份源码上的多个小 AST 检查应优先合并为 batch analysis，一次传入源码、一次 parse、一次返回结构化结果。只有 profile 证明细粒度 native API 有净收益时，才把它放进热路径。
- native AST 快速路径必须保持可选依赖和显式启用；加载、解析或运行失败时回退现有 Babel/Oxc/Vue compiler 路径。新增 native 覆盖必须补 correctness 对齐测试和真实 profile。
- 保持 eslint/stylelint 干净，避免引入 TypeScript 错误
- 始终修复独立样式文件和 `.vue` 文件中 `<style>` 块的 stylelint 问题
- 如果源文件超过 300 行，评估是否拆分，并在 PR 说明中记录决策
- 拆分时优先使用目录布局：
  - `foo/index.ts`
  - `foo/style.ts`
  - `foo/helpers.ts`
  - 避免 `foo.style.ts` / `foo.helpers.ts`

### Commit 和 Changeset 规范

- 使用 Conventional Commits，如：`feat(weapp-vite): add css preprocess support`
- 每次提交前必须先跑与 staged 改动范围匹配的最小 lint 校验，不能把 eslint/stylelint 问题留给 CI 兜底
- `lefthook.yml` 属于强制校验层；hooks 安装、暂存文件 typecheck 和 commitlint 使用 repoctl 原生入口，仓库保留索引语义、ESLint/Stylelint 和领域检查，包括 linked `git worktree`。部分暂存由 Lefthook 原生隐藏和恢复；后续门禁失败时已完成的修复可能保留在索引，重试前先审阅。
- 推送前或提 PR 前，必须按改动范围补跑最小必要的 `lint` / `test` / `build` 校验，不能把 `pre-commit` 当成完整验证
- 对于用户可见或影响行为的变更，必须通过 `pnpm change` 添加 change intent
- 对于源码 bug 修复（包括带有单元/e2e 更新的 GitHub issue 修复），必须添加 change intent
- 如果发布包含 `weapp-vite`、`wevu` 或 `templates/` 下的内容，还需包含 `create-weapp-vite` 的 bump intent
- `.changeset/*.md` 是 pnpm change-intent 存储格式，不代表仓库仍使用 Changesets CLI
- 默认操作是仅提交：检查通过后直接提交变更，除非用户明确要求推送，否则不推送

## Development Workflow

When making changes:

1. Run `pnpm dev` to start watch mode for all packages
2. For changes in templates/apps, use specific filters: `pnpm dev --filter=<name>`
3. Run tests before committing: `pnpm test`
4. Use `pnpm lint` to check code style
5. Add pnpm change intents for user-facing changes: `pnpm change`

### Updating Component Lists

If WeChat adds new components or UI libraries update:

```bash
pnpm builtin                  # Update WeChat components
pnpm auto-import:components   # Update TDesign/Vant/WeUI
```
