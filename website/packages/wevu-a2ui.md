---
title: '@wevu/a2ui'
description: 在 Wevu 微信小程序中渲染 A2UI 1.0 surface 状态消息，支持嵌套槽位、多绑定输入、catalog 函数与动作外发，不引入 lit。
keywords:
  - Wevu
  - A2UI
  - 小程序
  - Generative UI
---

# @wevu/a2ui（实验）

把服务端的 A2UI 1.0 消息转换成节点树。小程序用自己的 [Wevu 模板](/wevu/vue-sfc/template) 渲染节点，不执行服务端下发的代码。

<WevuExtensions demo="a2ui" />

## 安装

```sh
pnpm add @wevu/a2ui
```

## 显示订单状态

`catalog` 声明页面允许的组件，`surfaceId` 标识要更新的界面。这里注册一个 `Text`，把文字绑定到 `/status`。

```vue
<script setup lang="ts">
import { createA2uiSession } from '@wevu/a2ui'
import { onUnload, ref } from 'wevu'

const text = ref('')
const catalogId = 'https://example.org/order'
const session = createA2uiSession({
  catalog: {
    protocolVersion: '1.0',
    catalogId,
    components: {
      Text: {
        type: 'object',
        properties: {
          component: { const: 'Text' },
          text: { $ref: 'common_types.json#/$defs/DynamicString' },
        },
        required: ['component', 'text'],
      },
    },
  },
  onSurfaces(views) {
    const order = views.find(view => view.id === 'order')
    text.value = String(order?.root.props.text ?? '')
  },
  onAction(message) { console.log(message.action) },
  onError(error) { console.error(error) },
})

session.receive({
  version: '1.0',
  createSurface: {
    surfaceId: 'order',
    catalogId,
    components: [
      { id: 'root', component: 'Text', text: { '@path': '/status' } },
    ],
    dataModel: { status: '等待发货' },
  },
})
onUnload(() => session.dispose())
</script>

<template>
  <text>{{ text }}</text>
</template>
```

### 物流变化时更新一个字段

在上面的会话中接收下一条消息。页面文字变成「运输中」，不需要重新创建节点。

```ts
session.receive({
  version: '1.0',
  updateDataModel: {
    surfaceId: 'order',
    path: '/status',
    value: '运输中',
  },
})
```

| 消息 | 用途 |
| --- | --- |
| `createSurface` | 创建界面，提供根节点和初始数据 |
| `updateDataModel` | 更新绑定的值，写入 `null` 删除对应路径 |
| `updateComponents` | 改变组件结构，例如增加售后表单 |
| `deleteSurface` | 移除界面，宿主同步清空视图 |

## 接入入口

扩展到表单时，按 `node.type` 静态分支渲染，不使用 `<component :is>`。服务端和本地必须使用同一份目录。宿主用最新投影的 `node.id` 回传交互，不能用协议的 `componentId` 代替。

```ts
// 输入节点的 writableBindings 包含 value
await session.interact('order', {
  type: 'input',
  nodeId: node.id,
  bindingName: 'value',
  value: '换货',
})
```

动作按钮从 `node.actions` 中选择 `actionName`。`onAction` 把消息交给业务层，由业务层负责请求和错误处理。若要展示助手的回复状态，参见 [@wevu/bloub](/packages/wevu-bloub)。

## 与 json-render 的差异

服务端已使用 A2UI 1.0 时，直接传入上述消息。若应用使用 JSON 描述、JSONL Patch 和本地状态，参见 [@wevu/json-render](/packages/wevu-json-render)。

## 支持范围

- 四类 surface 状态消息，严格校验；`createSurface` 失败会回滚该 surface，`updateDataModel` 失败会恢复目标 surface 的数据快照。
- `DynamicString` 的 `@path` 绑定、`ChildList` 模板列表、按钮 `action.event` 与上下文求值。
- 对象或混合数组中的组件节点保留在 `props` 原位置，例如 `Tabs.tabs[].child`；宿主递归读取并渲染。
- 多输入绑定与多动作分别通过 `bindingName` / `actionName` 选择；省略时只接受唯一候选，歧义或未知名称抛出 `TypeError`。
- 输入值支持 JSON 标量与复合值；异步动作串行执行并持续捕获消息，`onAction` / `onError` 可异步等待，不同 `interact` 的异步回调可能交错。
- catalog 函数保留声明与校验，宿主通过 `functionImplementations` 注入实现；缺失实现通过 `onError` 上报表达式错误，`functionCall` 动作只在本地执行。
- 异步函数实现不接收 `AbortSignal`，`dispose()` 不会强制取消已启动实现；动作 handler 内不要 `await interact`，避免等待同一动作队列。
- 每次组件或对象级数据替换会提升 generation，投影节点 id 形如 `${Core 解析节点 id}-v${generation}`，不等同于协议 `componentId` 加后缀，用于宿主重建与选择器稳定。

## 注意事项

- `Checkable` 只提供校验结果，不自动阻止提交。宿主负责展示错误和决定是否发送动作。
- 不支持 `callRendererFunction` 或 agent 函数响应。页面卸载时先停止投递，再调用 `session.dispose()`。
- 目录固定时可用 `@wevu/a2ui/precompile` 在构建期生成校验器。页面改用 `@wevu/a2ui/precompiled`，传已注册的 `catalogId`。修改目录后重新构建。
- 使用 AI 辅助开发时可安装 `npx skills add sonofmagic/skills --skill wevu-a2ui-best-practices`。

完整会话语义与投影规则见 [包 README](https://github.com/weapp-vite/weapp-vite/tree/main/packages-runtime/a2ui)。可运行的售后示例见 [wevu-a2ui-demo](https://github.com/weapp-vite/weapp-vite/tree/main/apps/wevu-a2ui-demo)。
