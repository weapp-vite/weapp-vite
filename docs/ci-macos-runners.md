# Self-hosted macOS PR runners

## 调度方式

`ci-pr.yml` 保留 Ubuntu 和 Windows 工作，并等待 macOS 竞速结果。默认分支上的可信 controller 读取已审批 PR 的冻结上下文，再启动 `ci-pr-macos-worker.yml`。外部贡献者只启动 GitHub-hosted macOS worker。PR 作者为 `sonofmagic`、`daguanren21` 或 `Airkro` 时，同时启动 hosted 和 self-hosted worker。任一完整 worker 成功后，controller 取消另一条通道。通道失败时会继续等待另一条通道，两个通道都失败才使 PR 失败。

self-hosted 通道覆盖 PR CI 调用的全部 macOS 检查。每个工作在一台独立的一次性 macOS VM 中运行，工作完成或取消后销毁 VM。两台宿主各自最多运行一台 VM。VM 尚未启动或排队时，hosted 通道已同步开始，因此 hosted 成功可直接结束竞速。

Intel `darwin-x64` 原生插件验证仍由 GitHub-hosted Intel macOS runner 执行一次。self-hosted ARM 通道承担 `darwin-arm64`，不重复启动 Intel 任务。

Controller 只从 GitHub API 的 PR 作者、当前 PR head/base、源 workflow、审批 job、worker run 和默认分支 controller 验证身份。runner admission 再次校验 worker 后才接受唯一的 worker 专属标签。artifact 内容不能授予 self-hosted 准入。

## Runner group 配置

专用组织 runner group 名为 `weapp-vite-pr-macos-vm`，策略来自 [macOS runner policy](../.github/macos-runners.json)。group 只选择 `weapp-vite/weapp-vite` 仓库，只允许策略列出的六个直接定义 VM runner jobs 的 reusable workflow。既有 runner 和 group 保持原样。

用拥有组织 self-hosted runner 管理权限及仓库 Actions 只读权限的 `gh` 登录执行预览：

```sh
node scripts/ci/configure-macos-runner-group.mjs
```

检查输出的仓库、workflow、public-repository 设置与现有配置后，应用并记录输出的 group ID：

```sh
node scripts/ci/configure-macos-runner-group.mjs --apply
export CI_MACOS_RUNNER_GROUP_ID=<输出的 group ID>
```

脚本会在写入后读取 group 策略和仓库范围并逐项核验。两台宿主都必须设置相同的 `CI_MACOS_RUNNER_GROUP_ID`。组策略与仓库范围漂移时，宿主停止接单。

## 宿主与 VM 镜像

每台宿主需要 Apple Silicon macOS、已安装并认证的 Tart、Node.js、`gh`，以及能读取 Actions run/artifact 和 PR、管理组织 runner 的短时效 token。建议使用有相应最小权限的 GitHub App installation token，通过进程环境变量 `GH_TOKEN` 提供。不要把该 token 写入 VM 镜像或 guest 环境。

准备一份版本固定并发布到 GHCR 的 ARM64 Tart 镜像，以不可变 digest 引用：

```sh
export CI_MACOS_VM_IMAGE=ghcr.io/<组织>/<镜像>@sha256:<64位摘要>
node scripts/ci/macos-vm-host.mjs
```

宿主进程持续轮询 self-hosted worker 的 queued job。可以使用 launchd 管理进程，并为两台机器分别设置私有状态目录 `CI_MACOS_STATE_DIR`。默认状态目录为 `~/.local/state/weapp-vite-macos-ci`。状态目录和锁文件包含 runner、VM 与 job 标识，权限为当前用户专用。崩溃后的锁会保留，先阅读 `host.lock/owner.json`，只回收记录中的 VM 和 runner，再清除对应锁目录。不要按名称批量删除 Tart VM 或组织 runner。

每个 VM 镜像必须满足以下条件：

- 包含固定版本的 GitHub Actions runner，安装位置为 `/Users/ci/actions-runner`，并预装 CI 所需 Git、Node/pnpm、Xcode、Rust 与原生构建工具。
- runner 用户 `ci` 是普通用户，不属于 `admin`，没有免密码 sudo。
- guest 无 IPv6 网络地址，不包含 Apple ID、登录钥匙串、SSH 私钥、个人文件、开发凭据或宿主挂载。
- VSCode 扩展 smoke 所需的 GUI 与登录会话可以在镜像中自动启动。
- 首次安装 runner 和工具后制作只读基线镜像。宿主每次克隆此镜像，任务结束删除克隆。

宿主通过 Tart Softnet 网络启动 VM，并阻断宿主 IPv4 地址及本地、链路本地和特殊用途网段。不要添加共享目录、桥接网络或网络放行参数。VM 仍需访问公开 CI 依赖和 GitHub 服务。宿主 token 只留在宿主进程。runner JIT 配置仅通过 stdin 发送到 guest。

首次启用前在隔离的测试 PR 上逐项验证所有八个 PR macOS profile，并确认成功、失败和取消都能删除 VM 和 ephemeral runner。确认 GitHub-hosted 通道能在宿主离线时完成检查。检查 Actions 日志中没有 token 或 JIT 配置。镜像或宿主升级后重复此验证。

## 回滚

在两台宿主上停止 `macos-vm-host.mjs` 轮询，等待或取消当前 self-hosted worker。保留 hosted worker 和原有 runner group。若需禁用竞速，可在默认分支关闭 `ci-pr-macos-race.yml` 的 workflow_run 触发器，并恢复 `ci-pr.yml` 中 macOS 矩阵路径。取消 controller 时，它会清理同一源 PR attempt 的 worker。

当前代码与 runner group 策略不依赖两台宿主在线。未配置 group 或镜像时，self-hosted lane 会等待 runner，hosted lane 可先完成并取消该 lane。
