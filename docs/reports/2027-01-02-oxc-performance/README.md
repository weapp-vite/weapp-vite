# Oxc 与编译链性能复核

**148/150 通过，0 项确认回退，2 项不稳定。** 五类汇总耗时达到目标区间。两项主测增幅超过 5%，复测均低于阈值。按原有规则，门禁结果为 `unstable`，退出码 1，尚未通过。

固定阶段起点为 [#1602](https://github.com/weapp-vite/weapp-vite/pull/1602) 的 `41d09dae856486299dbbc17f13a90221a6d9e99e`，候选为 [#1639](https://github.com/weapp-vite/weapp-vite/pull/1639) 的 `ba0a99b09110092340a7e85902cb68c941219282`。数据衡量起点之后的额外收益，不重复计算起点自身的优化。集成分支还包含主线的新提交，不能把下表当作对最新主线的提速承诺。

## 默认用户结果

关闭可选原生插件，保留各自默认引擎。主测 148 组，等量复核 80 组，无采集错误。计时单位为毫秒，负值表示更快。判定依据为两侧 P50 之比，最后一列单列逐对变化的中位数。

### Vue 和 JSX

五组轮换，预热 5 次，采样 40 次，按最近秩统计。每轮使用相同的七份 Vue 和四份 JSX/TSX 输入，逐对核对完整返回值、映射与警告，均一致。目标分别为耗时降低 30%–50% 和 25%–40%。

| 项目 | 对数 | 起点 P50 | 候选 P50 | 起点 P95 | 候选 P95 | 中位数变化 % | 配对变化中位数 % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Vue 关映射 | 40 | 34.09 | 23.10 | 41.50 | 31.09 | -32.23 | -31.05 |
| Vue 开映射 | 40 | 37.61 | 22.25 | 42.17 | 32.04 | -40.83 | -38.98 |
| JSX 关映射 | 40 | 11.76 | 8.40 | 19.44 | 18.48 | -28.57 | -29.58 |
| JSX 开映射 | 40 | 12.29 | 7.93 | 25.56 | 15.14 | -35.42 | -36.59 |

另对七份 Vue 输入启用映射，在文件前插入每轮变化的注释，换行数逐次增加，轮换 LF 和 CRLF。40 对完整返回值和警告一致。P50 从 59.85 降至 45.81，降低 23.46%，P95 从 103.52 变为 88.47。该诊断低于 30% 目标，复用相同源码的收益不能直接外推到连续编辑。

### 构建、热更新和启动

目标为完整构建降低 15%–30%，热更新降低 20%–40%，启动降低 10%–20%。每轮内各场景等权，跨轮取中位数和最近秩 P95。构建包含 pnpm、首次及重复构建，42 对模板输出摘要一致。热更新从写入源码到产物可见，首次、重复、编辑、恢复全部保留，按请求模式计入实际回退成本。启动取会话 startupMs，单列于 150 项门禁之外。

| 项目 | 对数 | 起点 P50 | 候选 P50 | 起点 P95 | 候选 P95 | 中位数变化 % | 配对变化中位数 % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 构建（首次及重复） | 7 | 2373.59 | 1901.70 | 2836.88 | 1999.33 | -19.88 | -22.17 |
| classic HMR | 20 | 278.45 | 217.41 | 283.52 | 224.51 | -21.92 | -21.93 |
| stateful HMR | 20 | 341.71 | 255.87 | 349.35 | 268.33 | -25.12 | -24.06 |
| classic 启动 | 20 | 2341.97 | 1928.23 | 2479.21 | 1978.28 | -17.67 | -18.10 |
| stateful 启动 | 20 | 3449.56 | 3054.71 | 3549.50 | 3150.79 | -11.45 | -11.32 |
| 自动导入专项构建 | 7 | 948.31 | 916.28 | 961.91 | 928.09 | -3.38 | -2.57 |
| 自动导入专项更新 | 20 | 293.03 | 231.15 | 326.51 | 259.24 | -21.12 | -20.66 |

| 项目 | 对数 | 起点 P50 | 候选 P50 | 起点 P95 | 候选 P95 | 中位数变化 % | 配对变化中位数 % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| classic:tailwindcss-tdesign-template | 20 | 4084.83 | 3075.35 | 4473.37 | 3282.03 | -24.71 | -24.40 |
| classic:template | 20 | 1426.11 | 1224.22 | 1443.93 | 1447.81 | -14.16 | -14.08 |
| classic:wevu-template | 20 | 1508.76 | 1308.95 | 1689.48 | 1508.83 | -13.24 | -13.79 |
| stateful-experimental:tailwindcss-tdesign-template | 20 | 5419.96 | 4613.54 | 5644.10 | 4801.66 | -14.88 | -14.83 |
| stateful-experimental:template | 20 | 2522.92 | 2341.42 | 2743.42 | 2397.67 | -7.19 | -6.48 |
| stateful-experimental:wevu-template | 20 | 2417.04 | 2209.40 | 2448.69 | 2439.73 | -8.59 | -8.79 |

stateful 请求下，原生与 Wevu 两个较小模板的启动分别降低 7.19% 和 8.59%，低于 10% 下限。classic 原生模板启动 P95 从 1443.93 增至 1447.81。

## 分场景回退与尾部

保持原有 120 毫秒轮询、等待条件和 500 毫秒预算。主测耗时增加超过 5% 时按相同条件等量复测，两轮均超过才判确认回退。保留波动和超时样本。

| 场景 | 主测 | 复测 | 判定 |
| --- | ---: | ---: | --- |
| `hmr:stateful-experimental:weapp-vite-template:native-page-script:first:restore` | 208.37 → 219.09（+5.15%） | 209.32 → 213.32（+1.91%） | 不稳定 |
| `auto-hmr:69:automatic:repeat:edit` | 201.88 → 221.41（+9.68%） | 225.15 → 222.83（-1.03%） | 不稳定 |

上轮确认回退的 TDesign 配置首次恢复，本轮从 297.50 变为 296.88（−0.21%）。Tailwind 脚本阶段从 13.7 降至 0.1，内部总耗时从 235.8 降至 161.1。源码到监听的等待从 50.1 增至 123.9，抵消了大部分内部收益。

原生脚本首次恢复虽归在 stateful 请求组，主测和复测均已回到 classic。主测内部耗时从 184.81 降到 148.91，源码到监听从 9.95 增到 64.29。复测内部耗时从 191.86 降到 155.79，源码到监听从 5.22 增到 46.99。各段分别取中位数，不能直接相加。69 个组件的自动导入重复编辑两侧也都确认 classic 就绪，缺少同等分段证据，无法确定波动原因。

Wevu 模板脚本在 stateful 模式下的 20 对会话，每侧包含 80 次首次及重复编辑和恢复，均保持 stateful。

| 版本 | P50 | P95 | 最慢 | 超过 500 毫秒次数 |
| --- | ---: | ---: | ---: | ---: |
| 起点 | 600.39 | 692.58 | 862.59 | 76 |
| 候选 | 373.86 | 481.41 | 710.53 | 3 |

## 评审重点

- Oxc 覆盖常见脚本分析和显式选择该引擎时的 Vue/WXML 表达式分析。复杂作用域、扩展语法和无法确认的输入保留 Babel 回退。同源解析和静态宏复用也能改善默认编译。Rust 批处理仍须显式启用，默认数据未计入该路径。
- 热更新共用单轮依赖图结果，按完整源码复用静态信息，保留映射与失效边界。补丁只有在 Oxc 未报告错误且确认没有模块语法时才跳过导入遍历。宿主模块格式转换仍保留 Babel。
- Tailwind 在默认开发脚本策略下复用未改写的相同输入，类名变化触发重算。路径复用限于单次打包内的成功查询。小程序 npm 依赖分批读取，嵌套声明或可能重名时保留完整作用域遍历。TDesign 的 412 份脚本逐文件一致，模块转换专项 P50 从 169.72 降至 119.06 毫秒。
- 整合分支基于主线 `f6f200da70`。构建、类型检查和 3716 项相关回归通过，另通过 Rust 单测 24 项、真实 N-API 绑定 196 项。headless 15/15，微信开发者工具 Stable 专项 17/17，覆盖状态恢复、宿主模块格式、npm 组件及 TDesign 回退。实际 IDE 2.02.2612010，基础库 3.13.2、3.16.3、3.19.0，官方 Stable 查询为 2.02.2612020。

## 如何核对整合结果

整合前 34 个 PR 在各自基线上均通过 CI，不能替代集成分支的 CI。合入最新主线后的全仓真实 IDE 验收尚未执行。原始提交保留在旧 PR 分支，源码、测试和采样工具与下面的 Git 合并树逐文件一致。另将版本记录归并为六份，覆盖原先的十二个包。主线已经包含图标快照改动。

```sh
tree=$(git merge-tree --write-tree f6f200da706ee46433d3c7636d1421c0dfe5da58 ba0a99b09110092340a7e85902cb68c941219282)
git diff --exit-code "$tree" 04994bdd4032fa6c10ba9725edec18eebe28991d -- . ':!docs' ':!.changeset'
```

## 复现

环境为 macOS arm64、Node 24.22.1、pnpm 12.31.0。在两个独立工作树中检出上文完整提交，使用相同锁文件分别运行 `pnpm install --frozen-lockfile`，依次构建两侧分发目录。变量 `BASE` 指向起点工作树。其余命令在候选侧执行，使用全新报告目录，确保没有并发 watcher 或其他验收任务。单独运行 [CPU 采样](../../../scripts/astMigrationProfile/README.md)。

```sh
pnpm exec turbo run build --filter=weapp-vite... --filter=wevu... --filter=@wevu/compiler... --filter=weapp-ide-cli... --concurrency=4
export WEAPP_VITE_NATIVE=0
node --import tsx scripts/astMigrationProfile/compileComparison.mjs "$BASE"
node --import tsx scripts/astMigrationProfile/compileComparison.mjs "$BASE" --diagnostic
node --import tsx scripts/astMigrationProfile/engineComparison.mjs
node --import tsx scripts/astMigrationProfile/cpu.mjs
export TEMPLATES_PERF_BASELINE_DIR="$BASE"
export TEMPLATES_PERF_OPTIMIZED_DIR="$PWD"
export TEMPLATES_PERF_REPORT_DIR="$PWD/.tmp/paired-stack-reproduction"
export TEMPLATES_PERF_TEMPLATE_FILTER=weapp-vite-template,weapp-vite-wevu-template,weapp-vite-tailwindcss-tdesign-template
node --import tsx --input-type=module <<'JS'
import { withMachineE2ELease } from './packages/devtools-runtime/src/lease/machine.ts'
await withMachineE2ELease(async (lease) => {
  Object.assign(process.env, lease.environment)
  await import('./scripts/performanceGate/index.ts')
})
JS
```

[分场景数据](gate.md)和[逐对计时](timings.csv.gz)包含本轮明细。解压后按 batch、id 与 pair 还原配对。历史记录保留在固定提交中，包括 [#1602 初始对照](https://github.com/weapp-vite/weapp-vite/blob/ba0a99b09110092340a7e85902cb68c941219282/docs/reports/2026-12-31-oxc-compiler-performance/README.md)和后续 [5 层](https://github.com/weapp-vite/weapp-vite/blob/ba0a99b09110092340a7e85902cb68c941219282/docs/reports/2027-01-01-performance-stack/README.md)、[11 层](https://github.com/weapp-vite/weapp-vite/blob/ba0a99b09110092340a7e85902cb68c941219282/docs/reports/2027-01-01-performance-stack/round-11/README.md)、[13 层](https://github.com/weapp-vite/weapp-vite/blob/ba0a99b09110092340a7e85902cb68c941219282/docs/reports/2027-01-01-performance-stack/round-13/README.md)、[18 层](https://github.com/weapp-vite/weapp-vite/blob/ba0a99b09110092340a7e85902cb68c941219282/docs/reports/2027-01-01-performance-stack/round-18/README.md)、[22 层](https://github.com/weapp-vite/weapp-vite/blob/ba0a99b09110092340a7e85902cb68c941219282/docs/reports/2027-01-01-performance-stack/round-22/README.md)、[25 层](https://github.com/weapp-vite/weapp-vite/blob/ba0a99b09110092340a7e85902cb68c941219282/docs/reports/2027-01-01-performance-stack/round-25/README.md)、[27 层](https://github.com/weapp-vite/weapp-vite/blob/ba0a99b09110092340a7e85902cb68c941219282/docs/reports/2027-01-01-performance-stack/round-27/README.md)、[29 层](https://github.com/weapp-vite/weapp-vite/blob/ba0a99b09110092340a7e85902cb68c941219282/docs/reports/2027-01-01-performance-stack/round-29/README.md)。各轮均可从对应报告查看原始计时、回退和宿主复验记录。
