---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(weapp-vite): 将仅被单个普通分包消费的框架 vendor chunk 下沉到该分包

Web Runtime 实现和框架依赖会按稳定规则拆成 `weapp-vendors/*` chunk。此前这些 chunk 即使只被一个普通分包引用也固定留在主包，导致主包体积随分包新增能力增长。现在在所有 bundle 级脚本改写（包括平台 API 替换和 npm 导入重写）完成后，按入口可达集合判断消费者：只有唯一普通分包消费、且所有直接引用者都位于该分包或同批下沉集合内的 chunk 会移动到 `<分包>/weapp-vendors/`，并同步重写引用、sourcemap 源码路径与引用元数据；被主包、多个分包或无法安全移动的根级中间 chunk 引用的 vendor 仍保留在主包。启动期 App Prelude、wevu 运行时块和混合 common 分组继续保留在根级，供生成后按根级名称与导出解析。独立分包继续使用自身构建根内的产物。
