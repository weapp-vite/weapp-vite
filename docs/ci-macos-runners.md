# 本机 macOS ARM64 runner

## 任务路由

PR CI 先在 GitHub-hosted runner 上冻结并审核目标。普通 PR 和 merge queue 使用冻结 base/head diff 的 `macosPaths` 策略决定是否需要 macOS。Darwin 原生扩展、macOS 专属运行时代码、平台依赖或 runner 配置命中时，才派发 macOS lane。无法完整读取 changed-files 时保守启用 macOS。未命中的 PR 会让 macOS job 明确显示为 skipped，并由最终 verdict 核对该冻结选择。

命中后，只有 PR 作者属于 `sonofmagic`、`daguanren21`、`Airkro` 且 PR head 来自本仓库时，默认分支 controller 才会派发一个本机 macOS lane。该 lane 是必需检查，不与 GitHub-hosted lane 竞速，也没有自动 hosted fallback。本机 runner 离线或拥堵会让检查失败或超时，维护者恢复后重跑。

Fork PR 和其他作者的 PR 只派发 GitHub-hosted `macos-15` lane。Intel `darwin-x64` 原生插件检查继续使用 `macos-15-intel`。本机 macOS 27 ARM64 负责 `darwin-arm64` 和选中 PR profile 中的 macOS 检查。

默认分支上的 schedule 和没有 PR 输入的手动任务使用稳定标签 `wv-macos-vm-ci`。正式 Release 的 `main` push 仅将 `darwin-arm64` 原生构建路由到同一 runner 组，其他平台继续使用各自的 GitHub-hosted runner。宿主仅为策略列出的 workflow 与事件创建 JIT runner，Release 的 push 入口限定在 `main`。手动指向 PR 的验证维持 hosted macOS 路径。

macOS PR worker 会按所选 profile 生成一个共享 workspace build artifact。产物绑定冻结 checkout SHA、Node 主版本、macOS runner 身份、锁文件和文件校验值。质量、E2E 与 Vite host consumer 检查继续运行原测试和汇总门禁，并在恢复构建产物时验证身份。共享构建命令遵循当前 profile 的构建范围。Consumer tarball 计划和打包仍由 consumer job 生成，native addon correctness 保持独立检查。

## Runner group

组织 runner group 名为 `weapp-vite-macos-ci`，策略见 [macOS runner policy](../.github/macos-runners.json)。group 只选择 `weapp-vite/weapp-vite`，并限制到策略中的 PR worker、默认分支入口、Release workflow 和 reusable workflow。runner 不加入组织默认 group。修改策略后需要通过维护者凭据运行 `configure-macos-runner-group.mjs --apply`，使 GitHub 的 workflow allowlist 与仓库策略一致，宿主会在策略不同步时拒绝启动 VM。

先预览，再应用并记录 group ID：

```sh
node scripts/ci/configure-macos-runner-group.mjs
node scripts/ci/configure-macos-runner-group.mjs --apply
export CI_MACOS_RUNNER_GROUP_ID=<输出的 group ID>
```

脚本写入后会读回核验 workflow 限制、公开仓库设置和唯一仓库范围。宿主每次接单前也会核验相同策略。

## VM 与宿主

宿主要求 Apple Silicon macOS、Tart、Node.js、`gh` 以及组织 runner 管理和仓库 Actions/PR 只读权限。host token 只留在宿主进程，不能传入 guest。推荐用短时效 GitHub App installation token 作为 `GH_TOKEN`。

`CI_MACOS_VM_TEMPLATES` 以逗号分隔一到两台已准备完成、保持停止的 macOS 27 ARM64 Tart 模板。模板须含普通用户 `ci` 和 `/Users/ci/actions-runner`，`ci` 不属于 `admin`，没有 sudo。开发账户可保留，但其 home 目录必须对 `ci` 不可遍历。模板中不得保存 runner 注册凭据、宿主挂载或 CI token。

宿主为每个 job 创建一个 Tart copy-on-write clone，runner 以 JIT 单 job 身份启动，job 结束后删除 VM 与 runner 注册。最多同时启动两台副本。每个任务都从停止的模板重新克隆，避免保留先前 job 的工作区和缓存。

启动宿主：

```sh
export CI_MACOS_VM_TEMPLATES='template-one,template-two'
export CI_MACOS_RUNNER_GROUP_ID=<组织 runner group ID>
node scripts/ci/macos-vm-host.mjs
```

VM 使用 Tart Softnet，仅允许公网 IPv4，并显式阻断宿主和保留地址。不要配置桥接网络、共享目录、剪贴板或网络放行项。Softnet 需要宿主管理员授权。runner JIT 配置只通过标准输入送入 guest。

宿主默认每 15 秒轮询排队任务。可用 launchd 在用户登录后运行宿主，状态目录默认是 `~/.local/state/weapp-vite-macos-ci`。锁目录记录 owner、VM、runner 和 job ID，权限仅当前用户可读。崩溃后先检查 `host.lock/owner.json`，只回收其中记录的资源，不按名称批量删除 VM 或 runner。

## 验证与停用

启用后逐项验证八个 macOS PR profile、命中与未命中 `macosPaths` 的 PR、merge queue 的两种路径、默认分支主线 job、fork PR 的 hosted lane，以及 runner 成功、失败、取消和离线时的清理/失败行为。镜像或宿主升级后重复验证。

停用时先停止宿主调度并等待当前 job 完成，再从 runner group 移除本机 runner。PR controller 文件是 `ci-pr-macos-controller.yml`。停止宿主不会改动 GitHub-hosted macOS lane。
