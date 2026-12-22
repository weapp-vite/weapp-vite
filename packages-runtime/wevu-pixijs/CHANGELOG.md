# @wevu/pixijs

## 0.1.1

### Patch Changes

- chore(deps): 升级兼容依赖并锁定官方编译工具链

  固定 Vite 8.4.4、Rolldown 1.5.0、tsdown 0.23.10、rolldown-plugin-dts 0.31.2 和 Vitest 5.1.2。Vite+ 升级至 1.11.0，并配套 core 8.4.4000。升级其余兼容依赖并同步模板 catalog。Rust/Oxc 更新至 0.163.0。

  保留 TypeScript 6.0.3，以满足 Volar 的 TypeScript <7 约束及现有编译器 API。已有预发行依赖继续保持原有基线，vite-tsconfig-paths 精确固定为 7.0.0-rc.3。

- chore(deps): 更新兼容依赖与脚手架默认版本，修补可兼容升级的传递依赖安全告警。

  同步 Vite、Rolldown、Vite+、Vue、语言服务、构建工具和模板 catalog，保留现有公开接口、Node 支持范围与主版本兼容边界。
  兼容 Vite 8.4.5 等待 `closeBundle` 的 watcher 生命周期，确保控制器继续接收关闭错误并完成后续事件收尾。

  chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @babel/core, @babel/generator, @babel/parser, @modelcontextprotocol/client, @modelcontextprotocol/node, @modelcontextprotocol/server, @swc/core, @tanstack/vue-query, @vitejs/plugin-vue, @vue/compiler-core, @vue/compiler-dom, @vue/language-core, @vue/reactivity, @vue/runtime-core, @vue/shared, @weapp-tailwindcss/engine, ai, get-tsconfig, lru-cache, magic-string, rolldown, shiki, tinyexec, tsdown, vite, vite-plus, vue, vue-router, vue-tsc, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- feat(pixijs): 新增跨端 2D、WebGL 3D 动画与小游戏开发包

  - Wevu 普通页面通过 `useGraphicsPage()` 管理多画布挂载、尺寸、触控、动画和释放。微信、抖音、支付宝 2D 与 Web 使用对应的页面画布；其他宿主可通过 `resolveCanvas` 提供兼容节点和布局。
  - `@wevu/pixijs/2d` 提供场景树、精灵、文字、路径、实心多边形、离屏静态层、九宫格、裁剪、合成与拾取。`@wevu/pixijs/3d` 支持盒子、平面和网格、动态纹理、透明排序、投影与拾取。没有 WebGL 的宿主也能将盒体可见面投影到 2D 场景。两者可共用图集帧、动画和像素风采样。
  - 支持 PixiJS／TexturePacker 多页图集、Aseprite 标签、裁边、旋转、锚点和逐帧时长。`meta.scale` 默认换算逻辑尺寸；要保留源像素尺寸可传 `{ resolution: 1 }`。可切换序列、定位进度、倒放或循环，用同一时钟驱动关键帧、缓动、事件和固定步长模拟。
  - 从 `@wevu/pixijs/game` 按目标具名导入微信、抖音、支付宝、百度、京东、小红书（试验）或 Web 启动函数，复用同一份玩法。已有画布统一通过第二个参数 `{ canvas }` 传入，不传裸画布。原生小游戏可省略该参数；H5 和 App WebView 需传已挂载且有尺寸的画布。
  - 玩法可按需绘制、限制帧率和像素倍率、使用安全区、处理前后台和挑战入口。按宿主能力接入多点手势、键鼠、手柄、体感、音效、触感、常亮、网络提示、本地存档和分享。
  - `startContainerGame()` 支持 weapp-container 小游戏的单画布、包内图片、触点和存档；`createFlickGesture()` 让跨端游戏按距离和时长识别任意方向的快划。
  - 图片、字体、图集、文本、JSON 和二进制素材支持组合加载，可按宿主能力选用分包、HTTPS、候选回退、进度、独立取消和缓存上限。`captureCanvas()` 支持逻辑区域裁剪与缩放；原生临时文件、浏览器 Blob 和小图预览按目标能力选择，不把预览字符串当作分享文件。

- perf(pixijs): 合并并发文本读取并在内存告警时释放图片缓存

  同一局内从相同路径或 HTTPS 地址并发调用 `loadText()` 和 `loadJson()` 时只读取一次，JSON 仍分别解析和校验。任务结束后不保留文本缓存，后续读取可获得新内容。

  微信和支付宝小游戏的内存告警会清除本局已解码的图片缓存。告警前开始的加载仍可完成和交付，但不回填缓存。场景持有的图片和纹理不受影响；需要降低画质时，玩法仍可实现 `memoryWarning()`。

- fix(pixijs): 修复跨端画布识别、游戏恢复和素材兼容问题

  - 未指定平台的 H5 页面即使加载了微信 JS-SDK，也能从 DOM 获取画布。指定平台时不切换到其他宿主。非微信入口按需打包，不再附带微信启动回退。
  - `useGraphicsPage()`、`createGraphicsPage()` 和 `startMiniGame()` 在创建页面或游戏前校验选项 `maxPixelRatio`，非正数或非有限值会立即抛出 `RangeError`。省略时默认上限仍为 `2`，也可指定正小数。小游戏的显式布局倍率仍可覆盖启动选项。
  - 保留冷启动参数与同步前后台事件的顺序，避免旧帧、异常时钟和浏览器历史恢复导致重复绘制或停帧。画布折叠后可恢复原场景；重挂载等当前回调结束再释放，单项清理失败不阻断其他资源释放。
  - 修正横向安全区、Web 内容区与缩放、抖音转屏和触点坐标；保留排队触点及仅像素倍率变化时的手势。换局时旧实例不再关闭新实例的体感输入。
  - 修复旋转裁边图集的尺寸校验、子容器裁剪拾取、图片源尺寸和 WebGL 恢复重绘。兼容旧 WebView 的离屏画布、字体与音频，正确读取抖音截图路径、支付宝本次入口和小红书前台参数。
  - 取消素材等待时释放候选图片并跳过无人等待的临时文件读取，仍保留其他调用共享的任务。处理进度回调的异步错误，保留原生下载或播放失败原因。京东和百度旧存档原样交给 `decode`，不覆盖或删除其他数据占用的键。

- Updated dependencies:
  - wevu@7.15.0
