# Contributing

## 开发环境

本地 Node.js 使用 [`.node-version`](.node-version)；支持的 Node.js 范围和所用 pnpm 版本以根 [`package.json`](package.json) 为准。

CI 的 Node.js 支持线登记在 [`.github/ci-toolchain.json`](.github/ci-toolchain.json) 的 `node.support` 单表中，`minimum` 与 `preferred` 成对声明，最高一条的 `preferred` 必须与 `.node-version` 一致。两条支持线必须是相邻的偶数 LTS 主版本；Node.js 进入新的 LTS 时，同轮更新支持线表和 `.node-version`，否则 node-support 计划会因浮动主版本不符而失败。

PR 的 Vite Host Consumer 全部作业只使用最新支持线（`lts`），上一条支持线（`lts/-1`）的发布包验证由 `ci-vite-host-consumer.yml` 每日定时运行；Bun CLI 在定时验证和独立手动完整诊断中运行，手动指定 PR 时也可运行。

### Node 版本选择器

`.github/actions/setup-node/selector.mjs` 是版本解析的唯一出口，只接受三类输入，其余一律抛错（避免拼写错误静默透传给 `actions/setup-node`）：

| 写法 | 解析结果 | 语义 |
| --- | --- | --- |
| `default` | `.node-version` 精确值 | 钉版本，仅用于需要与仓库声明基线严格一致的步骤 |
| `lts` / `lts/*` | `lts/*` | **浮动**，最新支持线 |
| `lts-1` / `lts/-1` | `lts/-1` | **浮动**，上一支持线 |
| 精确 semver | 原样 | 策略 minimum，或跨作业冻结的当轮解析结果 |

空串一律拒绝：三个调用方 action 的 `node-version` 都是必填、没有默认值。此前空串等价于 `default`，一旦某个表达式展开为空（矩阵缺键、output 未产出）就会静默钉到仓库基线，把配置错误伪装成一次正常的基线运行。

裸 major（`24` / `26`）与任何未知写法都会被拒绝：仓库没有调用点传裸 major，且钉 preferred 会让 `check-latest` 恒真，破坏「别名浮动、精确版本钉死」的分层。精确版本还必须落在已登记支持线内且不低于该线 `minimum`，否则同样拒绝（`lts`/`lts-1` 当轮解析出的主版本若不在表内，说明 LTS 已换代，应先更新 `node.support`）。

两条别名必须保持浮动：node-support 计划靠 `lts`/`lts-1` 当轮解析出的实际主版本与策略表比对来发现 LTS 换代，若在选择器里把别名钉回策略表，漂移探测会失效。

写法按调用点分类，由 `scripts/ci-node-minimum.test.ts` 双向守卫（两侧都必须真的被覆盖，避免守卫被悄悄架空）：

- **仓库 composite 与 reusable workflow**（`./.github/actions/setup-node`、`setup-node-pnpm`、`setup-frozen-job`，以及跨 checkout 的 `./driver/`、`./candidate/`、`.tmp/pr-driver/` 副本）统一写 `lts` / `lts-1`。
- **官方 `actions/setup-node@`** 不认 `lts-1`，只能用原生 `lts/*` / `lts/-1`（checkout 之前或上游自有的边界）。

`setup-node-pnpm` 用 `$GITHUB_ACTION_PATH/../setup-node/selector.mjs` 引用选择器，而不是 `uses: ./.github/actions/setup-node`：跨 checkout 的 driver 副本必须运行**该 action 自己所属 ref** 的选择器与策略表，而 `uses:` 解析的是运行时 workspace，会指到被测 ref 的实现，破坏可信 driver 边界。调整 `.github/actions` 目录结构时必须同步这条引用。

`declaredOnlyMajors` 只参与策略自检（`validateCiToolchain` 把它与根 `engines.node` 声明的 major 双向绑定，防止「声明兼容」与「CI 验证」静默漂移），选择器并不读它 —— 未登记 major 的精确版本被拒绝是支持线表的直接结果，与 `declaredOnlyMajors` 无关。低于策略 `minimum` 的精确版本同样拒绝。仓库内不存在历史基线豁免清单：需要固定版本时，要么用 `default`，要么在 `ci-toolchain.json` 里登记一条支持线。

## PR 合并

所有 PR（包括发布和依赖升级 PR）统一使用 Squash merge，在目标分支形成一个提交。仓库仅允许 Squash merge；PR 内可保留开发过程中的多个提交，合并提交信息沿用仓库当前默认设置。

通过 GitHub CLI 合并时显式指定 `--squash`：

```bash
gh pr merge <编号> --squash
```

## PR 验证

本地 `pnpm verify --mode quick` 检查当前工作区，包含暂存、未暂存及未跟踪文件。Git `pre-push` 使用原生引用输入执行 `verify:push`，按实际待推 SHA 和远端旧 SHA 选择 quick 检查；新分支使用主线共同祖先，基线对象缺失时保守扩大范围。存在未提交改动或推送其他提交时，在独立工作树中按候选锁文件安装依赖后验证，不借用当前工作区的依赖链接或改动。

提 PR 前若修改了 `.github/`、工作流或 CI 验证脚本，先依次运行 `pnpm check:pr-admission`、`pnpm test:pr-actions` 和 `pnpm verify --mode quick`。前两项核对线上准入结构与工作流契约，quick 验证候选提交自身；`pre-push` 仍会按实际引用再次执行适用检查。

macOS PR 检查由 [本机 macOS CI 运维说明](docs/ci-macos-runners.md) 管理。PR CI 根据冻结 diff 的 macOS 路径策略按需调度，涉及 Darwin 原生扩展、macOS 专属运行时代码、平台依赖或 runner 配置时才启动 macOS lane。命中后，专用一次性 VM runner 只服务 allowlist 维护者从本仓库发起的 PR，其他 PR 使用 GitHub-hosted macOS 15，均作为必需 lane，离线时不自动切换或静默跳过。主线定时任务、Release 和手动平台验证继续保留 macOS 覆盖。

quick 运行本地静态检查、适用配置与生成契约、直接变更和相邻单测、包级源码类型检查；缺少可证明直接相关的存续单测时，将完整包测试明确留给 review / CI。`test:pure` 也遵守相同筛选，不因工具或 E2E 文件变更启动整包测试或 runtime suite。review 保留完整包测试、消费者、公开类型及受管 E2E 入口，CI 继续承担全部适用矩阵与汇总。

根贡献指南、README、许可证和代理约定运行适用的静态检查；生成的 `AGENTS.md` 及其规则输入继续运行 `agents:check`，public skill 合约文件与规则输入继续运行 `skills:check`。包文档、显式构建输入、锁文件、全局配置及未知输入保留各自验证归属。删除和重命名仍检查受影响路径，不按新文件名忽略原有影响。

PR CI 将仅含上述根政策文档或 skill 专属文件的改动路由到轻量任务：包内 `skills/`、`skills/` 正文（不含被生成器和单测引用的 `skills/scripts/` 代码）、skill 校验输入、发布说明和官网 skill 文档，以及同轮 `skills/` 变更所属包的 `package.json`。轻量任务只 lint 冻结路径并运行适用的 `agents:check`、`skills:check`、发布说明门禁和 `seo:quality:strict`，其余矩阵全部跳过。混入其他源码、变更清单被截断或基准 PR 仍走完整选择；skill 专属 PR 因此不会验证官网构建和部署。

### 新增或调整 Skill

按 [Skills 指南](website/guide/skills.md) 补齐技能正文、触发回归用例、`maintainers/skillValidation/cases.json`、changeset 与速查表；随后运行 `pnpm agents:generate` 刷新随依赖安装表，再运行 `pnpm skills:check`。仅含 skill 内容与相关文档的 PR 会走轻量检查。

同一候选提交、比较基线、工具链、环境和验证策略的推送重试，可以复用本地全部适用 quick 任务成功的精确回执。回执不替代 CI、公开类型、消费者或 runtime 验收。每轮 PR 提交仍须通过原生 CI 审批，完成本轮全部适用检查及其后置汇总；本地 quick 的 `partial` 表示仍有后续验收，不能宣称 PR 已完成验证。不要使用 `--no-verify` 或通用跳过开关作为提速方式。

### 并发模型验证

`packages/` 和 `packages-runtime/` 的 `*.tla.ts` 在首段注释的「对应源码：」下逐行列出源码（格式见 `assetSession.tla.ts`）。组合模型列出所有相关文件。新增关联时确认 `.github/pr-checks.json` 的 `ci-policy` 能选中它们，`pnpm test:pr-actions` 会检查覆盖。

- `pnpm verify:tla:drift` 比较模型及其源码的内容摘要（统一 CRLF）。漂移提示需要复核，不证明语义等价。缺失源码、未登记或已删除模型也会阻断。
- 对照实现的异步边界、不变量和真实回归，必要时修改模型；确认后运行 `pnpm tla:review <模型相对路径...>`，提交 `scripts/tla/reviewed.json`，并在 PR 解释复核结论。删除或迁移时也需传入旧路径。该命令只记录指定模型，不代替验证。
- `pnpm verify:tla:affected --base origin/main` 检查共同祖先至工作区的变化。PR 使用冻结的基线提交；共享源码命中所有关联模型，工具链或门禁变化跑全量。找不到基线时应先获取历史，不得按无变化处理。
- `pnpm verify:tla` 和定时 CI Policy 执行全量。检查失败、未完成或跳过导出时，先按输出定位模型并用真实实现复现反例，不要放宽性质来通过检查。

#### 反例回放与行为复核

模型检查失败时，按日志里的 `pnpm tla:replay <模型路径> <反例 JSON>` 在相同提交回放。CI Policy 的 `tla-evidence-*` 产物保留 `.tmp/tla/run-*` 下的结果和反例。也可直接用 `pnpm exec tla -noTE -dumpTrace json <绝对输出路径> <模型路径>` 采集。仅在可信检出中运行；回放执行仓库模型，逐步核对初始状态、动作参数、结果和循环边，首次不一致即失败。路径重现不是性质通过，公平性和活性结论以 TLC 为准。

`pnpm verify:tla:semantic` 单独检查行为。全量及增量验证还会比对 TLC 和回放的可达状态数。当前支持顶层 `let` 标量、同步动作、布尔和字面量联合参数，每个模型最多 10,000 个状态。行为摘要覆盖声明顺序、动作参数域、标签、可达状态、非自环转移及其导出谓词结果；重排声明也可能要求复核。明确接受变化时，先核对反例和实现，再单独运行 `pnpm tla:review:semantic <模型路径...>` 并提交 `scripts/tla/semantics.json`。普通 `tla:review` 不更新行为基线。

首次运行或工作区依赖变化后先执行 `pnpm exec turbo run build --filter=weapp-ide-cli... --filter='weapp-vite^...' --concurrency=4`。每份模型都要在 `scripts/tla/probes.mjs` 登记生产对照，沿同一场景推进模型动作与真实入口，比对回调、错误、资源归属或最终状态。缺少对照、未推进模型或行为不一致均阻断。`summary.json` 的 `actions` 是生产对照实际使用的动作序列，`states`、`edges` 是模型枚举量，不是生产执行覆盖率。外部宿主与传输使用受控边界，不替代真实 IDE 验收。

### 文档与测试审查

- 文档改动先确定正文归属。根 README 保留项目入口和最小示例，官网负责完整公开操作说明；若包 README 已承载某项能力的完整契约，以包 README 为准，官网维护公开入口、集成示例与摘要；随包文档覆盖对应版本的离线用法，仓库规则和技能分别维护必读约束与操作流程。已有正文直接更新，其他入口按需要更新摘要或链接。
- 新增或改写用例时，在 PR 中说明它保护的可观察行为、哪种回归会让它失败，以及现有哪条用例可以扩展或为何需要新增。优先验证生产调用边界，避免为测试单独扩展生产接口。Bug 修复应核对同一用例能否在修复前按预期失败、修复后通过，无法验证时记录缺口。
- 合并或移除用例时，在 PR 中指明保留下来的测试及其覆盖的失败场景。单测、类型契约、headless 与真实 IDE 各自需要的证据继续由对应入口验证。

## 依赖升级

工作区依赖升级统一使用：

```bash
pnpm deps:up
```

该命令会完成依赖更新、锁文件整理、catalog/模板同步和 changeset 生成。普通安装只恢复依赖，不会改写受 Git 跟踪的 manifest 或生成 catalog：

```bash
pnpm i
```

如果直接执行 `pnpm up` 后看到 catalog 同步提示，请改用 `pnpm deps:up` 或显式运行 `pnpm run catalog:sync:workspace`。

## 发布变更说明

每份 `.changeset/*.md` 只记录一个变更类别，frontmatter 保留受影响包的真实名称及所需 bump。正文首个非空行必须使用 Conventional 类型并包含中文摘要，例如 `feat(vite): 增加标准插件入口`、`fix(runtime): 修复首次挂载`、`perf(compiler): 减少重复分析` 或 `chore(deps): 更新构建依赖`；允许 scope 和破坏性标记 `!`，也支持 `docs`、`refactor`、`test`、`build`、`ci`、`style`、`revert`。后续段落保留具体行为、边界及迁移说明。

整理待发布 intent 时按主题与类别合并，功能、修复、性能和维护分别记录；保留每项原有的包归属，同一包合并后使用最高 bump。明确的正文类型是 Release 分类依据，优先于整理提交的类型与正文关键字，避免一次 `chore` 整理提交把功能、修复或性能说明改归维护。自动 catalog 和依赖升级记录使用 `chore(deps)`。提交前运行 `pnpm check:changeset:frontmatter` 检查首行格式与包名。

## Release CI

GitHub Release workflow 使用根 `package.json` 锁定的 `repoctl`，依次执行 `plan → verify → prepare → upload → confirm → finalize`。`plan` 判定需要执行时才进入验证和准备，`prepare` 判定需要发布时才进入上传、确认和收尾。任一阶段失败都会阻断后续发布阶段。质量脚本及版本、发布 hooks 由 `repoctl.config.ts` 管理。同一轮 `verify` 的有效回执可供 `prepare` 使用，不能复用上一轮运行的验证结果。

job 上限为 120 分钟。`plan`、preflight 和 `verify` 共享 45 分钟，验证成功后其余四个阶段另共享 45 分钟。`pnpm test:packages` 在非模板测试通过后[串行运行模板测试](docs/repoctl-release.md#release-verify-的模板测试)，两段共用验证预算。Ubuntu 的 GNU timeout 在截止前发送 TERM，并将 5 秒强制回收宽限计入共享预算。监督进程保持存活到 KILL，避免主命令先退出时遗留忽略 TERM 的后代。`GITHUB_TOKEN` 和 `VSCE_PAT` 只设在六阶段各自的 `step.env`，checkout 的 Git 推送凭据沿用相同发布令牌来源。

Actions 恢复和保存 `.turbo/cache`，身份包含实际操作系统、架构、Node、pnpm 与锁文件。保存沿用恢复时冻结的 key，避免版本准备修改锁文件后漂移；只有受信任发布分支的成功运行可写入，缓存失败不会阻断发布。Turbo 只复用 build/lint 结果，单测、typecheck 和类型契约检查不缓存，仍按本轮质量流程执行；独立包的 `test:types` 保留先构建再检查的入口。

根类型入口同时覆盖 library 包和 `e2e-apps/lib-mode` 的产物类型契约。lib-mode 每轮重新生成八组类型 fixture 后运行 TSD；它显式等待 `weapp-vite` 与 `wevu` 的构建及类型检查，不复用旧 fixture，也不额外触发 Dashboard 构建。

工作流始终尝试归档 `pnpm-publish-summary.json`、`repoctl-publish-progress.json`、`repoctl-release-progress.json` 和 `repoctl-ci-progress.json`，保留 14 天，缺失文件忽略。排查失败时先查看对应阶段和这些进度报告；恢复单包发布继续使用 `repo release ci --mode publish-unpublished --package <name> --version <version>`，不跳过质量门禁。

## 增量与完整处理等价校验

使用上述 Node.js 版本；源码包变更后先构建受影响包及其依赖：

```bash
pnpm exec turbo run build --filter=weapp-vite... --filter=@wevu/compiler...
pnpm verify:edit-sequence --engine compiler
pnpm verify:edit-sequence --engine editor
pnpm verify:edit-sequence --engine classic
pnpm verify:edit-sequence --engine stateful-experimental
```

同一序列的每一步分别经过持续增量会话和完整处理。compiler 与构建引擎的完整基线使用新进程；editor 使用新的真实 SFC 解析会话。classic 与 native 分别比较自己的完整基线，不互相比对。

校验保留诊断、源码位置、依赖关系、发布文件集合和运行语义；非 JS 产物逐字节比较。native 的 JS 比较初始产物应用真实 HMR 更新后的模块与运行状态，不把更新片段当成完整 bundle，也不删掉差异字段来获得通过。构建序列还检查 `emptyOutDir: false` 不破坏已有用户文件。

出现差异时命令退出码为 1，输出首个失败步骤、文件、字段及最短失败前缀 `replay`。将该 `replay` 对象保存为 JSON 后可重复执行：

```bash
pnpm verify:edit-sequence --engine compiler --replay sequence.json
```

回放须使用原来的引擎。JSON 包含 `name`、初始 `files` 和 `steps`；动作支持 `write`、`edit`、`delete`、`rename`、`config`、`rapid`。路径限于临时工程内的相对 POSIX 路径。序列有步骤、文件、字节数及超时上限；只运行可信回放，因为构建模式会执行生成的 JS。工具报告真实差异，不自动修复被检查的实现。

CI 回归使用真实编译器和引擎，包含错误恢复、外部文件、无内容变化的保存及跨构建边界的快速保存：

```bash
pnpm vitest run -c e2e/vitest.e2e.ci.config.ts e2e/ci/edit-sequence.test.ts
```

## 原生 watch 测试的首轮边界

验证首轮完成后的普通依赖更新时，生产 watch 测试应先等待原生 watcher 的首轮 `END` 事件。产物已经可读不代表监听已就绪：声明等输出阶段发现的依赖，要在写出之后才完成原生监听注册。

只对首轮初始化建立完成屏障，不用固定延时或重试保存代替事件同步。后续连续保存、错误恢复和构建中保存的测试仍须保留原有触发时机与产物断言，不能为消除超时而逐轮等待或放宽结果。

验证首轮发布期间的保存时，应通过受控 `writeBundle` 屏障确认已经进入发布窗口，再修改依赖并放行；不能在放行前等待该轮 `END`，否则构成循环等待。进入屏障的等待应有超时和失败诊断，清理时必须先在 `finally` 中释放屏障，再关闭 watcher，避免关闭操作掩盖原始失败。

## CI 报告上传范围

报告上传测试应在隔离目录中验证工作流 glob 实际选中的报告与排除的无关文件，包括隐藏报告和临时敏感文件；不要复制工作流的完整路径清单作为断言，使新增合法报告也触发失败。

## Git 索引锁

提交时报 `.git/index.lock` 时，先检查是否仍有 Git 进程：

```bash
pnpm git:index-lock:doctor
```

只有确认没有活动 Git 进程且锁文件已超过安全时间阈值后，才使用：

```bash
pnpm git:index-lock:clean
```

工具不会自动删除活动中的索引锁。
