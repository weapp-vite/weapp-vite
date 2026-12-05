---
"wevu": patch
"create-weapp-vite": patch
---

fix(wevu): 修复抖音原生 DOM 页面的生命周期派发与首航清理

保留 `pageLifetimes.show/hide/resize` 的回调与参数，并确保页面 `onShow`、`onHide` 的组合式 hook 不会覆盖同名选项回调。阻塞首航守卫拦截或拒绝时，清理未挂载页面及待派发的生命周期。
