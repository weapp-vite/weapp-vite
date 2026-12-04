# AGENTS Guidelines (packages/weapp-vite)

<!-- agents-generated: v1 -->
<!-- source: document:packages/weapp-vite/AGENTS.md; manifest-version: 1; generator-version: 1 -->

## Local Docs First

- Prefer repository-local documentation and generated package docs before relying on stale model memory or external pages.

## Local Overlay

- If `AGENTS.local.md` exists in this project or directory, read it after this file and apply its project-specific additions.
- Keep generated `AGENTS.md` files managed by the repository tooling; put user-owned custom rules in `AGENTS.local.md`.

Scope: everything under `packages/weapp-vite/`.

Use this file as an optimization layer on top of root `AGENTS.md`.

## 1. High-Value Paths

- Compiler and transform logic:
  - `src/plugins/vue/transform/*`
  - `src/plugins/vue/compiler/*`
  - `src/wxml/*`
  - `src/wxs/*`
- Runtime-facing integration assertions:
  - `test/vue/*`
  - `src/plugins/vue/transform/compileVueFile.test.ts`

## 2. Fast Test Matrix

- If touching Vue transform output semantics (`compileVueFile`, class/style runtime, props fallback):
  - `pnpm vitest run packages/weapp-vite/src/plugins/vue/transform/compileVueFile.test.ts packages/weapp-vite/test/vue/class-style-runtime.test.ts packages/weapp-vite/test/vue/sfc-integration.test.ts`
- If touching issue #300 related behavior:
  - `pnpm vitest run -c ./e2e/vitest.e2e.devtools.config.ts e2e/ide/github-issues.runtime.test.ts -t "issue #300"`
  - `pnpm vitest run -c ./e2e/vitest.e2e.ci.config.ts e2e/ci/github-issues.standard.build.test.ts -t "issue #300"`
- For broader package regression:
  - `pnpm vitest run packages/weapp-vite/test`

Run full monorepo `pnpm test` only when cross-package impact is likely or explicitly requested.

## 3. Compiler Output Invariants

- Template call expressions must compile to runtime bindings (for example `__wv_bind_*`) instead of leaving raw calls in WXML.
- Script setup expression access should preserve `__wevuProps` first and instance fallback semantics.
- Keep runtime safety guards (`try/catch`) around generated class/style and call-expression bindings where expected.
- Do not weaken existing issue regression coverage when adjusting generated code strings.

## 4. Editing Guardrails

- Prefer minimal diffs in generated-code string assertions: verify behavior intent, not fragile formatting trivia.
- 对生成代码、dist 产物、bundle wrapper 的断言，不要绑定随机 helper/import 别名、局部变量名或 hash 后缀；例如不要写死 `require_store_fwgCLl_K`、`require_src__P44BAOw`、`_sfc_main$1` 这类名字。
- 需要覆盖生成代码时，优先断言稳定语义：公开导出名、marker、字面量、相对路径、对象/调用结构、宿主 API 名；不要把编译器临时命名当作契约。
- 新增或迁移会跨 chunk / prelude / runtime / tests 共享的稳定 marker、导出名或宿主 key 时，优先放到 `@weapp-core/constants`，不要把这类常量只留在 `packages/weapp-vite` 的局部实现文件里。
- When a behavior change is intentional, update:
  - transform implementation
  - unit tests
  - related e2e (if runtime-visible)
- Keep changes local to `packages/weapp-vite` unless there is a clear interface contract change.

## 5. Mini-Program Runtime Debug Heuristics

- When a third-party request library fails in WeChat DevTools with messages like `fetch is not a function`, `URL is not a constructor`, adapter detection failure, or `instanceof` right-hand-side errors, do not stop at `globalThis` injection. Check the final emitted `common.js` and page chunks under `apps/*/dist/**` first.
- 小程序运行时不能把 `eval`、`new Function`、`Function("return this")()` 视为可用能力。只要某条兼容链路依赖这些动态执行入口，就应先当作运行时不兼容风险，而不是正常方案。
- Treat mini-program runtime compatibility as a final-bundle problem, not only a source-transform problem. `load` / `transform` can succeed while the final page wrapper still loses the injected code.
- If request globals are bundled into `common.js`, verify two separate requirements:
  - the runtime installer is actually executed in the final shared chunk
  - page/component chunks get local bindings for free variables such as `fetch`, `AbortController`, `XMLHttpRequest`, `URL`, `URLSearchParams`, `Blob`, and `FormData`
- 对依赖宿主全局对象探测的第三方库，除了检查 `globalThis` 外，还要检查最终 bundle 是否残留 `Function("return this")()`、`self || window || global` 这类分支；若存在，优先让产物命中静态可控分支，不要再追加新的动态求值兜底。
- Third-party libraries may probe environment support during module initialization, before later installer code runs. For shared chunks, prefer a two-phase strategy:
  - prepend safe placeholder bindings to avoid early `instanceof` / adapter-detection crashes
  - run the real installer and then replace those bindings with actual polyfills
- For request-globals work, inspect built output with targeted searches before changing more source:
  - `rg "__weappViteRequestGlobals" apps/<app>/dist`
  - `rg "var fetch =|var URL =|var XMLHttpRequest =" apps/<app>/dist/pages`
  - `rg "fetch is not a function|URL is not a constructor|instanceof" apps/<app>/dist/common.js`
- In DevTools e2e, distinguish infra failure from product failure:
  - websocket/bootstrap/login problems are infra
  - page snapshot errors like `fetch is not a function` mean the test already reached app code
- If DevTools e2e fails but unit tests pass, assume bundle-scope mismatch first. Inspect generated chunks before rewriting runtime code again.
- After touching `packages/weapp-vite/src/**`, always rebuild `weapp-vite` before validating apps or e2e. If downstream output looks stale or inconsistent, stale `dist` is the first suspect.
