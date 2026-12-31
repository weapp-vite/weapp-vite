# #1602 之后的编译和构建性能对照

**这组提交未达整体验收目标，建议暂缓合并。** Vue 和 JSX 的直接编译均变快，四组 P95 都下降。三个工程的完整构建、热更新及开发启动没有达到目标。150 个门禁场景中 135 个通过、7 个确认回退、8 个不稳定。完整复测已结束，没有缺失样本。

固定起点是 [#1602](https://github.com/weapp-vite/weapp-vite/pull/1602) 的 `41d09dae856486299dbbc17f13a90221a6d9e99e`。实测候选为 `680649cfd7ee92f25cd4ccca9b5b67c8a5060da7`。本报告不改动性能基线。下表均为毫秒，负值表示更快。中位数变化按两侧 P50 计算，最右列取逐对相对变化的中位数。两种指标在分布偏斜时可能差异明显。

## 直接编译

| 项目 | 对数 | 起点 P50 | 候选 P50 | 起点 P95 | 候选 P95 | 中位数变化 % | 配对变化中位数 % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Vue 关映射 | 40 | 33.41 | 23.78 | 38.51 | 30.00 | -28.83 | -28.57 |
| Vue 开映射 | 40 | 36.18 | 25.80 | 38.51 | 29.64 | -28.68 | -27.06 |
| JSX 关映射 | 40 | 10.69 | 7.97 | 16.22 | 14.64 | -25.40 | -22.36 |
| JSX 开映射 | 40 | 10.41 | 7.85 | 16.71 | 12.38 | -24.60 | -27.25 |

Vue 目标降低 30%–50%，本轮两组 P50 降幅约 29%。JSX 目标降低 25%–40%，关闭映射时 P50 下降 25.4%，打开映射时下降 24.6%。按逐对变化看，关闭映射时只下降 22.4%。没有把最好的单次运行视作整项目标达成。

七个 Vue 和四个 JSX/TSX 文件，同一个 Node 进程、同一文件名与源码。基线默认、基线 Oxc、候选默认、候选 Babel、候选 Oxc 五组轮换，预热五轮，正式四十轮，逐轮深比较完整返回值、映射、诊断和警告，均一致。直接编译遵循仓库脚本的最近秩分位数。诊断另跑，关闭映射时 Vue 的 Babel 解析调用从 92 减到 85，遍历从 180 减到 98。JSX 解析仍为 28 次，遍历从 38 减到 22 次。保留了需要绑定信息的 Babel 路径和 Vue JSX 插件。

## 工程耗时

| 项目 | 对数 | 起点 P50 | 候选 P50 | 起点 P95 | 候选 P95 | 中位数变化 % | 配对变化中位数 % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 构建（首次及重复） | 7 | 1944.55 | 1991.83 | 2060.20 | 2036.29 | 2.43 | 0.54 |
| classic HMR | 20 | 269.54 | 270.23 | 275.95 | 276.83 | 0.25 | 0.18 |
| stateful HMR | 20 | 325.31 | 321.28 | 331.22 | 329.34 | -1.24 | -1.13 |
| classic 启动 | 20 | 1941.01 | 1997.74 | 2012.13 | 2066.08 | 2.92 | -0.03 |
| stateful 启动 | 20 | 3025.17 | 3026.11 | 3100.64 | 3102.14 | 0.03 | -0.07 |
| 自动导入专项构建 | 7 | 836.95 | 830.03 | 840.01 | 839.68 | -0.83 | -0.71 |
| 自动导入专项更新 | 20 | 272.73 | 266.51 | 281.40 | 270.96 | -2.28 | -2.20 |

构建目标降低 15%–30%，HMR 目标降低 20%–40%，启动目标降低 10%–20%。主测每一轮先等权平均同组场景，再统计轮间 P50 和 P95。工程组采用偶数样本中间两项的平均作为中位数，P95 按上分位计算。构建同时纳入清理输出后的首次与保留工程状态的重复构建，均包含 pnpm 和 CLI 进程启动。每轮 HMR 含首改、续改和各次恢复，计时至产物观察。两种运行模式分列，自动导入专项单列。三工程构建 42 对中，页面数、模板和配置摘要一致的有 42 对。这些摘要不能证明全部脚本字节和运行时行为一致。

### 各工程启动

| 项目 | 对数 | 起点 P50 | 候选 P50 | 起点 P95 | 候选 P95 | 中位数变化 % | 配对变化中位数 % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| classic:tailwindcss-tdesign-template | 20 | 3276.95 | 3468.98 | 3480.27 | 3481.09 | 5.86 | -0.04 |
| classic:template | 20 | 1226.80 | 1225.89 | 1229.51 | 1228.68 | -0.07 | -0.06 |
| classic:wevu-template | 20 | 1302.98 | 1299.22 | 1336.21 | 1347.05 | -0.29 | -0.17 |
| stateful-experimental:tailwindcss-tdesign-template | 20 | 4778.57 | 4777.79 | 4804.25 | 4804.33 | -0.02 | -0.07 |
| stateful-experimental:template | 20 | 2107.52 | 2111.12 | 2314.40 | 2317.53 | 0.17 | -0.08 |
| stateful-experimental:wevu-template | 20 | 2185.16 | 2176.88 | 2197.75 | 2234.19 | -0.38 | -0.11 |

启动取主测每个独立会话的 `startupMs`，在仓库 150 项门禁外单列。原生模板、Wevu 模板、Tailwind CSS 与 TDesign 模板分别对应表中 template、wevu-template 和 tailwindcss-tdesign-template。三者在磁盘上均以 weapp-vite- 开头。

## 复测与兼容性

[分场景门禁](gate.md) 保留所有主测结果。两侧中位数增幅超过 5% 的场景按原样再跑一次等量确认，保留两批结果。[逐对数据](timings.csv) 包含编译、工程主测、启动以及需要复测的门禁行。原始 CPU 栈和宿主日志包含本机路径，只在本地留存。

- classic 模式中，Wevu 页面脚本首改由 221.45 增至 248.10，确认批仍慢 7.54%。主测内部 Vue 编译中位数均约 4.2，生成 bundle 从 11.3 降至 6.4，内部总时长从 180.7 增至 189.6。尾部、调度和产物可见时间需分开定位。
- Tailwind CSS 与 TDesign 工程首次修改 app.json 变慢 13.52%，确认批慢 16.47%。主测内部总时长约 209 到 212。自动导入专项还有五个确认回退，其中 20 项手动导入的重复恢复主测慢 60.63%，确认批慢 37.55%。不能用均值改善抵销这些问题。
- 独立工具链构建与类型检查分别 33 项通过，相关测试 3175 项通过，三条编译器编辑序列通过。Rust 1.100.0 使用锁文件校验依赖及相同源码构建，Cargo 24 项、实际 darwin-arm64 N-API 196 项通过。可选原生路径保持显式启用。同源且同文件名的不同请求复用解析，分析参数、返回顺序和失败项独立。默认用户数据关闭可选插件。
- 真实输入扫描覆盖 1951 份文件，3 份无法解析的 SFC 单列，1617 份脚本在两个解析器下均成功。Oxc 模板表达式只接管可证明不引入绑定的子集，函数、类型语法、可选链与异常仍回退。诊断中三千条不同下标表达式首轮 Oxc 180、Babel 129，预热后 Oxc 约 12–15、Babel 约 81–175。首次开销与缓存命中会影响收益，未将微测折为默认用户收益。
- 使用相同的 #1331、#1172、JSX/TSX、JSX/TSX HMR 和生命周期五组专项。headless 40/40。微信开发者工具 Stable 首轮 38/40，第二次改步长后计数停在 4，预期 7，导致后续用例起始源码断言也失败。独立对照基线 2/2，候选 0/2，首次更新后计数停在 1，预期 3。三个步长与压缩、映射开关的 12 组直接编译结果完全一致。加入事件观测的诊断 2/2，撤销全部诊断改动后整组复验 40/40。保留间歇失败，尚未定位事件、状态或视图同步的具体原因。没有延长等待或放宽断言。

## 复现

在 macOS arm64、Node 24.22.1、pnpm 12.31.0 下为两个固定提交分别创建独立工作树，使用相同锁文件冻结安装。依次构建两侧依赖，然后在候选侧运行。基线路径用环境变量 BASE 表示。CPU 采样采用 [采样工具](../../../scripts/astMigrationProfile/README.md)，先检查本机没有其他 watcher 和验收任务。两侧源码、编译产物和模板目录必须独立。

```sh
pnpm exec turbo run build --filter=weapp-vite... --filter=wevu... --filter=@wevu/compiler... --filter=weapp-ide-cli... --concurrency=4
export WEAPP_VITE_NATIVE=0
node --import tsx scripts/astMigrationProfile/compileComparison.mjs "$BASE"
node --import tsx scripts/astMigrationProfile/compileComparison.mjs "$BASE" --diagnostic
node --import tsx scripts/astMigrationProfile/engineComparison.mjs
node --import tsx scripts/astMigrationProfile/cpu.mjs
export TEMPLATES_PERF_BASELINE_DIR="$BASE"
export TEMPLATES_PERF_OPTIMIZED_DIR="$PWD"
export TEMPLATES_PERF_REPORT_DIR="$PWD/.tmp/paired-stack"
export TEMPLATES_PERF_TEMPLATE_FILTER=weapp-vite-template,weapp-vite-wevu-template,weapp-vite-tailwindcss-tdesign-template
node --import tsx --input-type=module <<'JS'
import { withMachineE2ELease } from './packages/devtools-runtime/src/lease/machine.ts'
await withMachineE2ELease(async (lease) => {
  Object.assign(process.env, lease.environment)
  await import('./scripts/performanceGate/index.ts')
})
JS
```

## 分层评审

1. [#1605](https://github.com/weapp-vite/weapp-vite/pull/1605) 提供五类 CPU 采样。直接编译时，Babel 解析和遍历约占一半 CPU 样本。开发会话还受真实路径查询和运行时导出扫描影响，零售构建还包含样式处理。
2. [#1606](https://github.com/weapp-vite/weapp-vite/pull/1606) 复用同源脚本树，精简静态宏、保留属性和 JSX 组件扫描。
3. [#1607](https://github.com/weapp-vite/weapp-vite/pull/1607) 提供可回退的 Oxc 表达式分析，减少无类型语法的遍历与无须输出的脚本映射。
4. [#1608](https://github.com/weapp-vite/weapp-vite/pull/1608) 共用同轮模块图查询，按完整源码缓存运行时导出事实，合并入口 MagicString 首尾编辑，按原优先级并行检查配置候选。
5. [#1610](https://github.com/weapp-vite/weapp-vite/pull/1610) 在批次内共享 Rust 解析，保留已有精简返回接口和兼容回退。
