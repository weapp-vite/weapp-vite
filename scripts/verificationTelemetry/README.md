# 验证证据合约

此目录保存验证链路的冻结 workflow 契约、覆盖率用例分类规则和平台映射，供 PR CI 守卫、覆盖率合并和性能采集共用。采样方法、比较协议和验收标准见 [`scripts/verificationBenchmark/README.md`](../verificationBenchmark/README.md)。

## 验证拓扑

`optimized-v1` 是默认拓扑。`optimized-v2` 通过审批后读取的 `.github/verification-workload.json` 显式选择：可选字段 `verificationTopology` 只接受 `optimized-v1`、`optimized-v2`，仅对 `pullRequests` 点名的 PR 生效。拓扑进入冻结上下文，入口和实际任务核对同一字段，不能在下游换成另一种拓扑。已有 PR 审批、只读权限与原始覆盖率阈值保留。

正式同 revision 的 v1/v2 CI 比较可以在一次提交前审阅固定 attempt 映射；以下字段追加到现有 workload 清单，不改变点名 PR、base branch 和 profiles：

```json
{
  "verificationTopology": "optimized-v1",
  "verificationTopologyByAttempt": {
    "1": "optimized-v1",
    "2": "optimized-v2",
    "3": "optimized-v1",
    "4": "optimized-v2",
    "5": "optimized-v1",
    "6": "optimized-v2"
  }
}
```

每次使用 GitHub `Re-run all jobs`，由新 attempt 重新经过 `pr-ci-approval`，再从同一不可变清单按实际 attempt 冻结 topology。映射的 key 必须是正整数，值仅限 v1/v2；未列出的 attempt 使用 `verificationTopology`，再缺省为 v1。未被清单点名的 PR 始终使用 v1。采集器必须从同一原始 blob 按实际 attempt 复算并校验该选择；不能修改清单来凑同 revision，也不能沿用上一轮审批。

`scripts/verification/topology.ts` 是拓扑身份的唯一来源：它校验显式参数与继承环境一致，拒绝未知拓扑和旧策略摘要，并把 `same-main-topology-v2` 协议的 baseline 固定为 `optimized-v1`、candidate 固定为 `optimized-v2`。

## 当前 workflow 快照

`candidate-topology.json` 是当前 workflow 的预期测试契约。它以文件路径为键，整份冻结七个 workflow 的 `jobs`，以及三个 Node support composite action 的 `runs`（步骤、环境、条件、失败策略），命令守卫因此覆盖原生步骤、环境、失败策略、matrix 和依赖。测试运行时不会自动重写预期值。

`topology.test.mjs` 把每个文件的当前内容与快照逐项比较，任何一项差异都会失败。它同时要求 `validate-ci.yml` 的 `build-pr`、`build-release-pr`、`build-full` 三个质量入口都调用 `reusable-quality-platform.yml`；未知或混合入口直接失败，不会因为跳过守卫而当作通过。

变更已审阅的 workflow 后，用 `topology.mjs` 的同一读取函数（`workflowTopology`）重新生成对应条目并提交。

`propagation.test.mjs` 核对拓扑在 workflow 之间的传递：四个 reusable wrapper 的 `verification_topology` 输入定义一致，调用方要么原样透传 `${{ inputs.verification_topology }}`，要么给出与所选拓扑相同的显式值，原生执行 job 的 `WEAPP_VITE_VERIFICATION_TOPOLOGY` 环境变量同样如此；缺失、相反或指向未知 workflow 的传递均拒绝。

## 默认拓扑的逻辑清单

`optimized-v1-inventory.json` 保留默认拓扑会执行的 job 及其 `uses`、`runs-on`、`needs`、`strategy`、产物输入、选择条件和自身命令。比较时忽略只用于拓扑选择的输入（`verification_topology`、`pr_context`、`pr_profile`、`resolve_node_support`、`prepare_consumer_batches`、`plan_artifact_name`），并先去掉两种拓扑共用的条件包装。清单之外的 job 必须在去掉公共包装后仍按 v2 选择，否则失败；这条判断防止新增的默认作业绕过清单。

清单只记录 job 自身的命令。分波的 `node-support`、`node-support-node-24` 及其 v2 对应作业把步骤收敛在 `run-consumer-node-support`、`run-consumer-node-support-v2` 两个 composite 中，两者各调用一次 `verify-consumer-node-support` 完成切换 Node、记录版本、核对 Dashboard 公开类型和安装 consumer，这些 composite 由 `candidate-topology.json` 负责。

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
