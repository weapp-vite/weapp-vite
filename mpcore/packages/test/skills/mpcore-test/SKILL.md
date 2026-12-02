---
name: mpcore-test
description: 使用 @mpcore/test、weapp-vite/test 或 @mpcore/vitest 测试微信小程序真实编译产物。适用于页面与组件渲染、逻辑 WXML 查询、tap/input/change/blur/trigger 交互、事件收集、properties/setData 更新、宿主 mock、语义快照与测试资源清理问题时。
---

# mpcore Test

## 用途

直接执行小程序编译产物，对页面、组件、数据、生命周期和事件做快速回归。它是逻辑 WXML 宿主，不是浏览器 DOM、CSS 布局引擎或像素比较工具。

## 边界

- `@mpcore/simulator`：编译产物执行、微信宿主与调度内核。
- `@mpcore/test`：render、query、user、mock、diagnostics 与 matcher。
- `weapp-vite/test`：构建并缓存真实产物，同时导出 mpcore 的测试入口。
- `@mpcore/vitest`：可选的 Vitest 适配器，提供构建/watch 与自动收尾。
- `weapp-vite/e2e`：真实 DevTools automator，不属于本技能的无头测试路径。

## 何时使用

- 验证页面数据、组件 properties/observer、事件或生命周期。
- 从真实 `dist` 产物定位逻辑树与交互问题。
- 修复陈旧 screen、事件未收集、setData 后未刷新或快照不稳定。
- 决定使用 `weapp-vite/test`、直接 `@mpcore/test` 还是 Vitest 适配器。

不用于 CSS 布局、像素可见性、原生 API 全覆盖或真实 IDE 验收。

## 选择入口

| 场景 | 入口 |
| --- | --- |
| weapp-vite 消费项目 | `weapp-vite/test`，Vitest API 从 `vitest` 导入 |
| 已有真实产物、无构建适配需求 | `@mpcore/test` |
| 需要 watch 构建、语义 serializer、自动关闭 | `@mpcore/vitest` |

直接 `@mpcore/test` 示例：

```ts
import { artifactFromProject, createTestProject } from '@mpcore/test'

const project = createTestProject({
  artifact: artifactFromProject(process.cwd()),
})
```

`artifactFromProject(projectPath)` 只描述真实小程序项目目录；render 仍执行编译后的 JS/JSON/WXML 等产物。不要给它未经构建的源码目录并假定会自动编译。

## weapp-vite 项目

```ts
import path from 'node:path'
import { expect, it } from 'vitest'
import { buildTestArtifact, createTestProject } from 'weapp-vite/test'

it('renders the built page', async () => {
  const artifact = await buildTestArtifact({ cwd: path.resolve(import.meta.dirname, '..') })
  const project = createTestProject({ artifact })
  try {
    const page = await project.renderPage('/pages/index/index')
    expect(page.screen.getByText('Hello weapp-vite').textContent).toBe('Hello weapp-vite')
  }
  finally {
    await project.close()
  }
}, 30_000)
```

一次执行只构建一次；`test.concurrent` 时每个测试创建并关闭自己的 project。不要共享同一个 project 跨越并发用例。

## 组件与事件

```ts
const result = await project.renderComponent('components/counter/index', {
  properties: { value: 1 },
  slots: { default: '<text>计数器</text>' },
  events: ['change'],
})

await result.user.tap(result.screen.getByRole('button', { name: '增加' }))
expect(result.emitted('change')).toEqual([{ value: 2 }])
```

- `events` 从挂载开始收集；也可用 `on` 回调或挂载后 `result.on('change')`。
- `off()` 停止订阅，`emitted()` 保留已经记录的 detail。
- `setProperties()` 更新同一个组件实例并经过属性 observer；`setData()` 更新组件自身数据。
- `unmount()` 只卸载当前组件，保留会话；`close()` 关闭整个渲染；`project.close()` 关闭项目内全部渲染。

需要测试 detached 生命周期时先 `unmount()`，最后仍关闭 project。

## 查询、交互与刷新

- 查询族：`getByText`、`queryByText`、`findByText`、`getAllByText`、`findAllByText`，以及 Role、test-id、attribute 对应形式。
- `screen.within(node)` 按 runtime `nodeId` 限定范围；不是按 test id 重新定位。
- `tap/input/change/blur/trigger` 会等待同步与微任务稳定并刷新 screen。
- 直接调用 Page 或组件的 `setData()` 后，按对应 API 的刷新/稳定约定等待，再查询新状态；不要沿用交互前的旧节点假设。
- `screen.refresh()` 可显式重载逻辑快照。

## 稳定快照

优先断言公开语义：

```ts
expect(result.screen).toMatchSnapshot()
expect(result.screen.getByTestId('counter')).toMatchSnapshot()
```

- `@mpcore/vitest` 自动注册语义 serializer。
- 其他 runner 可注册 `@mpcore/test` 的 `mpcoreSnapshotSerializer`，或用 `toMiniProgramSnapshot(...)` 转为普通对象。
- 稳定快照过滤 runtime ID、样式 scope，并归一 handler 名。
- `page.snapshot()` 是完整诊断数据，不作为稳定断言表面。

## 宿主与失败处理

- 默认启用严格宿主 mock；不要把未知 API 一律替换为宽松 stub。
- 未捕获异常与 `console.error` 默认使测试失败。
- `failOnConsoleError: false` 只改变日志策略，不吞异常。
- 为覆盖平台能力补充 mock 时，保留输入、调用和错误语义，不伪造业务返回值。
- `project.close()` 会尝试关闭全部渲染并保留首个清理错误；`finally` 中不要覆盖原始测试错误。

## 验证流程

1. 先确认 `dist` 是当前源码构建，再选入口。
2. 建立最小 project，在 `finally` 关闭。
3. 从页面或组件真实数据、事件与逻辑节点断言，不绑定编译 helper 名。
4. 交互后重新查询；直接 setData 后显式稳定。
5. 将 mock 诊断、Vitest 结果和业务源码覆盖率分开记录。
6. 涉及真实微信差异时继续运行 DevTools；无头通过不能宣称 runtime 已验收。

## 输出

报告构建入口、产物、render 路径、查询/交互/事件断言、快照策略、mock 与清理结果，以及仍需真实 DevTools 验证的差异。
