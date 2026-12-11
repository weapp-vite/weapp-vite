# 验证证据合约

此目录保存验证链路的冻结 workflow 契约、覆盖率用例分类规则和平台映射，供 PR CI 守卫、覆盖率合并和性能采集共用。采样方法、比较协议和验收标准见 [`scripts/verificationBenchmark/README.md`](../verificationBenchmark/README.md)。

## 验证拓扑

冻结身份只有 `optimized-v2`，策略版本为 `verification-topology-v1`。`scripts/verification/topology.ts` 是唯一来源：它解析默认值和继承环境，拒绝其他 id 与过期策略摘要，按持久化值复核报告，并同时输出拓扑 id 与策略摘要两个环境变量。已退役的 `optimized-v1` 按未知拓扑拒绝，旧报告不能复用。

拓扑不再有运行期开关。`.github/verification-workload.json` 只点名 PR、base branch 和 profiles；所有 workflow 读取同一份已审批 `pr_context`，不存在拓扑输入、按 attempt 切换或下游投影差异。

## 当前 workflow 快照

`candidate-topology.json` 是当前 workflow 的预期测试契约。它以文件路径为键，整份冻结七个 workflow 的 `jobs`，以及三个 composite action 的 `runs`（步骤、环境、条件、失败策略），命令守卫因此覆盖原生步骤、环境、失败策略、matrix 和依赖。测试运行时不会自动重写预期值。

`topology.test.mjs` 把每个文件的当前内容与快照逐项比较，任何一项差异都会失败。它同时要求 `validate-ci.yml` 的 `build`、`build-release-pr` 两个质量入口都调用 `reusable-quality-platform.yml`；未知或混合入口直接失败，不会因为跳过守卫而当作通过。该测试还扫描全部 workflow 与 action，拒绝重新引入拓扑开关，并确认退役的 topology 文件和 v1 composite 不存在。

变更已审阅的 workflow 后，运行 `node scripts/verificationTelemetry/refreshTopology.mjs` 重算整份快照；`--check` 只校验是否过期，不写回。新增需要纳入命令守卫的 workflow 或 composite action 时，先在 `candidate-topology.json` 手动登记其快照键，再重算；刷新过程不会自动加入新文件。`assertTopologyCoverage` 会从 `ci-pr.yml` 收集本地 `uses:` 引用闭包：快照键脱离引用图，或引用图里出现未登记的 `reusable-*.yml`，测试都会失败；新增 composite action 是否冻结仍需人工判断。

## 覆盖率与平台

`coveragePolicy.mjs` 是版本化的用例分类规则：`validationDirectories` 和 `validationFiles` 逐项列出验证基础设施自身的回归，未知文件默认属于产品范围，不能自动排除。`logicalCoverage.mjs` 从 Vitest 的真实 module/case API 记录所有 case，原样保留 `skipped` 状态。

`os.mjs` 只显式映射 GitHub 官方的 `Linux`、`Windows`、`macOS` 与 Node 的 `linux`、`win32`、`darwin`，其余值拒绝。核对平台、架构和实际完整 Node/pnpm 版本时使用明确映射，原工件的实际值继续保存在资源证据中。

覆盖率由 `reusable-quality-platform.yml` 的四个原生 shard 执行并合并，保留原 100% 阈值。工件名称为：

- `coverage-plan-<os>-node-<major>`、`coverage-shard-<os>-node-<major>-1`、`coverage-complete-<os>-node-<major>`。

普通 suite 的计划在 plan job 冻结并传给运行 job，报告保留 `plan.json`、实际 `shard.json` 和 schema 2 `toolchain.json`。单分片直接复验并产出 `report.json`；多分片由 aggregate job 对全部实际 shards 执行相同聚合校验。严格 headless suite 仍使用原 full 报告和实际 DOM case/checkpoint 证据，不降为 task 级证明。

## 正式合约

性能采集的 discovery 结果始终带 `draft: true`，采集器拒绝把它当作正式合约。审计完整 evidence ID 清单后，可生成能提交的非草稿合约：

```sh
node scripts/verificationTelemetry/contractCli.mjs finalize-contract \
  --preparation=.tmp/verification-benchmark/preparation.json \
  --expected-ids=.tmp/verification-benchmark/expected-evidence-ids.json \
  --output=.github/verification-benchmark.json
```

`expected-evidence-ids.json` 是已审计的精确 ID 数组。缺失任一执行层（coverage、runtime、task-suite）、存在证据缺口、覆盖率没有真实 logical cases 或 evidence ID 增减都会拒绝生成正式合约。生成不代表完成性能采样；正式比较仍需要各三次独立、完整、经过原生批准的运行。

## 验证命令

```sh
pnpm exec vitest run --config scripts/vitest.config.mjs scripts/verificationTelemetry
pnpm exec eslint scripts/verificationTelemetry
```
