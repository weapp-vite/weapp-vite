---
title: 形式化状态机（TLA-ts）
description: 使用 TLA-ts 穷举验证 weapp-vite 核心并发状态机的交互式状态空间浏览器。
keywords:
  - weapp-vite
  - TLA-ts
  - 形式化验证
  - 状态机
  - Stateful HMR
  - Watcher
aside: false
---

# 形式化状态机（TLA-ts）

在 `weapp-vite` 的开发监听（Watcher）、配置重启、Stateful HMR 串行写盘、编译会话生命周期与开发者工具窗口所有权管理中，许多竞态缺陷只有在特定的异步交错顺序下才会触发，单测极难稳定复现。

我们借助 [TLA-ts](https://www.tla-ts.com/) 对核心并发状态机进行有限状态空间穷举验证。下面的交互式状态空间浏览器直接基于真实模型按 BFS 顺序逐层展开状态与迁移，你可以：

- **对比真实反例与修复效果**：默认展示 `assetSession` 修复前捕获的「关闭收敛后迟到 `fail()` 静默吞错」3 步反例链路，点击右侧 **「修复后（0 违规）」** 即可对比修复后的全状态空间。
- **单步与路径追踪**：支持播放/暂停、单步前进/后退、倍速、画布拖拽与滚轮缩放；悬停或点击任意节点可高亮从 `Init` 出发的因果路径并查看变量快照 diff。
- **全屏查看**：点击右上角或画布底部的「全屏」放大状态图，按 `Esc`、点击遮罩或「退出全屏」返回原位置。
- **URL 深链**：支持 `?model=watcher-service-session` 等查询参数直达指定模型。

<ClientOnly>
  <TlaStatechartExplorer />
</ClientOnly>

## 在其他文档中内嵌单模型

`<TlaStatechartExplorer>` 同样支持单模型内嵌模式（`embedded`），进入视口时自动开始 BFS 探索、离开视口自动暂停，适合在架构说明或博客复盘中替代静态 Mermaid 状态图：

```md
<ClientOnly>
  <TlaStatechartExplorer model="compiler-session" embedded />
</ClientOnly>
```

## 更新预生成状态空间数据

画布数据由确定性 BFS 脚本预生成至 `website/.vitepress/data/tlaStatecharts.json`（零浏览器端 TLA-ts 运行时开销）。模型更新后可运行：

```bash
node website/scripts/generate-tla-statecharts.mjs
```
