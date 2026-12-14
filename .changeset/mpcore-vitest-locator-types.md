---
"@mpcore/vitest": patch
---

fix(mpcore): `expect()` 的小程序 matcher 类型同时接受 `MiniProgramLocator`，locator 分支声明为异步返回以匹配运行时：`toBeInTheMiniProgram` 无命中时返回失败结果并支持 `.not`，多重命中仍报错，其余 matcher 通过 `element()` 解析并要求唯一命中。`toHaveAttribute` / `toHaveTextContent` 需与 `@vitest/browser/matchers` 的同名签名合并，类型上保持同步返回，调用方仍需 `await`。
