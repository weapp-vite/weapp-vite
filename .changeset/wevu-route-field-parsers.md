---
"wevu": minor
---

feat(router): 支持按路由名配置路径参数和查询字段解析器

通过 `createRouter({ routes, routeParsers })` 配置字段的 `get`、`set`、默认值、必填约束或数组格式。具名目标按 `set` 输入和 `get` 结果推断类型。裸查询键与空字符串仍分别表示 `null` 和 `''`。查询字典不再继承对象原型，请使用 `Object.keys` 或 `Object.prototype.hasOwnProperty.call` 检查自有键。
