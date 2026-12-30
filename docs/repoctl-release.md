# repoctl 发布流程

仓库使用正式版 `repoctl` 与 `@icebreakers/monorepo`，根 `package.json` 与锁文件保持精确版本。GitHub Actions 通过共享 toolchain workflow 从根 `package.json` 读取 repoctl 与 pnpm 版本。正式版、预发布版、单包 bootstrap、npm nightly 和 OIDC 审计共用 `Release`（`release.yml`），继续使用现有 npm Trusted Publisher 绑定。PR snapshot 使用官方独立构建与发布工作流，只需要内置 GitHub token 和 npm OIDC，无须 GitHub App 或发布 PAT。

发布配置启用 `commands.release.notes.mode: 'summary'`。当完整说明接近 GitHub PR 正文上限时，repoctl 会合并共享来源的条目并折叠详细内容，同时保留每个包的版本和 CHANGELOG 链接。

## 正式发布前核对遗漏的包

合并版本 PR 前，`.changeset/ledger.yaml` 的变更会选中 CI Policy。对正式版本分支，`pnpm check:publishable-workspace-changeset` 在原生版本准备重放通过后，继续检查所有公开包。直接进入 `main` 的源码可能已经在 PR 基线里，单看版本 PR 的差异会漏掉这类改动。

`main` 的常规 Release 在 plan 后、verify 前执行同一项检查，即使本轮自动计划跳过发布也会检查。完整检出提交历史和标签后，可在干净的候选提交上复查。

- 准备版本前运行 `pnpm exec tsx scripts/release/stableInputs.ts plan`。只有 repoctl 原生计划中实际升版的公开包才计入覆盖，包括固定组和依赖联动。
- 正式版本 PR squash 合并后运行 `pnpm exec tsx scripts/release/stableInputs.ts publish`。尚无标签的版本必须能从第一父提交重放出相同的版本准备结果。未消费的 changeset 不能替代本轮升版。

其余包逐一从各自的 `包名@版本` 标签对比到当前提交，包含删除、改名、引用的 catalog 条目和网站配置的 `releaseInputs`。测试、普通包的说明文档和仅修改 devDependencies 的清单按稳定文档规则排除。出现 `Unpublished inputs` 时，核对输出中的包名、版本和路径，在主线补齐对应 changeset，重新生成并验收版本 PR。标签缺失或来源不在历史中时先查证发布记录，不手动移动标签。

这项检查沿用质量阶段的共享时限，不执行发布。预发布、nightly、bootstrap、单包恢复、历史来源恢复和对账保留各自的流程。发布后的 registry、来源证明和文档部署校验仍须通过。

## 复用已通过的 native 构建

GitHub-hosted macOS ARM64 runner 受共享队列调度，不能为单次工作流提高优先级。若某次正式 Release 的六个 native build job 都成功，之后的发布阶段才失败，可从主线手动运行 Release 并填写 `mode=publish`、原始 `source-sha`、`native-run-id` 和已人工核实的 Marketplace acknowledgement。`native-run-id` 使用六个平台都构建成功的原 Release run ID，无需重跑六平台构建。

恢复入口仅接受本仓库 `main` 上通过 `workflow_dispatch` 启动的 `publish`。选择阶段验证 run 所属仓库与工作流、主线提交、事件、run/attempt、六个成功 job 及六份未过期 artifact，下载时再校验 artifact 摘要。恢复包在临时目录逐份核验来源 SHA、平台包版本及二进制 SHA-256 后才写入工作区；release plan 和完整 verify 仍会对当前恢复轮次运行。请同时确认 registry 已有发布、Marketplace 版本准确，且 Marketplace tag 指向原发布提交，再勾选 acknowledgement。任一证据不符时停止恢复，不使用新的 tag、版本或构建来源替代。

```sh
gh workflow run release.yml --ref main \
  -f mode=publish \
  -f source-sha=<原始来源提交 SHA> \
  -f native-run-id=<六个 native job 全部成功的 Release run ID> \
  -f acknowledge-marketplace-hook=true
```

## Release verify 的模板测试

2026-12-14 的 [Wevu TDesign](https://github.com/weapp-vite/weapp-vite/actions/runs/49237069293) 和 [Vant](https://github.com/weapp-vite/weapp-vite/actions/runs/49244499053) 页面测试先后触发 30 秒超时。多个模板在上游测试完成后同时构建，Vant 的一次构建就占了 25.9 秒，渲染和断言也在同一个用例内计时。

`pnpm test:packages` 先按依赖图运行非模板测试，全部成功后再用 `--concurrency=1` 逐个运行 `templates/*` 的测试。第二段的 `--only` 避免重复执行第一段已通过的依赖测试。任一段失败都会阻断发布。`pnpm test:release` 对比两段与全量 Turbo 任务图，检查模板隔离、遗漏、重复和缓存设置。

排查超时时，先查看失败包的 `test/page.test.ts`、Vitest 耗时和构建日志中的 `PLUGIN_TIMINGS`。在相同提交上运行 `pnpm ci:release` 构建依赖，再运行 `pnpm exec turbo run test "--filter=./templates/*" --only --concurrency=1` 复查模板。单独复查不替代完整的 `pnpm test:packages`。如果进度文件仅完成 plan 且 `publish: false`，修复后由主线正常触发下一轮验证，无需恢复上传。

## 正式版与预发布版

`main`、`alpha`、`beta`、`rc`、`next` 的发布仍按 plan、verify、prepare、upload、confirm、finalize 六个阶段执行。独立的 `native-publication-gate` 使用当前工作流版本的 repoctl 工具和完整 Git 历史，以只读权限预览本轮候选集，再查询 npm 中每个 native 平台包的精确版本。仅当候选平台包确有版本尚未发布时，才启动六个平台构建。registry 网络、认证、限流、超时或响应内容异常均使 gate 失败，发布随后停止。

稳定线的 changeset 版本准备、repoctl 判定无需执行的自动运行、仅涉及普通包的发布和恢复、prepare、reconcile 和 OIDC 审计均跳过 native 矩阵。预发布由 pnpm 的只读版本计划计算将要上传的精确版本，包括 wrapper changeset 引发的 native fixed 组联动。历史源码恢复使用 repoctl 正式选出的 prepared candidate 集合，保留旧批次 checkpoint 扩展候选集的兼容行为。Nightly 始终构建六个平台。

完整发布质量脚本和版本联动保持不变。gate 的 dry-run 预览回执仅存在于独立 job，不传给正式 Release，也不替代 verify。plan、仓库 preflight、verify 共用 45 分钟，verify 成功后仅重置一次截止时间，prepare、upload、confirm、finalize 另共用完整 45 分钟。后续阶段不会逐阶段续期，GNU timeout 的 TERM/KILL 宽限也计入预算。job 上限为 120 分钟，其余时间留给安装、缓存、归档与清理。进程组终止和 Marketplace hook 保留。

当 `Release verify` 报告 `Prepared releases must finish before consuming new intents`，表示先前已准备的发布批次尚未完成。该保护会阻止当前运行消费新的 changeset。先检查失败运行的 `npm-publish-progress-<run>` artifact、GitHub release/tag、registry 精确版本与 provenance，再按错误列出的原始 `source-sha` 从 `main` 恢复：

```sh
gh workflow run release.yml --ref main -f mode=publish -f source-sha=<错误输出中的完整来源 SHA>
```

恢复按原来源继续未完成阶段。它只处理来源提交中变更或登记的 prepared package，不消费其他包的待处理 changeset；若待处理 changeset 仍指向 prepared package，则停止并要求选用正确的 merged version commit。不能改用 `publish-unpublished`、递增版本、手改账本或只重跑失败 job。registry、tag 或 provenance 与来源无法核实时停止并排查，不覆盖现有版本。确认远端 checkpoint 和 completion record 均为 complete 后，再运行 `mode=auto` 处理仍待处理的 changeset。

仅当本轮恢复仍需上传 native 平台版本时，恢复运行才下载六个平台产物。未指定 `native-run-id` 时使用本轮 `native-addon-build` 产物，指定时复用已验证的历史产物。若平台版本均已发布，或恢复候选集没有 native 平台包，则跳过构建、下载、恢复和注入。repoctl 的 stable source recovery 会重新检出原始版本提交，而 `.node` 文件受 `.gitignore` 忽略，Git checkout 不会保留这些构建产物。每个平台在构建后写入来源提交、目标平台、包版本和二进制 SHA-256 回执。Release upload 在执行 repoctl 上传阶段前，会按当前 run/attempt 定位隔离恢复 checkout，验证回执、冻结来源、release receipt、六个 native package 版本和非空二进制，再将文件复制进去。任一来源、版本、目标或文件校验不匹配都会在开始上传前失败，已发布包仍由 repoctl checkpoint 和 registry 对账跳过。

repoctl `6.7.3` 已原生按 prepared candidate package 过滤未消费 intents，并修复了检查点文件未变化时的并发分支冲突重试。本仓库移除了此前为此行为维护的 `@icebreakers/monorepo` 补丁。发布恢复继续通过本仓库的公开行为回归验证。

[Release 51512812433](https://github.com/weapp-vite/weapp-vite/actions/runs/51512812433) 在 finalize 写入 checkpoint 时收到 HTTP 409。51 个版本已经在 npm 可见，远端仅登记了 27 条 metadata。后续主线发布因此被未完成批次保护拦截。遇到此类冲突应同时核对远端与进度 artifact，不能根据已发布的包数判断整个批次完成。

核对 registry、provenance、标签和发布产物后，[恢复运行 51713663877](https://github.com/weapp-vite/weapp-vite/actions/runs/51713663877) 以原始来源 `5d739b8bc9e92a738a01ba51d8ce4a64e9c8b076` 恢复，实际上传 0 个包，确认 51 个版本。远端 checkpoint、51 条 metadata 和 Marketplace 均已完成，completion record 为 `6c2862f8a403a2928248d55b1ab36b409f426bdc9f0e22078781e0eda9975b0d`。核实该记录的来源、checkpoint key 和全部包版本后才启动[下一次自动发布](https://github.com/weapp-vite/weapp-vite/actions/runs/51717984662)。

2026-12-21 的 [Release 运行 50753317772](https://github.com/weapp-vite/weapp-vite/actions/runs/50753317772) 在 `verify` 阶段遇到该保护。native addon 构建成功，`repoctl-ci-progress.json` 显示 action 为 `prepare`，`publish` 为 false；失败运行没有进入 release upload。待恢复批次是 `@wevu/echarts@0.1.0`，来源为 `61b864059f8dd17ebda42e5e4251eb2ca0ad5177`。该来源只准备了 ECharts 版本，同时保留了其他包的 46 份待处理 changeset。[恢复运行 50771838539](https://github.com/weapp-vite/weapp-vite/actions/runs/50771838539) 证明旧版 source-recovery 会因这些无关 intent 拒绝运行。后续临时补丁曾按 prepared package 检查待处理 intent；repoctl `6.7.1` 已原生包含此规则，工作区补丁已移除，其余 changeset 仍保留原样。

npmmirror 已从 `afterPublish` 移出。只有 finalize 生成真实 completion record 后，独立 `mirror` job 才下载本次 run 的 `pnpm-publish-summary.json`，通过 `REPO_RELEASE_PUBLISH_SUMMARY` 同步精确包版本。发布摘要 artifact 使用 `npm-publish-progress-<run>` 的稳定名称，重跑 failed jobs 时仍能复用 release job 首次成功上传的摘要。repoctl 的镜像同步有两个 worker，但 `--timeout` 是整个批次共享的截止时间；当前批次约 53 个包需要更长的总预算，因此固定为 900 秒，step 上限为 16 分钟，job 上限为 20 分钟。镜像失败保留逐包警告、task ID 和重试命令，job 失败也不阻塞发布记账、npm 队列或文档部署。需要重试时下载该运行的 `npm-publish-progress-<run>` artifact，再执行：

```sh
REPO_RELEASE_PUBLISH_SUMMARY=<下载的精确摘要> pnpm release:sync-npmmirror
```

不要用 `--all`、当前 workspace 版本或重新上传代替镜像重试。

2026-11-11 的 [46 包批次](https://github.com/weapp-vite/weapp-vite/actions/runs/43068926251) 已完成上传、确认、metadata 和 Marketplace，但 npmmirror 尚未返回时耗尽旧的 50 分钟共享预算，finalize 被终止。后续含新 intent 的自动运行按保护规则拒绝继续。恢复顺序是：

1. 核对原运行 artifact、远端 checkpoint、registry 中的精确版本与 provenance；已确认包不得再次上传。
2. 从当前 `main` 调度 `mode=publish`，`source-sha` 固定为原始提交。工具使用当前正式版本与阶段预算，在隔离的原始源码上继续原生质量检查、确认与 finalize；已完成的 hook 不重复执行，当前 main 的新 changeset 不会被历史恢复消费。
3. 回读远端 checkpoint、completion record、registry 与文档部署，再对当前 main 运行 `mode=auto`，允许新 intent 正常准备版本。

```sh
gh workflow run release.yml --ref main -f mode=publish -f source-sha=9462f9ed995eb81a4287b0d01fccc1d6d467d35c
gh workflow run release.yml --ref main -f mode=auto
```

历史恢复仍使用冻结来源的配置；若来源中有旧镜像 hook，它由新的发布阶段预算和原生幂等 checkpoint 管理，不手改账本移除。finalize 中断时按同一来源继续，不修改原版本、changelog、ledger，也不把重跑绿色状态当作原失败已消失。只有 hook 结果无法自动确认、且人工核实外部副作用后，才使用相应显式 acknowledgement；已完成的 Marketplace 无须重复确认。

原批次已由 [恢复运行 43185180343](https://github.com/weapp-vite/weapp-vite/actions/runs/43185180343) 完成。回读远端 checkpoint：npm、46 条 metadata、Marketplace、镜像及整体状态均为 complete；completion record 为 `1592e2af789b38e876226f9271bfd138fc8a23b98213e35875bed67b913d6f9b`，来源仍为 `9462f9ed995eb81a4287b0d01fccc1d6d467d35c`。恢复 upload 阶段实际上传数量为 0，confirm 为 46，stable website 文档部署也已成功；原始失败记录保留。随后 [自动发布 43186462013](https://github.com/weapp-vite/weapp-vite/actions/runs/43186462013) 成功准备了包含新 changeset 的 [Release PR #1324](https://github.com/weapp-vite/weapp-vite/pull/1324)，证明旧批次保护已正常解除。

版本准备使用 `GITHUB_TOKEN` 创建或更新 Release PR。当前 GitHub 对该令牌产生的 `pull_request` opened、synchronize、reopened 事件会创建需要批准的运行；维护者先在 GitHub 批准自动化运行，再按仓库原有规则批准当前提交的 `pr-ci-approval` Environment。每次提交都重新核对与审批，不通过手动诊断入口绕过门禁。

手动恢复入口仍是 `Release` 的 `workflow_dispatch`：

| mode                  | 用途                                                |
| --------------------- | --------------------------------------------------- |
| `auto`                | 按当前发布状态自动选择准备或发布                    |
| `prepare`             | 准备版本与 Release PR                               |
| `publish`             | 发布已经准备的批次                                  |
| `publish-unpublished` | 恢复指定 `package`、`version`                       |
| `reconcile`           | 对账发布状态；先用 `dry-run=true` 查看计划          |
| `oidc-audit`          | 在默认分支审计全部公开包，或用 `package` 选择一个包 |
| `bootstrap`           | 在默认分支发布一个公开子包的显式预发布版本          |
| `nightly`             | 从默认分支生成并发布独立的 npm nightly              |

`source-sha` 只用于原生发布恢复支持的模式，必须指向原始发布来源；不要用它伪造版本首次准备来源或改写已准备的 changelog、ledger。`oidc-audit` 可用 `package` 精确筛选，不能同时指定 `version`、`source-sha` 或 `dry-run`；它只检查短时凭据交换，不会完成新 Trusted Publisher 所需的首次成功发布。

如果 `Release upload` 遇到 `ERR_PNPM_PROVENANCE_SIGN` 或 Rekor HTTP 5xx，保留 npm provenance，让发布工具完成有界重试和注册表对账。重试耗尽后，先下载原运行的 `npm-publish-progress-<run>` artifact，核对已接受和已确认的精确包版本，再从 `main` 使用 `mode=publish` 与原始 `source-sha` 恢复。恢复会跳过注册表已确认的版本，只上传确认仍缺少的包；不要只重跑失败 job、手动修改进度账本或递增版本。

如果 npm 返回 `Cannot publish over previously staged version`，这是账号下的 staged 记录与待发布版本冲突。先用已认证的维护者账号执行 `npm stage list`，再用 `npm stage view <stage-id>` 核对包名、版本和 tarball。确认它对应本次发布后，只 reject 该 stage：`npm stage reject <stage-id>`；按 npm 提示提供一次性验证码。随后确认该记录不再出现在 staged 列表，并确认精确版本仍未公开，再从 `main` 以 `mode=publish` 和原始版本提交的 `source-sha` 恢复整批发布。保留 package.json 中准备好的版本，不删除或递增版本；不要只重跑失败 job，也不要把 staged tarball 当作已发布版本。

finalize 成功产生真实 release completion record 后，`main` 才能触发 stable 文档部署。尚无 completion record 时保留现有线上站点，不从当前工作树补造发布记录。文档渠道与修订操作见 [文档部署说明](./website-deployment.md)。

## 单包 bootstrap

新增公开 workspace 子包在正式 changeset 发布前，通过共享 `Release` 的 `mode=bootstrap` 发布一个显式 semver 预发布版本。`package` 必须是精确包名，`version` 必须包含预发布标识，`tag` 默认 `alpha`；稳定版和维护线保留的 tag 不可使用。该入口只允许默认分支，不消费正式 changeset，不修改源码版本、changelog 或发布账本，也不会完成或恢复其他发布批次。

使用前，先等待包含 bootstrap 的 repoctl 正式版本发布到 npm，再升级根依赖与锁文件，通过该正式工具的 `repo upgrade` 预览并应用受管工作流更新。审阅并将生成的 `release.yml` 合入默认分支后，核对 `bootstrap-publish` 和 `bootstrap-verify` 的 `REPOCTL_BOOTSTRAP_TOOL_VERSION` 都精确指向该已发布版本，再调度运行。源码检出、链接本地 CLI 或复制工作流，不能让隔离 job 安装尚未发布的工具。

首次建立 npm 包时，可用 `npm stage publish` 暂存独立的初始化版本。npm 会公开 `0.0.0-stage` 占位版本，暂存内容无需批准。随后在 npm Settings 为仓库 `weapp-vite/weapp-vite` 配置 `release.yml` 的 GitHub Actions Trusted Publisher，Environment 留空，显式允许 `npm publish`。不要批准初始化用暂存版本，也不要将 npm token 写入 GitHub secrets。新连接须在 npm 规定的时限内完成首次成功发布；其他 workflow 的发布和 `oidc-audit` 成功均不能代替此验证。

npm 显示 `Pending` 或“尚未验证”时，须在页面给出的首次发布期限前，由该配置对应的 workflow 完成一次真实发布。按 npm 当前策略，未验证配置通常在创建后 48 小时过期；以页面显示的具体截止时间为准。OIDC 凭据交换成功只证明当前权限，不满足首次发布要求，也不会重置计时；编辑配置同样不延长期限。只有 npm 明确显示 `Expired` 时，才通过正常设置流程删除并重新建立该连接，再在新期限内完成发布，不从单次 HTTP 404 推断过期。

以下 `0.1.0-alpha.2` 仅演示尚未发布版本的参数，执行前须确认 registry 中不存在该版本。`0.1.0-alpha.1` 已完成发布验收，不能重复上传；已有运行失败时使用下文的只读恢复，不递增版本掩盖失败。

```sh
gh workflow run release.yml --ref main -f mode=bootstrap -f package=@weapp-vite/wxml -f version=0.1.0-alpha.2 -f tag=alpha -F dry-run=true
gh workflow run release.yml --ref main -f mode=bootstrap -f package=@weapp-vite/wxml -f version=0.1.0-alpha.2 -f tag=alpha
```

`dry-run=true` 只生成计划，不准备隔离候选源码、不安装其依赖，也不构建目标包、打包或上传；工作流仍会安装运行工具所需的依赖。正式执行分为三个独立 job：

1. 准备 job 以只读权限冻结默认分支提交、运行身份、包名、版本和构建依赖闭包，在隔离源码中仅改写目标版本与发布配置。构建依赖闭包后执行目标包已有的 lint、typecheck、test 和公开类型检查，通过原生 pnpm pack 输出一个 tarball，再分析其入口、声明和实际消费结果。非 dev 的内部依赖必须已能从官方 registry 安装，不自动扩大发布范围。
2. 发布 job 只接受当前 run/attempt 的不可变准备产物，核对来源和摘要，仅对选定包审计 OIDC 并上传原始 tarball；不 checkout、构建或执行候选源码。确认 registry 完整性、目标 tag 和 provenance，provenance 必须绑定同一仓库、`release.yml`、来源提交及运行编号。
3. 验证 job 没有 OIDC 写权限，从 registry 安装精确版本，核对 tarball、npm 签名、公开入口和声明。上传成功但验证失败时，整次运行仍失败。

与常规发布共用 npm 队列，保留原始 tarball、manifest、上传 checkpoint、provenance 与 consumer 报告 14 天。已有稳定 `latest` 及其他未选择 tag 必须保持；npm 首次真实发布可能自动将 `latest` 从空值或 `0.0.0-stage` 指向预发布版，只有 registry 中仅含占位版与本次版本时才接受并记录。预览期请安装 `@alpha` 或精确版本。

已存在的版本会拒绝覆盖。如果上传成功、后置确认或 consumer 失败，使用原运行的 `verify-run-id` 只读复验；该入口不构建、不取得 OIDC 写权限，也不会再次上传。不要递增版本来掩盖失败，必须保留原运行与补验结果。

```sh
gh workflow run release.yml --ref main -f mode=bootstrap -f package=@weapp-vite/wxml -f version=0.1.0-alpha.1 -f tag=alpha -f verify-run-id=<原运行编号>
```

### WXML 首版记录

`@weapp-vite/wxml@0.1.0-alpha.0` 由已停用的专用 `wxml-preview.yml` 发布。[原上传运行 41757443404](https://github.com/weapp-vite/weapp-vite/actions/runs/41757443404) 的 OIDC 上传成功，但 registry 传播期间后置确认超时，原运行保留失败状态。[只读补验运行 41759065114](https://github.com/weapp-vite/weapp-vite/actions/runs/41759065114) 已核对原 tarball 完整性、registry、隔离 consumer 与 npm 签名，完成该版本的发布验收。npm 首次真实发布将 `latest` 从占位版指向该 alpha，补验记录保留了这一初始化变化。

专用 workflow 和 `scripts/wxmlPreview` 已移除，alpha.0 的原始失败与补验证据继续保留。旧产物格式与来源身份不属于通用 bootstrap 合同，不能把这两个历史编号传给新入口的 `verify-run-id`。

### 通用入口验收

上游功能 [#1130](https://github.com/icelib/repoctl/pull/1130)、修复 [#1131](https://github.com/icelib/repoctl/pull/1131) 和版本准备 [#1132](https://github.com/icelib/repoctl/pull/1132) 均已合并。[正式 Release 41791559212](https://github.com/icelib/repoctl/actions/runs/41791559212) 全部成功，从来源提交 [`5b3e1867`](https://github.com/icelib/repoctl/commit/5b3e1867b16cd40c77197cb4e3369aaa227bd0b7) 发布 `repoctl@6.4.0`、`@icebreakers/monorepo@6.4.0` 和 `@icebreakers/monorepo-templates@3.2.0`。本仓库在 [`f7d2c27d`](https://github.com/weapp-vite/weapp-vite/commit/f7d2c27d271f0c961d4cf344c7e920996bab3470) 升级精确依赖与锁文件，通过正式工具原生生成 Release 基线、snapshot 配对工作流和自动 changeset 入口。

[只读计划 41795816717](https://github.com/weapp-vite/weapp-vite/actions/runs/41795816717) 成功后，通用 `release.yml` 的 [41796250326](https://github.com/weapp-vite/weapp-vite/actions/runs/41796250326) 从同一冻结提交 `f7d2c27d` 发布 `@weapp-vite/wxml@0.1.0-alpha.1`，prepare、publish、verify 三个 job 全部成功。OIDC 真实上传已 accepted，registry 已 confirmed，独立消费已 verified：

- registry tarball 与准备阶段的原 tarball 一致，完整性为 `sha512-3SzeEmEmZFrF/VyUxDK7FR/2gRgKjmlZGygp+DjXCUpPkKvt81JkF3xgoIN6XT+/45mDX5XNXGVVEBrKNrwNGg==`。
- 隔离安装的 npm 签名检查（5 个包、2 份 attestations）、公开入口实际 import 与严格类型检查均以退出码 0 完成。
- `alpha` 更新为 `0.1.0-alpha.1`，`latest` 保持 `0.1.0-alpha.0`，nightly tag 保持原值；`bootstrapPromoted=false`，未再次使用首次发布的占位标签提升例外。

通用入口已完成真实 OIDC 发布、registry 确认和隔离消费验收。已通过 npm 正常流程删除退役的 `wxml-preview.yml` Trusted Publisher；npm 确认删除成功，回读列表仅保留仓库 `weapp-vite/weapp-vite` 的 `release.yml` 连接，状态为 `Valid`。

本仓库的自动正式 [Release 41795628059](https://github.com/weapp-vite/weapp-vite/actions/runs/41795628059) 与升级前 [41773871052](https://github.com/weapp-vite/weapp-vite/actions/runs/41773871052) 均因同一历史 46 包 prepared 批次仍绑定来源 `ad7ffa` 而被来源保护拒绝，保留失败状态。本次 bootstrap 只发布指定 WXML 包，未扩大发布范围或改写该历史批次。

## 自动 changeset

从默认分支手动运行 `Automatic Release Intent`，选择 PR 编号。它调用 repoctl 的公共自动 changeset 入口，策略来自默认分支的 `.github/repoctl-auto-changeset.json`，支持 `packages-runtime/*`、`mpcore/packages/*` 等实际 pnpm workspace 路径。plan 和 apply 分别等待 `pr-ci-approval`；规划使用只读权限，应用只接受同一次尝试中冻结且仍为当前的 PR、策略和审批身份，再通过原子 head 校验写入。

默认兼容修复与依赖更新使用 patch，`feat` 使用 minor；可选择单个 `release:patch`、`release:minor` 或 `release:major` 标签覆盖，`release:none` 停止自动生成记录，仍须满足仓库的发布完整性检查，不能豁免用户可见源码改动。带 `!` 的标题必须明确选择级别或手写记录，上游依赖的 major 不会自动升级本包为 major。JSON 策略使用中文 Conventional 模板生成摘要，也可接受英文 PR 标题；通用的 GitHub 读取、记录所有权、撤回删除和并发检查交由 repoctl。

合法手写 changeset 优先；人工编辑自动文件后停止接管。原代码改动撤回、补充手写记录或选择 `release:none` 后，只删除未经人工修改的受管文件。fork PR 只读，不写入提交、不发布包。此前草案中的 PR 事件自动写入已迁为上游按需入口；自动提交形成新 revision 后，仍须通过仓库原生 PR CI 重新批准和验证。

CI Policy 在既有审批后检查公开包与 changeset 的完整对应，测试或文档改动不要求空发布记录。版本准备 PR 使用公开 `validateReleasePreparation()` 结果，不能仅凭分支名跳过检查。repoctl 在隔离元数据中重放 pnpm 原生版本操作，禁用候选 scripts/pnpmfile/hooks，核对 fixed、依赖传播、预发布 lane、清单、已消费 intent、账本和 changelog。新增源码或未知 hook 输出不得通过版本准备豁免；例如脚手架 catalog 应先随主线 catalog 更新同步，不能借版本准备掩盖漂移。

## 本地 Git hooks

`prepare` 使用 `repo tooling hooks install`，`allowBuilds.lefthook: false` 避免 Lefthook 自身安装脚本抢先处理 hooksPath。安装器由 repoctl 维护，支持 linked worktree，并保护用户自定义及继承的 `core.hooksPath`。

仓库领域检查直接声明在 `lefthook.yml`；Lefthook 负责部分暂存隐藏、恢复及修复入索引。原生 `repo verify staged-typecheck` 分别执行根 tooling 与包的检查，`repo verify commit-msg` 接收 Git 实际传入的消息文件。changeset 索引语义、DOM inventory、公开 skills、小程序样式和微信项目 JSON 检查仍由仓库维护。`stage_fixed` 完成后再在 `commit-msg` 核对最终索引，检查失败时先审阅暂存区再重试。

## npm nightly

每天北京时间 06:17（UTC 22:17）运行，也可以在默认分支手动选择 `mode=nightly`。它发布全部公开 workspace 包，不能用恢复参数筛选包或换成历史来源；`dry-run=true` 只检查来源、候选版本与 registry 状态，不构建、上传或验证 consumer。

正式版使用按分支划分的 `npm-release` 队列，nightly 使用独立的 `npm-nightly` 队列；两类 job 各自串行，nightly 的质量、构建和 consumer 阶段不会把正式 Release 排队。nightly 发布仍使用 `snapshot-nightly`，repoctl 会在上传前后检查 `latest` 未被并发正式发布改变；发生冲突时本次 nightly 失败并保留可恢复诊断。后续文档部署使用自己的站点及渠道队列，不占用 npm 发布锁。

正式执行由 repoctl 原生 nightly 管线完成：

1. 冻结默认分支提交与运行身份，检查完整包计划的 OIDC 权限。6.6.0 起默认采用 `<基础版本>-dev.<UTC 日期>.<同日序号>`；版本在质量检查前冻结，同一来源的部分上传按原身份恢复，dist-tag 仍为 `snapshot-nightly`。
2. 执行现有质量脚本，禁用质量缓存，隔离 archive、安装、构建和打包。
3. 发布到 `snapshot-nightly`，确认 registry 可见性与完整性。
4. 使用独立 consumer 安装完整批次，验证内部依赖与消费结果。

上游 [#1127](https://github.com/icelib/repoctl/issues/1127) 与 [#1128](https://github.com/icelib/repoctl/pull/1128) 已将共享截止时间纳入 nightly 的质量专用命令入口。工作流设置 `REPOCTL_NIGHTLY_QUALITY_DEADLINE_EPOCH`，全部质量脚本和 verify hooks 共享 45 分钟；每条命令派发前重新计算剩余预算，并以它替换单命令的默认或显式超时。该值必须是非空纯十进制数字，表示正的 epoch 秒，换算后的毫秒须为安全整数；无效或过期时立即失败，不再派发后续质量命令。未设置标记时，质量脚本和 verify hooks 保留显式 `qualityTimeoutMs`，没有显式配置则使用默认 45 分钟。共享截止时间仅作用于质量脚本和 verify hooks，后续构建、上传及 consumer 保持各自的原生独立超时。

正式发布包消费验证与发布回归通过后，本仓库已移除整份 `@icebreakers__monorepo@6.3.1.patch` 及对应登记，直接消费上游实现。公共 deadline、consumer 和工作流回归继续保留，`pnpm test:release` 仍为完整发布门禁；本次仅升级发布工具，不添加 changeset，也不联动 `create-weapp-vite` 版本。

全部公开包按顺序打包、上传和消费验证，原 90 分钟 job 上限曾在最后一个包上传时终止；现将整个 job 上限设为 240 分钟，为发布确认、严格入口检查与诊断保留时间。该上限是作业容量预算，不代表覆盖所有网络故障的最坏耗时。当前锁定的 repoctl 6.6.3 仅为 PR snapshot 提供 prepared artifact publisher，nightly 仍由单个原生管线完成质量、构建、逐包发布和 consumer 检查；因此本次先隔离并发锁，避免长 nightly 阻塞正式发布，后续若 repoctl 提供 nightly prepared publisher 再拆分构建与发布 job。

Vitest setup 导出通过 `repoctl.packageCheck.runtimeContexts` 显式声明测试框架上下文。打包检查和发布后的 consumer 均使用隔离安装的真实 Vitest CLI 执行 setup。自动路由的占位入口声明 `expected-error` 契约，实际导入必须抛出精确的平台保护错误；意外成功或其他错误都会失败。其他导出继续直接验证 Node 导入，所有声明仍使用 `--strict --skipLibCheck false` 检查。

消费项目显式安装本轮已检查的 workspace peer，避免 pnpm 自动选择 registry 中同版本的旧包。原有 peer 别名、版本范围和冲突校验继续执行，外部必需 peer 仍由包管理器正常解析。

`ast-native` 的正式发布只在 gate 确认存在尚未发布的 native 平台版本后，才在六个目标 runner 上按锁定的 Rust 工具链和 `Cargo.lock` 构建并验证二进制，再将每个目标放入对应的静态平台包。恢复阶段下载并核对来源回执；隔离源码恢复只在本轮确需上传 native 平台包时注入二进制，避免被 `.gitignore` 排除的文件丢失。Nightly 仍通过仓库内的 `scripts/repoctl-nightly-native-artifacts.mjs` 将六个下载产物复制进 repoctl 的 Git archive，并由 `prepareSource` 回执逐文件哈希。根包通过 optionalDependencies 按运行时选择目标包，Linux 仅提供 GNU/glibc 目标，native AST 仍保持显式启用和失败回退行为。

nightly 不消费 changeset，不改正式版本、changelog、发布账本或 `latest`。定时运行发现同一源码批次已经发布时会跳过。所有公开包都需要允许当前仓库 `release.yml` 的 npm Trusted Publisher；审计失败时不会开始上传，不改为长期 npm token。

安装示例：

```sh
pnpm add -D weapp-vite@snapshot-nightly
pnpm add wevu@snapshot-nightly
```

带内部 peer 依赖的组合以成功运行 Summary 中的完整批次安装命令为准。需要固定复现时使用报告中的精确 snapshot 版本，避免浮动 tag 后续更新。

运行保留 `nightly-report.json`、`snapshot-report.json`、`consumer-report.json`、publication 目录中的上传进度和摘要，以及 tarball 14 天。附件按原生输出目录的固定层级匹配，避免递归扫描隔离源码和 consumer 的依赖树。上传失败时先按精确版本回读 registry，区分已确认与尚未上传的包；上传确认成功但 consumer 失败时，整次运行仍失败。先检查报告，修正问题后手动运行新的 nightly，不能把定时去重后的跳过当成 consumer 已通过。

上游诊断修复 [#1171](https://github.com/icelib/repoctl/pull/1171) 随 `6.6.1` [正式运行 43271060614](https://github.com/icelib/repoctl/actions/runs/43271060614) 发布，已完成 registry 确认、记账与文档部署。静默 JSON 上传错误保留退出码、终止信号和末尾最多 8,000 字符的命令输出，先脱敏凭证再写入报告，JSON stdout 仍保持完整。发生上传失败时检查报告的 `error` 和 publication 进度，再核对 registry；不能仅凭命令参数推断网络或权限原因，也不能把打包阶段的 consumer 通过当成整批发布后消费验证成功。

[验收运行 43276575545](https://github.com/weapp-vite/weapp-vite/actions/runs/43276575545) 已上传并确认全部 46 包，registry 的版本、来源身份、integrity 和 nightly tag 均匹配，所有 `latest` 未变化。consumer 安装成功后，严格类型检查发现 `@mpcore/vitest` 的同名 matcher 与 Vitest browser 的 `Assertion` 扩展冲突（TS2320）。共享 matcher 改在 `Assertion` 中声明兼容签名，小程序专用 matcher 继续保留接收值约束；补充同时加载 browser matcher 的 `tsd` 合约与文本参数运行时回归，不关闭 `skipLibCheck=false` 检查。该批次仍保留失败状态，不能将已完成的上传视为消费验收通过；修复后由新源码的 Nightly 完成整批验收。

pnpm 12.18 安装新发布依赖时会追加精确 `minimumReleaseAgeExclude`，配置必须可原位修改。旧 repoctl 的 nightly 和 prepared snapshot consumer 用多行 JSON 写入 `pnpm-workspace.yaml`，虽能读取，但 pnpm 追加配置时报 `ERR_PNPM_WORKSPACE_MANIFEST_WRITER_UNSUPPORTED_INLINE_BLOCK`。上游修复 [#1170](https://github.com/icelib/repoctl/pull/1170) 统一使用内部 YAML block 生成器，保留本轮精确版本例外及默认安装安全策略；两条路径均用真实 pnpm 12.18、本地 registry 覆盖旧格式失败、新格式成功和外部 peer 例外追加。修复的 patch changeset 随已有的 [6.6.0 版本批次 #1168](https://github.com/icelib/repoctl/pull/1168) 发布，[正式运行 43203606792](https://github.com/icelib/repoctl/actions/runs/43203606792) 已完成 registry 确认、发布记账及文档部署。本仓库升级正式工具后移除临时 `@icebreakers__monorepo@6.5.4.patch`，继续保留已安装包的消费契约回归。

## PR snapshot

repoctl 6.2.0 已通过 [#1114](https://github.com/icelib/repoctl/pull/1114) 和 [#1116](https://github.com/icelib/repoctl/pull/1116) 提供 prepared snapshot、自动 changeset、正式 Release PR 校验和 hooks 公共入口。本仓库使用官方成对工作流 `.github/workflows/repoctl-snapshot-build.yml` 与 `.github/workflows/repoctl-snapshot-publish.yml`，从根 `package.json` 读取 repoctl 与 pnpm 版本，并复用 `pr-ci-approval`。

启用前，将工作流合入默认分支，并为所有公开包新增允许仓库 `weapp-vite/weapp-vite`、工作流 `repoctl-snapshot-publish.yml` 的 npm Trusted Publisher，保留 `release.yml` 的现有连接。publisher job 没有 Environment，npm 对应字段应留空；`pr-ci-approval` 保护的是 builder freeze。npm 当前允许每包最多 10 个 trusted publisher；新增配置的首次成功发布时限以 npm 页面为准。当前迁移只准备仓库配置，没有修改远端 npm 设置或执行真实发布。

从默认分支手动运行 **repoctl PR snapshot build**，填写同仓库、已打开、非草稿且可合并的 PR 编号。freeze 在审批后读取并冻结 head/base/merge、包计划和依赖闭包；候选构建在独立只读 job 中运行，没有 npm OIDC。成功后触发默认分支可信 publisher，核验审批、run/attempt、官方 builder 摘要、可信 freeze 日志、不可变 artifact 和当前 PR revision，再直接发布原 tarball。

仅 publisher 获得 OIDC，不 checkout、安装或执行候选源码；fork、过期提交和不完整产物会被拒绝。上传前完成所有包的 registry/tag/OIDC 预检，发布仅使用 `snapshot-pr-<编号>`，保持 `latest`，不消费正式 changeset、不修改版本、changelog 或发布账本。独立 consumer 从 registry 安装精确版本，核验完整性、入口和类型，报告给出准确安装命令；consumer 失败仍会使工作流失败，不能将已上传等同于完整验收。

上游 [#1128](https://github.com/icelib/repoctl/pull/1128) 同时更新 snapshot build、snapshot publish 和自动 intent 模板中的 9 处 artifact action pins（分别为 3、4、2 处），使用 `upload-artifact@v7.0.2` 与 `download-artifact@v8.0.2` 的固定 SHA；这些模板由正式发布包提供，无须保留本地 monorepo 补丁。

后续升级工作流时，使用公开 `getSnapshotWorkflows()` 或 `repo release snapshot workflow` 成对生成，再保留共享 toolchain workflow 调用，并核对审批环境、路径和工具链输出。publisher 的 builder SHA256 必须根据最终 builder 文件重新计算。不要单独格式化 builder 后沿用旧摘要。自动 intent 继续通过原生入口生成，并保留仓库对 plan 和 apply 的 `pr-ci-approval` 审批覆盖。
