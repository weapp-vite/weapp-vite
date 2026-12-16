# @wevu/pixijs

用于制作小游戏和交互图形的独立库。玩法代码对接画布、输入、帧循环和素材服务；启动入口连接小游戏原生宿主或 H5。场景组织参考 [PixiJS](https://pixijs.com/8.x/examples)，不是 PixiJS 的移植或 API 兼容层。

先按宿主选启动入口，再用 `/2d` 或 `/3d` 编写玩法。Wevu 普通小程序页面可单独用 `useGraphicsPage()` 管理动画画布，不等于部署原生小游戏。

| 入口 | 常用 API |
| --- | --- |
| `@wevu/pixijs` | `useGraphicsPage()`：在同步 `setup` 中挂载画布，不用手动传入生命周期钩子 |
| `@wevu/pixijs/2d` | `createRenderer2D`：用 `stage.rect()`、`stage.sprite()`、`stage.group()` 组成场景，用 `hitTest()` 拾取 |
| `@wevu/pixijs/3d` | `createScene3D`：用 `scene.box()` 添加立体对象，通过 `pick()` 拾取或用 `project()` 放置屏幕标记 |
| `@wevu/pixijs/game` | 按宿主命名导入：微信 `startMiniGame`、抖音 `startDouyinGame`、支付宝 `startAlipayGame`、百度 `startBaiduGame`、京东 `startJdGame`、小红书试验入口 `startXiaohongshuGame`、H5 或 App WebView `startWebGame` |

## 同一份玩法，换一个入口

编写 `createGame(canvas, context)`，返回 `resize(viewport)`、`frame(seconds)`，按需实现触屏 `input(kind, x, y, pointerId)`、实体键盘 `keyInput(kind, event)` 和 `dispose()`。逻辑坐标不乘 DPR；素材用 `context.loadImage`、`context.loadJson` 和 `context.loadFont`，小型本地存档用 [`context.createSave`](#跨端小型本地存档)。不要在玩法文件里直接访问 `wx` 或 `document`。

所有启动函数都从 `@wevu/pixijs/game` 命名导入。每个目标的入口只导入自己用到的函数，交给构建器按 ESM 的命名导入裁剪其他宿主适配；不要在同一个入口导入全部启动函数再在运行时选平台。小游戏项目导入构建后的 `game.js`，例如[微信小游戏的模块化规则](https://developers.weixin.qq.com/minigame/dev/guide/base-ability/module.html)不支持直接从 `node_modules` 引入。见[七个入口的产物检查](../../apps/wevu-graphics-games/README.md#检查各宿主的入口包)。

```ts
// 微信小游戏的 game.js 入口
import { startMiniGame } from '@wevu/pixijs/game'
import { createGame } from './game'

startMiniGame(createGame)
```

```ts
// H5：HTML 提供 <canvas id="game">，并用 CSS 设置实际宽高。
import { startWebGame } from '@wevu/pixijs/game'
import { createGame } from './game'

const stop = startWebGame(createGame, { canvas: document.querySelector<HTMLCanvasElement>('#game')! })
// 所在页面或组件卸载时调用 stop()。
```

七个入口都把已创建的画布放在第二个参数的 `{ canvas }`，不传裸画布或选择器。原生小游戏可以省略选项，由宿主创建上屏画布；已有上屏画布时传入它，不再申请另一块画布。H5 和 App WebView 必须提供页面中的 `HTMLCanvasElement`。

H5 画布应已挂载、有非零 CSS 内容宽高，并设置 `touch-action: none`。库处理鼠标／触屏坐标、画布像素比、尺寸变化和文档前后台；不会创建屏幕 Canvas、改动页面布局或接管 App 外壳。素材路径相对于页面 URL 解析；部署时让文件随页面同源，或配置服务器 CORS。小游戏分包、原生转发、截图临时文件等宿主能力不是 H5 或 App WebView 契约。

已启动的画布如果被 `display: none` 收起或布局宽高变为零，库会暂停本局帧循环和音效、取消当前输入。画布恢复尺寸且页面在前台后继续，不销毁场景；只收起和展开画布不会重新应用挑战链接。启动时仍需提供非零尺寸。仅透明、滚出视口或用 CSS 变换缩小的画布不算收起。

画布有 CSS 边框或内边距时，`resize(viewport)` 和输入都以绘制内容区为准，支持 `content-box` 与 `border-box`。边框和内边距不触发游戏的按下或滚轮；从内容区开始的拖动仍可移出并正常松手。宿主用 CSS 平移或按轴正向缩放时，只改变显示尺寸，不改变玩法逻辑宽高、DPR、鼠标原始移动量或滚轮增量。画布或祖先的旋转、翻转、倾斜及透视不在此坐标契约内。

若运行中只移动内边距的位置、内容宽高不变，例如左右内边距互换，可在更新 CSS 后调用 `context.invalidateLayout()` 重新测量输入原点。

全屏 H5 或 App WebView 可在页面的 `<meta name="viewport">` 加上 [`viewport-fit=cover`](https://webkit.org/blog/7929/designing-websites-for-iphone-x/)。库读取画布所属文档的 CSS 安全区，把与画布重叠的部分交给 `resize(viewport)` 的 `topInset`、`bottomInset`、`leftInset` 和 `rightInset`。玩法与原生小游戏共用布局回调；已经由页面或 App 外壳让出的空间不会重复扣除。安全区不会改变画布尺寸、像素倍率或触点原点。未启用铺满屏幕或浏览器没有给出安全区时，不额外留白。

宿主或容器没有通知布局变化时，在新尺寸可读取后调用 `context.invalidateLayout()`。类似 [PixiJS 的 `queueResize()`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/app/ResizePlugin.ts)，同一帧内的请求合并，复用游戏自己的帧调度；在绘制前重新测量，只有布局确实变化才调用 `resize(viewport)`。小游戏和 H5／App WebView 使用同一个方法。它不改变窗口大小或方向、不启动轮询；后台不请求帧，恢复时用最新布局。只需重绘而不重新测量时，用 `context.invalidate()`。

微信折叠屏（基础库 3.18.0 起）收到 [`wx.onFoldStateChange`](https://developers.weixin.qq.com/minigame/dev/api/base/system/wx.onFoldStateChange.html) 后也走这条合帧路径。折叠事件只标记布局待更新；下一前台帧重新读取窗口与安全区，不用折叠状态推测尺寸。业务仍只实现 `resize(viewport)`。宿主缺少任一注册或解绑接口时不主动监听；停局只移除本局监听，不影响应用自己的回调。

原生小游戏报告的 `safeArea.left/right` 在可确认时也通过 `resize(viewport)` 提供为 `leftInset/rightInset`：窗口须横向占满屏幕，且安全区域落在宿主报告的屏幕内。窗口较窄、缺少屏幕信息、或竖屏坐标越出当前横屏时，不猜测窗口的横向偏移；仍可通过 `layout` 单独覆盖任一边。H5／App WebView 仍从所处文档获取安全区。

用 `getViewportContent(viewport)` 计算安全区内的 `{ x, y, width, height }`。小游戏从 `@wevu/pixijs/game` 导入，在 `resize(viewport)` 中调用；普通页面从 `@wevu/pixijs` 导入，可直接传布局回调的 `size`（没有留白时得到整个画布），也可提供自己测得的逻辑留白。第二个参数可复用已有矩形。留白耗尽某一轴时该轴尺寸为 `0`；不缩小画布，不改变 DPR，也不平移输入坐标。

与 [PixiJS `ResizePlugin`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/app/ResizePlugin.ts) 一样，先确定实际画布尺寸，再布局场景。这里仅使用已经由[微信](https://developers.weixin.qq.com/minigame/dev/api/base/system/wx.getWindowInfo.html)、[抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/foundation/system/system-information/tt-get-system-info-sync)、[支付宝](https://opendocs.alipay.com/mini-game/6cc95671_my.getWindowInfo)、[小红书](https://miniapp.xiaohongshu.com/doc/DC991559)或 WebView 适配层归一化的留白，不新增 SDK 调用。[《火把地牢》](../../apps/wevu-graphics-games/src/games/dungeon.ts)在内容区对齐棋盘，[《弯道冲线》](../../apps/wevu-graphics-games/src/games/kart.ts)只在内容区内开始触控，已经按住的拖动仍可移出并正常结束。

H5 和 App WebView 的挑战链接也使用 `enter(entry, reason)`：例如打开《浮阶谜径》的 `index.html?bridge=2`，`enter(entry, 'start')` 会在首帧前收到 `entry.query.bridge === '2'`。读取的是画布所属文档 URL 的查询参数；值保持字符串，同名参数取最后一个，不读取 `#` 后的片段，也不伪造原生场景值。仍在后台初始化时不会请求首帧，直到文档可见。

普通回到页面不会重放入口。URL 查询改变后，下一次回到前台才会向 `resume` 交付新的入口；清空查询时收到不含 `query` 的入口。仅改变键顺序或等价的 URL 编码，不算新的挑战。页面可见时修改地址不会立即重开游戏。App 如何打开该 URL 由 WebView 容器决定，库不注册系统深链或接管路由。

### 暂停时保存进度

在游戏对象上实现 `suspend()`，就能在宿主暂停本局时同步存档或暂停自管资源，不用在玩法里分别注册 [微信 `wx.onHide`](https://developers.weixin.qq.com/minigame/dev/api/base/app/life-cycle/wx.onHide.html)、其他小游戏的后台事件或浏览器事件。H5／App WebView 收起画布、文档隐藏或收到 [`pagehide`](https://developer.mozilla.org/en-US/docs/Web/API/Window/pagehide_event) 时按同一规则暂停。从历史缓存恢复时，收到 `pageshow`、文档可见且画布可绘制后才恢复；同时收到 `visibilitychange` 不会重复通知玩法。

库先取消待绘制的帧、释放音效、停止向玩法派发加速度采样并取消仍按住的输入，然后调用一次 `suspend()`。如果启动时宿主已在后台，顺序为 `enter(..., 'start')`、`suspend()`，不绘制首帧；恢复仍通过 `enter(..., 'resume')`。`stop()` 清理时调用 `dispose()`，不会再发送暂停通知。`suspend()` 不等待异步任务，也不会替玩法自动存档；小型进度可直接用 [`createSave()`](#跨端小型本地存档) 写入。

若一个触摸批次或一组按键取消中同步发生前后台切换，库会等该批输入完成，再通知仍在后台的玩法。如果输入回调中途抛错，库保留原异常，不用半清理的状态触发存档。

### 前台屏幕常亮

体感或很少触屏的玩法可在 `createGame()` 的返回值设置 `keepScreenOn: true`。默认不申请。库在前台申请常亮，隐藏画布、切到后台或停局时释放本局请求，回前台再申请。宿主不支持或拒绝时仍正常运行，不循环重试或改动系统设置。

接入[微信](https://developers.weixin.qq.com/minigame/dev/api/device/screen/wx.setKeepScreenOn.html)、[抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/device/screen-intensity/tt-set-keep-screen-on)、[支付宝](https://opendocs.alipay.com/mini-game/08ung3?pathHash=6864c6e0)和支持 [Screen Wake Lock](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API) 的 H5／App WebView（需要安全上下文并受宿主权限限制）。支付宝文档要求基础库 2.1.15、客户端 10.1.8 或更高，适用主体为企业。同一原生 SDK 的多局游戏共享常亮开关，最后一局离开前台才关闭。若项目已直接管理原生常亮开关，请不要同时启用此字段；原生接口无法读取或恢复外部设置。其他小游戏宿主不会猜测同名接口。

### 查询与监听网络状态

在游戏对象上实现 `networkChange(online)`，就能用同一份玩法显示离线提示。接入 [微信](https://developers.weixin.qq.com/minigame/dev/api/device/network/wx.onNetworkStatusChange.html)、[抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/device/network/tt-on-network-status-change)、[支付宝](https://opendocs.alipay.com/mini-game/08ung1?pathHash=32a4f746)小游戏和 H5／App WebView 的浏览器 [`online` / `offline`](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/onLine) 事件。只有宿主同时支持注册和解绑时才监听；停局只移除本局监听。百度、京东、小红书不绑定未确认的接口。

进入关卡或手动刷新时，可 `await context.getNetworkStatus()` 读取一次状态。`true` 表示宿主报告有连接，`false` 表示明确离线，`undefined` 表示未知、不支持、查询失败或停局。只在结果为 `false` 时显示离线提示；这不是服务器探活。支持 [微信 `wx.getNetworkType`](https://developers.weixin.qq.com/minigame/dev/api/device/network/wx.getNetworkType.html)、[抖音 `tt.getNetworkType`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/device/network/tt-get-network-type)、[支付宝 `my.getNetworkType`](https://opendoc.alipay.com/mini-game/08ujw5?pathHash=613f1df1) 和 H5／App WebView 的 `navigator.onLine`。百度、京东、小红书的既有入口不会猜测查询接口。

同一局的并发查询合并，完成后不缓存。查询不会触发 `networkChange` 或自动重绘；如果玩法同时监听网络变化，应以更新的事件为准，不要用较早发出的查询覆盖它。

库不主动查询初始状态。前后台均可按宿主通知收到变化，连续相同的布尔状态只通知一次；Wi‑Fi 切到移动网络若仍保持连接，不单独通知。库不会探测、发起重试或暂停游戏；具体请求成败仍以请求结果为准。

### 支持状态

目标六端沿用 weapp-vite 的小程序平台清单。普通小程序的页面 API 不作为独立小游戏接入证据。

| 目标 | 当前入口或接入依据 | 验收范围 |
| --- | --- | --- |
| 微信小游戏 | `startMiniGame`、[原生 Canvas](https://developers.weixin.qq.com/minigame/dev/api/render/canvas/wx.createCanvas.html)：首个画布是屏幕，后续画布离屏 | [微信开发者工具验收](../../apps/wevu-graphics-games/README.md#微信开发者工具验收)：《浮阶谜径》3D 通关和重开；《火把地牢》2D 通关和重开，另测缺图时的矢量火焰与走格；手机真机未验 |
| H5 | `startWebGame`、浏览器 `HTMLCanvasElement` 和 Pointer Events | 《火把地牢》在 Chromium 验证鼠标、触屏、重开和缩放；《浮阶谜径》验证挑战链接和回前台 |
| App | [iOS 与 Android 离线示例](../../apps/wevu-graphics-games/README.md#验收-app-webview)使用同一份 H5 产物和 `startWebGame`，由 WebView 读取包内资源 | `test:app` 从源码重建后串行验收两端，覆盖离线素材、前后台、通关重开和结束 App 进程后恢复最高分；手机真机未验 |
| 抖音小游戏 | `startDouyinGame`、[原生画布与首帧](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/dev-guide/newbie-tutorial)、[窗口尺寸](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/foundation/system/system-information/tt-get-system-info-sync) | 《火把地牢》有抖音构建产物；Chromium 以 `tt` 形态回归，抖音 IDE 和手机未验 |
| 支付宝小游戏 | `startAlipayGame`、[原生 Canvas](https://opendocs.alipay.com/mini-game/091o6p?pathHash=14a5404f)、[原生触摸](https://opendocs.alipay.com/mini-game/08urvd?pathHash=f1a08050)；不套用支付宝普通小程序或微信小游戏配置 | 《火把地牢》有支付宝构建产物；Chromium 以 `my` 形态回归，支付宝 IDE 和手机未验 |
| 小红书小游戏 | `startXiaohongshuGame`，按官方文档适配 `xhs`；[小游戏官方概述](https://miniapp.xiaohongshu.com/doc/DC102989)仍写明暂不支持接入 | 《火把地牢》《浮阶谜径》已有构建产物，通过 Chromium 的 `xhs` 模拟，未验证小红书 IDE、客户端或发布 |
| 京东小游戏 | `startJdGame`、[原生画布](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/2992)和[小游戏工程](https://mp-docs.jd.com/doc/minigame/gamdedev/gameguide/3232) | 有《火把地牢》《榫卯营造》《弯道冲线》产物；仓库的 `test:jd` 和 `test:jd-roof` 只在 Chromium 模拟验收前两个，京东 IDE 和手机未验 |
| 百度小游戏 | `startBaiduGame`、[官方小游戏工程](https://smartprogram.baidu.com/docs/game/tutorials/howto/dev/)和[原生 Canvas](https://smartprogram.baidu.com/docs/game/api/render/createCanvas/) | 《火把地牢》《浮阶谜径》有百度构建产物；Chromium 以 `swan` 形态回归，百度 IDE 和手机未验 |

适配层借鉴 [PixiJS `DOMAdapter`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/environment/adapter.ts) 将环境操作集中，以及 [PixiJS `Application`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/app/Application.ts) 用单一入口组织生命周期。不同的是，每局游戏持有自己的宿主，不用 `set()` 更换全局环境，也不把浏览器 DOM、渲染后端或微信原生能力强制加给所有端。

事件层也借鉴 PixiJS [EventSystem](https://github.com/pixijs/pixijs/blob/v8.16.0/src/events/EventSystem.ts) 的做法：统一触点和坐标，再由同一场景做命中判断。不在玩法里绑定平台事件，也不引入 DOM 冒泡、全局 ticker 或平台同名 API 的兜底代理。

素材层借鉴 PixiJS [Loader](https://github.com/pixijs/pixijs/blob/v8.16.0/src/assets/loader/Loader.ts) 的加载 Promise 去重：玩法使用 `loadImage`、`loadJson` 等具体动作，不配置平台 URL 重写、全局加载器或解析器。图像缓存由游戏实例持有；失败不会变成缓存成功。

## 在 weapp-container 中使用

从 `@wevu/pixijs/game` 导入 `startContainerGame(createGame)`，也可传第二个参数 `{ canvas }`。容器只有一张屏幕画布时，`createOffscreenCanvas()` 返回 `undefined`。同步存档、按键和内存警告按宿主能力启用。

容器的同步文件系统不一定能读取清单中的图片。用 Vite 的 `?inline` 导入 PNG 后，将生成的地址传给 `startContainerGame(createGame, { imageSources: { 'assets/fleet.png': fleetUrl } })`。玩法仍按 `context.loadImage('assets/fleet.png')` 加载，清理缓存也使用原路径。未映射的路径原样交给宿主。

触点自动从 `game.event` 的 `x/y` 和 `timestampMs` 转为逻辑坐标和 `timeStamp`。需要任意方向的快划时，使用 `createFlickGesture({ threshold: 36, maxDurationMs: 250, onFlick(dx, dy, pointerId) { … } })` 作为 `input`，回调得到净位移而不是四方向枚举。取消、过慢或移回原点的手势不会触发；换场景时调用 `reset()`。

## 在抖音小游戏中使用

```ts
import { startDouyinGame } from '@wevu/pixijs/game'
import { createGame } from './game'

startDouyinGame(createGame)
```

入口复用窗口逻辑像素、`tt.onTouch*`、前后台和原生帧调度。宿主第一个 Canvas 上屏；如果项目已创建上屏画布，用 `startDouyinGame(createGame, { canvas })`，不要再获取一张当作屏幕。停止上一轮再复用原画布。返回的停止函数解除当前实例的监听。

基础库 3.66.0 起，支持[转屏监听](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/device/orientation/on-device-orientation-change)且可移除监听的宿主，在转屏后会按实际窗口尺寸更新同一个 `resize(viewport)`。库不主动转屏，也不把方向值当作尺寸。较旧或不支持监听的宿主仍可在新尺寸可读取后调用 `context.invalidateLayout()`。

冷启动和回前台的 `enter` 可读取 `query` 和可用的 `referrerInfo`；抖音 `scene` 是字符串，不强转成微信的数字场景值。需要平台专属字段时留在入口层处理。

参考 [PixiJS `EventSystem`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/events/EventSystem.ts) 在拾取前统一坐标：`startDouyinGame` 优先使用完整的 `clientX/clientY`，也支持官方 [Touch](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/foundation/system/click-event/touch) 的 `screenX/screenY`。窗口全屏，或横向占满屏幕且宿主给出有效 `screenTop` 时，库把屏幕坐标换成窗口坐标，再应用游戏布局缩放。原点不明时不猜测安全区偏移，也不乘 DPR；玩法仍收到相同的逻辑坐标。

图片用 `tt.createImage`，字体用 `tt.loadFont`；文本和二进制从抖音[文件管理器](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/file/file-system-manager/file-system-manager-read-file)读取，包内路径按项目根解析，读取失败的 `Error` 保留文件路径和宿主原因。`loadBytes` 读完整文件后才按需切片，因为公开的 `readFile` 契约没有读取区间选项。支持[原生下载](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/network/download/tt-download-file)和[原生分包加载](#按需加载小游戏分包)，不接管分享和音频。如何构建导入见[小游戏示例](../../apps/wevu-graphics-games/README.md)。

## 在支付宝小游戏中使用

```ts
import { startAlipayGame } from '@wevu/pixijs/game'
import { createGame } from './game'

startAlipayGame(createGame)
```

如果项目已创建上屏画布，传入 `startAlipayGame(createGame, { canvas })`；返回的函数用于停止并解除当前游戏的监听。支付宝的 [`my.onTouchEnd`](https://opendocs.alipay.com/mini-game/08ux41?pathHash=3a6b61f2) 返回还在屏幕上的触点，入口根据触点 ID 计算变化，抬起和取消使用最后已知位置。玩法不用自行维护触点，也不依赖模拟的 `wx`。

窗口与安全区优先读取 [`my.getWindowInfo`](https://opendocs.alipay.com/mini-game/6cc95671_my.getWindowInfo?pathHash=c369f8d3)，旧宿主沿用 `my.getSystemInfoSync`。触点坐标会按窗口原点换算成游戏坐标。

`enter(entry, 'start')` 优先读取[本次进入参数](https://opendocs.alipay.com/mini-game/1fcb94b4_my.getEnterOptionsSync)（官方标注为企业主体、基础库 2.1.15 起）；没有此接口的宿主继续读取[冷启动参数](https://opendocs.alipay.com/mini-game/093j2b)。本次进入没有 `query` 时不会重放冷启动参数。

已有实例回前台时，`enter(entry, 'resume')` 接收本次前台事件的参数。两者都保留 `query` 和 `referrerInfo`，不把支付宝字符串 `scene` 当作微信数字场景。

素材继续用 `assets/...`，按小游戏包根目录解析。图片和字体走 `my.createImage`、`my.loadFont`；使用[文件管理器](https://opendocs.alipay.com/mini-game/08urvh?pathHash=b00166fe)读取包内文本或二进制时，用项目根目录的 `mini.project.json` 的 `include` 声明素材路径。原生字节区间读取要求支付宝 10.5.16 或更新版本。可以用 `downloadAsset()` 下载远程素材，也可[按需加载分包](#按需加载小游戏分包)；入口不接管分享或音频。构建与导入见[小游戏示例](../../apps/wevu-graphics-games/README.md)。

## 在百度小游戏中使用

```ts
import { startBaiduGame } from '@wevu/pixijs/game'
import { createGame } from './game'

startBaiduGame(createGame)
```

已有上屏画布时传入 `startBaiduGame(createGame, { canvas })`，返回的函数可停止游戏并解除当前实例的监听。入口使用 `swan.getSystemInfoSync`、[全局帧调度](https://smartprogram.baidu.com/docs/game/api/render/framerate/)和[原生触点](https://smartprogram.baidu.com/docs/game/api/system/touchEvents/)；百度直接提供 `changedTouches` 和容器内坐标，`timestamp` 被统一为玩法的 `timeStamp`。冷启动和回前台保留数字 `scene`；回前台的百度 `appKey` 不冒充 `referrerInfo.appId`。

图片和字体用 `swan.createImage`、`swan.loadFont`，包内文件使用[项目根目录路径](https://smartprogram.baidu.com/docs/game/tutorials/file_system/index/)（如 `assets/torch.json`）。百度与抖音的文件接口都不接受区间参数：`loadBytes` 仅在请求子区间时切片。支持[短音效](#跨端短音效)、[原生分包加载](#按需加载小游戏分包)和[原生菜单转发](#原生菜单转发)。构建与 IDE 导入见[小游戏示例](../../apps/wevu-graphics-games/README.md)。

## 在京东小游戏中使用

```ts
import { startJdGame } from '@wevu/pixijs/game'
import { createGame } from './game'

startJdGame(createGame)
```

首次调用 [`jd.createCanvas()`](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/2992) 创建上屏画布，其余画布离屏。如果项目已创建上屏画布，传入 `startJdGame(createGame, { canvas })`；返回的停止函数只解除本局监听。入口使用[原生触点](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/3014)和[前后台事件](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/3202)，窗口信息优先取自 [`jd.getWindowInfo()`](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/2988)。官方基础 API 要求京东 App 13.2.0 起；[窗口变化事件](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/3209)从 15.7.0 起支持，且只在半屏模式触发。

用 `loadImage()` 加载图片，`loadJson()` 读取 UTF-8 JSON，`loadBytes()` 用[文件管理器](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/3213)原生读取字节区间。支持远程下载、[分包素材](#按需加载小游戏分包)和[原生菜单转发](#原生菜单转发)。小型存档和短音效继续用 `createSave()`、`playSound()`；当前入口不接管字体。构建见[小游戏示例](../../apps/wevu-graphics-games/README.md)；京东真机预览须使用独立的小游戏 AppID 和[上传密钥](https://mp-docs.jd.com/doc/minigame/gamdedev/gamedevtools/3036#heading-1)。

## 在已有的小红书小游戏工程中试用

```ts
import { startXiaohongshuGame } from '@wevu/pixijs/game'
import { createGame } from './game'

const stop = startXiaohongshuGame(createGame)
```

入口使用小游戏的 [`xhs.createCanvas()`](https://miniapp.xiaohongshu.com/doc/DC587000)、[触点事件](https://miniapp.xiaohongshu.com/doc/DC025551)和 [前后台事件](https://miniapp.xiaohongshu.com/doc/DC095600)。项目已经创建上屏画布时，传入 `startXiaohongshuGame(createGame, { canvas })`；停局只移除本局绑定的监听。`enter()` 在启动和回前台时都保留 `path`、`query` 和数字 `scene`；字符串场景不透传，也不转换成数字。包内图片用 `loadImage('assets/icon.png')`，路径相对[游戏包根目录](https://miniapp.xiaohongshu.com/doc/DC553443)，不是模块目录。

入口接入窗口、画布、图片、触控、前后台、入口参数、[原生菜单转发](#原生菜单转发)、[普通分包](#按需加载小游戏分包)、[触感反馈](#跨端触感反馈)、[短音效](#跨端短音效)和[存档读写](#跨端小型本地存档)。远程图片沿用 `loadImage({ url })`；用 `downloadAsset(url)` 可取得宿主返回的路径。不接入文件读取，也不把普通小程序当作小游戏。构建、模拟命令和权限说明见[小游戏示例](../../apps/wevu-graphics-games/README.md#小红书小游戏构建与模拟)。

小型图集可将 JSON 随玩法打包，再用 `createSpriteAtlas(await context.loadImage('assets/torch.png'), atlasData)` 装配。这样不依赖宿主读取文本文件。《火把地牢》在六个小游戏、H5 和 App WebView 都用同一套写法，只有启动入口不同。

## 在 Wevu 页面中使用

在模板中声明 `<canvas id="scene-2d" type="2d" />`，用 CSS 设置展开时的宽高。只有目标宿主支持 WebGL 时才声明 `<canvas id="scene-3d" type="webgl" />` 并注册下方 3D 场景。在同步 setup 中注册：

```ts
import { useGraphicsPage } from '@wevu/pixijs'
import { createRenderer2D } from '@wevu/pixijs/2d'
import { createScene3D } from '@wevu/pixijs/3d'

const graphics = useGraphicsPage()
graphics.mount('#scene-2d', createRenderer2D, ({ stage }) => {
  const card = stage.rect({ width: 80, height: 48, color: '#4655cc' })
  return ({ width, height }) => {
    card.x = (width - card.width) / 2
    card.y = (height - card.height) / 2
  }
})

// 仅在确认提供 WebGL 的宿主上注册。
const space = graphics.mount('#scene-3d', createScene3D, (scene) => {
  const cube = scene.box({ color: 0xFFB350, rotation: [0.3, 0, 0] })
  return {
    dispose: graphics.animate(600, (progress) => {
      cube.rotation[1] = progress * Math.PI / 2
    }),
  }
})
```

| 运行环境 | 普通页面使用的 Canvas API |
| --- | --- |
| 微信小程序 | [节点式 Canvas](https://developers.weixin.qq.com/miniprogram/dev/framework/ability/canvas)：`wx.createSelectorQuery().select(...).fields({ node, size, rect })`，支持 Canvas 2D 和 WebGL。 |
| 抖音小程序 | [Canvas v2](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/component/canvas/canvas)：`tt` 的 [`fields`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/api/ttml/nodesref/nodesref-filelds) 读取节点和布局，基础库 1.78.0 起有 Canvas 2D 和 WebGL。 |
| 支付宝小程序 | [`my` 的节点查询](https://opendocs.alipay.com/mini/api/021zn2)从 `exec` 的结果读取 Canvas 和布局，使用[新版 Canvas 2D](https://opendocs.alipay.com/mini/01vzqv)；不把小游戏的 WebGL 能力当作普通页面能力。 |
| H5／App WebView | Weapp-vite Web 运行时提供 DOM Canvas。作为独立浏览器游戏运行时，用 `startWebGame`。 |
| 小红书、百度、京东普通小程序 | 不把旧式 `createCanvasContext()` 和 `draw()` 当作同步渲染器，也不借用小游戏 SDK。若目标环境确实提供兼容画布，可传 `useGraphicsPage({ resolveCanvas })`。 |

`resolveCanvas(selector)` 返回 `{ node, width, height, pixelRatio, left?, top? }`，也可返回 Promise。尺寸和可选原点是逻辑像素，`node` 必须是真正支持目标上下文的画布，不是已创建的绘图上下文。把宿主差异留在这个回调；场景、动画和拾取代码仍用同一套 `mount()`。传入它时不再读取默认宿主或 `query`。

可从仓库的[粒子实验台](../../apps/wevu-graphics-particles)入手：先运行 `pnpm --filter @wevu/pixijs build`，再对 `wevu-graphics-particles` 运行 `build`、`build:tt`、`build:alipay` 或 `build:web`。抖音开发者工具请导入 `dist/tt`，不要使用指向微信产物的项目配置。支付宝普通页面只挂载 2D 画布；微信、抖音和 H5 的示例也提供 3D 效果。

页面画布的像素倍率上限默认为 `2`，可通过 `useGraphicsPage({ maxPixelRatio: 1.5 })` 调整。上限须为正有限数，否则创建页面时会抛出 `RangeError`。设备像素比低于上限时不会被放大。

页面隐藏时暂停动画，显示时恢复并重新测量，卸载时释放资源。`graphics.animate(毫秒, progress => …)` 播放一次，`graphics.loop(周期毫秒, progress => …)` 持续循环，两者共用一个页面时钟，均返回停止函数。宿主提供标准 `performance.now()` 时，系统时间调整不会改变动画进度；其他宿主沿用 `Date.now()`。`graphics.update(() => …)` 只更新一帧，不保持空闲循环。`mount` 的第四个参数可单独处理当前画布的加载错误。

页面和小游戏共用 `createSpriteAnimation(spriteOrPlane, frames, { ticker: assets })`，再调用 `play()`。页面的 `assets` 来自 `mount()` 的第二个回调参数，小游戏则用启动回调里的 `context`。页面场景在折叠或切后台时暂停，恢复首帧从 `0` 秒步进，换画布或卸载自动解绑。若只移除精灵或贴片而保留场景，仍应调用 `pause()`。

自定义步进可用 `assets.onFrame(seconds => …)`，返回 `false` 或调用返回的取消函数结束。需要同时控制多块画布时，仍用页面级 `graphics.onFrame()` 或 `graphics.invalidate()`。场景订阅和页面的 `animate()`、`loop()` 共用同一个帧调度，不调用某一张原生 Canvas 的 `requestAnimationFrame()`。

`mount()` 的 setup 回调第二个参数是当前画布的 `assets`。可按与小游戏 `context.loadImage()` 相同的字符串／候选列表写法加载图片，不需要直接访问宿主 SDK：

```ts
graphics.mount('#scene-2d', createRenderer2D, ({ stage }, assets) => {
  void assets.loadImage(['assets/torch.webp', 'assets/torch.png']).then((image) => {
    if (assets.active) {
      stage.sprite(image)
      assets.invalidate()
    }
  }).catch((error) => {
    if (assets.active) {
      console.error(error)
    }
  })
})
```

同一张已解码图片可以交给 2D 精灵或当前画布对应的 3D 贴片，例如 `scene.plane({ texture: image })`。同一场景中的重复路径共享解码结果，不跨画布缓存；替换画布或卸载页面会清理缓存并拒绝尚未完成的等待。页面隐藏不释放素材。

微信、[抖音（基础库 1.87.0 起）](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/api/canvas/v2/Canvas/Canvas.createImage)和[支付宝](https://opendocs.alipay.com/mini/api/createimage)普通页面使用 Canvas 节点的 `createImage()`，H5／App WebView 使用画布所属文档解码。路径原样传给宿主。H5／App WebView 使用匿名 CORS 加载跨域图片，服务器须允许该页面来源，才能用作 WebGL 贴图；不允许时会继续尝试下一个候选。`useGraphicsPage({ loadImage(canvas, source) { … } })` 可提供自定义解码器，仍复用场景缓存。该接口不把小红书、百度或京东的旧式绘图上下文转换为 Canvas 节点，也不代替小游戏的下载接口。

普通页面也可直接把场景的 `assets` 交给 `loadSpriteAtlas()`，不用自己请求 JSON、解析 `meta.image` 或处理候选回退：

```ts
import { createRenderer2D, createSpriteAnimation, loadSpriteAtlas } from '@wevu/pixijs/2d'

graphics.mount('#scene-2d', createRenderer2D, ({ stage }, assets) => {
  void loadSpriteAtlas(['assets/torch.webp.json', 'assets/torch.json'], assets).then((atlas) => {
    if (assets.active) {
      const sprite = stage.sprite(atlas.image)
      createSpriteAnimation(sprite, atlas.animation('step'), { ticker: assets }).play()
    }
  }).catch((error) => {
    if (assets.active) {
      console.error(error)
    }
  })
})
```

改用 `createScene3D` 并创建 `scene.plane({ texture: atlas.image })`，即可给 3D 贴片播放同一组帧。已在构建时导入 JSON 的项目也可以用 `createSpriteAtlas(image, atlasData)`，不做运行时文件请求。

替换或卸载场景会停止整套图集的加载，即使图集正在等待调用方提供的图片 Promise，也不会把旧图集交给新场景。这不会中止由业务自行启动的图片请求。

`assets.loadJson(path[, decode][, { signal }])` 也可读取关卡等 JSON；并发调用共享文本读取，各自解析和取消。场景替换或卸载会拒绝该场景的等待，不再读取旧图集的图片。微信、[抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/api/file/file-system-manager/file-system-manager-read-file)和[支付宝](https://opendocs.alipay.com/mini/05mied)普通页面使用宿主 `getFileSystemManager().readFile({ encoding: 'utf8' })`，路径从包根写起，具体文件仍须随产物打包且宿主允许读取。H5／App WebView 通过画布所属文档的 `fetch` 读取，相对路径以该文档为准；跨源须配置 CORS。自定义 Canvas、私有 WebView 协议、或宿主不提供包内读取时，可传 `useGraphicsPage({ readAssetText })`，由应用决定文本来源。普通页面只接受字符串路径；小游戏的 `{ url }` 下载入口不变。

页面的 `assets.loadBundle()` 和小游戏的 `context.loadBundle()` 可用同一组带名称的加载器。图集、关卡数据和贴图在一个组合内并行加载，全部成功才返回对应键的结果；可用 `onProgress({ loaded, total })` 按已完成项数更新 UI。

```ts
const { actors, level } = await assets.loadBundle({
  actors: () => loadSpriteAtlas('assets/actors.json', assets),
  level: () => assets.loadJson('assets/level.json'),
}, {
  onProgress: ({ loaded, total }) => showProgress(loaded / total),
})
```

组合参考 [PixiJS `Assets.loadBundle()`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/assets/Assets.ts)，但不需要全局资源表。`signal` 仅结束本次等待和进度，不取消其他组合共享的图片或文件读取。切后台保留正在加载的资源；替换画布、卸载页面或结束游戏会拒绝旧组合。`subpackage` 和 `onPackageProgress` 只属于小游戏入口，普通页面仍使用该 Canvas 的图片解码和宿主文件 API。

如果画布节点仍在，但测得宽或高为零，`mount` 会暂缓创建，或暂停该画布的绘制和 `point(event)`，不会销毁已创建的场景。下次测到非零尺寸就继续，其他画布不受影响。页面显示或窗口尺寸变化时会自动测量；如果只切换了页面内的标签页等局部布局，可在布局更新后调用 `graphics.refresh()`。选择器找不到节点仍会报告加载错误。

如果 `v-if`、列表 `key` 等操作实际替换了同一选择器对应的 Canvas 节点，等布局提交（例如 `await nextTick()`），再调用 `space.remount()`。它先清理旧场景，再为新节点执行工厂和 setup，不修改页面模板。setup 可继续返回布局函数，也可返回 `{ layout, dispose }`，用 `dispose` 取消属于该场景的动画、订阅或其他资源。普通窗口变化和保留同一节点的折叠仍用原有测量，不会重建场景。

将 `mount` 返回的 `point(event)` 用于 `@touchend`，即可把触点交给 `stage.hitTest(x, y)` 或 `scene.pick(x, y)`。坐标都是画布逻辑像素，不乘像素比。2D 拾取按形状边界和绘制顺序，不逐像素测试图片透明度；3D 拾取只检查场景创建的可见盒子，返回射线上最近的一个。节点和网格应保留原始对象，不要放进响应式代理。

需要完整手势时，使用 `surface.bindTouch({ input, touchInput, multiTouch })`。`input` 逐指接收逻辑坐标、ID 和位移，`touchInput` 一次接收整批触点；签名与小游戏相同，可直接复用 `createDragGesture()` 或 `createPinchGesture()`。默认跟踪首指；双指手势传 `multiTouch: true`。参考 [PixiJS EventSystem](https://github.com/pixijs/pixijs/blob/v8.16.0/src/events/EventSystem.ts)，但这里由应用显式绑定宿主事件，不在 Canvas 上添加 DOM 监听器。

```ts
import { createPinchGesture } from '@wevu/pixijs/game'

const touch = surface.bindTouch({
  multiTouch: true,
  touchInput: createPinchGesture({ onPinch: updateZoom }),
})
```

在 Canvas 上绑定 `@touchstart="touch.start"`、`@touchmove="touch.move"`、`@touchend="touch.end"`、`@touchcancel="touch.cancel"`。画布事件有本地 `x/y` 时直接使用，否则按测得的视口原点换算 `clientX/clientY`。这对应[微信](https://developers.weixin.qq.com/miniprogram/dev/framework/component-framework/event-object.html)的 `CanvasTouch` 与[抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/tutorial/miniapp-framework/view/ttml-event)、[支付宝](https://opendocs.alipay.com/mini/framework/event-object)、[小红书](https://miniapp.xiaohongshu.com/doc/DC561314)和 H5 的 `changedTouches` 事件入口。

绑定需等待最新布局测量完成。若自定义滚动或布局改变了 Canvas 的视口位置，布局提交后调用 `page.refresh()` 更新测量；测量未完成时不接收新触点，若收到结束事件会取消旧手势，而不是用旧坐标触发点击。隐藏、折叠、测得的逻辑位置或尺寸变化以及替换画布也会取消当前手势。每个 Canvas 同时只有一个绑定，换画布可继续使用原绑定。卸载时自动解绑；页面内切换玩法可用 `touch.reset()`，主动解绑用 `touch.dispose()`。

自定义棋盘、拖动或碰撞时，用 `node.toLocal(x, y)` 将画布触点转成容器、精灵或矩形的局部坐标，用 `node.toGlobal(x, y)` 做反向转换。父级旋转、缩放和位移会自动参与，不需要先渲染或乘像素比；两者都可传第三个参数 `{ x, y }` 复用输出。`toLocal()` 遇到零缩放会返回 `undefined`，不修改输出点。小游戏 `input(kind, x, y)` 已提供逻辑坐标，[《火把地牢》](../../apps/wevu-graphics-games/src/games/dungeon.ts)直接用棋盘容器的局部坐标决定玩家点了哪块地砖。

设置 `pivotX` / `pivotY` 可绕指定的局部点旋转或缩放：例如 `stage.rect({ x: 120, y: 80, width: 40, height: 20, color: '#fff', pivotX: 20, pivotY: 10 })` 会把矩形中心放在 `(120, 80)`，改变 `rotation` 时无需重算 `x/y`。对容器设置会带动子树，绘制、裁剪、拾取和坐标转换使用同一个中心。轴以局部单位计算，设为 `undefined` 恢复为 `0`；非有限值同样视为 `0`。精灵的 `anchorX/anchorY` 仍定义图像相对局部原点的位置，两者可以组合。[砍价小铺](../../apps/wevu-bargain-activity/src/pages/bargain/cutEffects.ts)用它让不同宽度的切痕和光晕对齐旋转。

矩形和精灵可设置 `hitArea: { contains(x, y) { … } }`，用自己的形状替换默认边界。`contains` 接收节点局部坐标，精灵以锚点为原点；例如 `contains: (x, y) => x * x + y * y <= 24 ** 2` 是以原点为圆心的触控区。它可以超出绘制范围，也可以留空洞：返回 `false` 时会继续拾取下一层，不影响画面。设置 `node.hitArea = undefined` 可恢复默认边界。不可见的节点和未就绪的精灵仍不参与拾取；`contains` 只做几何判断，不修改场景树。

`stage.rect({ width: 80, height: 32, color: '#583a8f', cornerRadius: 8 })` 使用原生 Canvas `arc()` 绘制圆角，默认拾取也排除四角。半径按局部单位计，最多为短边的一半；未设置、非正或非有限值沿用普通矩形。负宽高和原本一样向相反方向扩展。`hitArea` 仍可独立扩大或替换命中区域。绘制有效圆角时会重置 Canvas 当前路径，不创建 `Path2D` 或额外画布。[粒子实验台](../../apps/wevu-graphics-particles/src/pages/particles/flatEffects.ts)用半宽半径绘制圆形烟雾，切到爆发时复用粒子并清除圆角。

只负责绘制的装饰可以设 `pickable: false`，例如 `stage.group({ pickable: false })` 会让整组特效不挡住下层按钮，不改变绘制顺序。默认仍拾取最上层命中的矩形或精灵。需要按玩法状态临时筛选时，用 `stage.hitTest(x, y, node => activeTargets.has(node))`：只检查几何命中的候选，拒绝后继续往下找。筛选只查询，不修改场景树。传入 [`Touch.clientX/clientY`](https://developers.weixin.qq.com/minigame/dev/api/device/touch-event/Touch.html) 时，先由小游戏 `input` 或小程序 `point(event)` 转成逻辑坐标；不需要为穿透再绑定触摸事件。

要按层级叠放地图、角色和 HUD，可用 `const world = stage.group({ sortableChildren: true })`，再为其子节点设置 `zIndex`。数值越大越靠前，同层按挂载顺序。绘制和 `hitTest()` 都读当前排序，修改层级后不需要先渲染。排序只作用于当前容器的直接子节点，不改父子关系；关闭时恢复挂载顺序。也可完全沿用 `addChild()` 自己排层。按需渲染的游戏仍由应用在层级变化后调用 `invalidate()`。

光效、阴影或像素擦除可设置节点的 `blendMode`。例如 `stage.group({ blendMode: 'lighter', pickable: false })` 让一组火花叠加增亮，[粒子实验台](../../apps/wevu-graphics-particles/src/pages/particles/flatEffects.ts)用它区分火焰和烟雾。值直接使用[原生 Canvas 合成模式](https://html.spec.whatwg.org/multipage/canvas.html#compositing)，设为 `undefined` 继承父级，设为 `'source-over'` 即使在光效组内也按普通方式绘制。容器逐个绘制子节点，不把整组先转成贴图；不跨画布混合，不调整绘制顺序或几何拾取。没有合成属性的宿主仍可绘制；如果宿主不识别某个值，沿用原生 Canvas 行为，不模拟替代效果。

地图窗口、滚动面板和特效层可用 `const map = stage.group({ clipRect: { width: 320, height: 180 } })`。矩形使用容器局部坐标（`x/y` 默认 `0`），跟随平移、旋转和缩放；嵌套裁剪取交集。从舞台或任意子容器调用 `hitTest()` 都不会命中被祖先裁掉、隐藏或禁用拾取的内容，同级 HUD 不受影响。子容器仍接收父级坐标。可原地更新矩形以响应布局变化，也可设 `map.clipRect = undefined` 关闭。零面积或非有限边界视为空；负宽高沿相反方向扩展。

小游戏复用[微信原生 Canvas 2D 上下文](https://developers.weixin.qq.com/minigame/dev/api/render/canvas/RenderingContext.html)的 `clip()`，不需要额外画布或 `Path2D`。渲染会恢复上下文的裁剪状态，但原生 Canvas 不保存当前路径：应用有效矩形裁剪时，库会重置当前路径。与手写 Canvas 绘图混用时，可持有自己的 `Path2D`，或在渲染调用之后重新开始路径。

`clipRect` 依赖宿主实现 `CanvasRenderingContext2D.clip()`；[抖音小游戏](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/drawing/picture/canvas-get-context)的 2D 接口不提供该方法。跨端玩法若能把图层布局在目标区域内，就不用额外配置裁剪。库不会在不支持裁剪的宿主上悄悄绘制本应裁掉的内容。

Canvas HUD 可用 `const score = stage.text(0, { x: 120, y: 30, font: 'bold 20px sans-serif', align: 'right', baseline: 'middle' })`。更新 `score.text` 即可换值；文本跟随容器的坐标、旋转和透明度，不挡住下层拾取。`font` 使用宿主 Canvas 简写，也可以使用 `loadFont` 返回的字体名。`maxWidth` 由 Canvas 拟合宽度，不自动换行；不生成文字纹理或启动额外渲染循环。[小游戏画板](../../apps/wevu-graphics-games/src/board.ts)用独立的文本层绘制 HUD。

需要多行提示时，用 `stage.text('第 2 关\n躲避落石\n\n点击继续', { lineHeight: 24, maxWidth: 180 })`。`lineHeight` 是相邻基线的局部逻辑像素距离，须为正有限数。识别 LF、CRLF 和 CR，空行保留间距；每行复用同一字体、对齐、基线和 `maxWidth`。省略 `lineHeight` 仍按原有的原生单行绘制。此功能只调用 Canvas `fillText()`，不测量文字，也不自动折行。

`stage.path(path, { fill: '#f49042', stroke: '#ffdf9a', lineWidth: 2 })` 直接绘制已有的 Canvas 路径。不填 `fill` 或 `stroke` 就跳过对应操作；颜色也可用原生渐变或图案。节点继承父容器变换与透明度，不拦截拾取。几何由宿主持有，同一路径可挂到多个节点，各自控制位置和配色；要改几何可编辑共享路径，或替换单个节点的 `path`。浏览器可传 `new Path2D()`，普通小程序可传兼容的 [`Canvas.createPath2D`](https://developers.weixin.qq.com/miniprogram/dev/api/canvas/Canvas.createPath2D.html) 返回值。只接受该 Canvas 宿主能绘制的原生路径，不解析 SVG、不重建纹理。

不支持原生 `Path2D` 时，可用 `stage.polygon([0, 0, 20, 0, 10, 16], { color: '#f49042' })` 绘制实心多边形。坐标按 x、y 配对，直接修改节点的 `points` 即可在下次绘制时更新。少于三个点或坐标不成对时不绘制；多边形不拦截拾取。

`@wevu/pixijs/3d` 的 `createProjection3D(width, height, camera)` 固定一个逻辑视口和相机快照，无需 WebGL。`project()` 提供屏幕位置和每世界单位的像素数，`unprojectToPlane()` 把触点还原到世界平面。`projectBox({ position, rotation, scale }, (index, a, b, c, d) => …)` 给出面向相机的四角，回调内读取或复制即可；面序与 `faceShade` 一致。仅支持正缩放、完全在近远裁剪面内的盒体，物体间遮挡由调用方按绘制顺序处理。见[《赤沙突围》](../../apps/wevu-graphics-games/src/games/tanks/blocks.ts)的单画布用法。

完整示例：[点击 2D 和 3D 图形](../../apps/wevu-vue-demo/src/pages/api-demos/graphics/index.vue)、[砍价小铺的双画布动效与重开](../../apps/wevu-bargain-activity/src/pages/bargain/index.vue)。

粒子示例见 [粒子实验台](../../apps/wevu-graphics-particles/src/pages/particles/index.vue)：3D 次元斩、喷泉与双螺旋，2D 火焰和触点爆发。次元斩使用真实透视、带厚度的刀光网格和飞散晶片；点按舞台或「释放斩击」重播，横向拖动或按「旋转视角」观察景深，也可切换静帧。先执行 `pnpm --filter @wevu/pixijs build`，再执行 `pnpm --filter wevu-graphics-particles build`（微信）或 `pnpm --filter wevu-graphics-particles build:web`。Web 产物在 `apps/wevu-graphics-particles/dist/web`；微信开发者工具可按普通小程序导入 `apps/wevu-graphics-particles`。

### 页面与小游戏共用进度动画

`animateProgress(ticker, duration, update, options?)` 以秒为单位，在已有帧时钟上把进度推进到 `1`。普通页面从 `@wevu/pixijs` 导入，传 `mount()` 的 `assets`；小游戏从 `@wevu/pixijs/game` 导入，传 `createGame()` 的 `context`。`update` 在绘制前修改状态，可以驱动 2D 节点、3D 网格或任意数值，不需调用 `render()`。以下是一次移动：

```ts
const stop = animateProgress(assets, 0.5, (progress) => {
  sprite.x = 40 + 120 * progress
}, { ease: createCubicBezierEasing(0.22, 0.75, 0.3, 1) })
```

动画在下一次宿主帧开始，不同步绘制。原始进度达到 `1` 后结束本次订阅，再调用可选的 `onComplete`。`stop()` 可重复调用，取消后不触发完成回调。`maxStep` 可限制单帧推进秒数，避免掉帧时角色瞬移；不设置则使用时钟给出的完整帧差。时长和步长必须为正有限数。使用场景 `assets` 时，页面隐藏或画布折叠期间不推进，换画布或卸载时释放旧订阅。页面已有的 `page.animate()` 仍使用毫秒并同步首绘，适合需要立即更新整个页面的动效。

传 `ease(t)` 只改变 `update` 收到的视觉进度，可直接用 `createCubicBezierEasing()`、`createStepsEasing()` 或自定义曲线。缓动只作用于实际采到的中间进度，允许有限超调；采到原始 `0` 或 `1` 时原样传递，不额外补发首帧。非有限值按回调错误停止动画。`cues`、`onComplete` 和 `maxStep` 仍依据原始帧时间，不会被快慢变化或超调提前触发。

需要在动画里触发音效、震动或状态切换时，传 `cues: [{ at: 0.5, run: trigger }]`。`at` 为 `[0, 1]` 内的进度，按非递减顺序声明。每帧先 `update`，再依次触发所有新跨过的事件，最后才可能 `onComplete`。跳帧不会漏掉事件；取消或回调抛错会阻止之后的事件和完成回调。事件随宿主帧暂停，不另起计时器。

示例：[《靶场对抗》](../../apps/wevu-graphics-games/src/games/training.ts)在充能过半时更新提示，[《浮阶谜径》](../../apps/wevu-graphics-games/src/games/monument.ts)在开始坠落时显示预警。

需要手动暂停再继续时，保存最近的原始进度，调用 `stop()`，再以同一个总时长传入 `{ startAt: saved }`。例如总时长为 2 秒、断点在 `0.5`，还需播放 1 秒；不要另传剩余时长。`startAt` 默认为 `0`，从头播放时仍触发起点提示；大于 `0` 时跳过断点及之前的提示点。设为 `1` 时，下一帧输出 `1` 并完成，不重放提示点。若同时需要缓动和保存断点，可以在线性 `update(t)` 里保存 `t`，再用曲线计算绘制值。[粒子实验台](../../apps/wevu-graphics-particles/src/pages/particles/index.vue)用它从上一帧继续 2D 点击爆发和 3D 次元斩。

持续播放用 `loopProgress(ticker, period, update, { startAt, maxStep })`，导入入口和时钟与 `animateProgress` 相同。`period` 和可选的 `maxStep` 以秒计。每个宿主帧只采样一次 `[0, 1)`；跨过一个或多个周期时直接跳到余下进度，不补发中间帧。`startAt` 默认 `0`，设为 `1` 也从 `0` 开始；需要由界面暂停时可保存最近的进度、取消订阅，再从该进度恢复。场景或小游戏切后台时由宿主时钟暂停，不计后台时间。[粒子实验台](../../apps/wevu-graphics-particles/src/pages/particles/index.vue)用同一接口驱动 2D 篝火和 3D 喷泉、双螺旋。

需要重播或用新动画替换旧动画时，用 `createAnimationSlot()`（两个入口都可导入）。与 [PixiJS `AnimatedSprite.play()/stop()`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/scene/sprite-animated/AnimatedSprite.ts) 一样，播放状态与绘制分开；播放位不限定贴图，也不创建额外时钟。

```ts
const playback = createAnimationSlot()
function pulse() {
  playback.play(finish => animateProgress(assets, 0.3, (progress) => {
    sprite.alpha = 1 - progress
  }, { onComplete: finish, onError: finish }))
}
// 页面卸载、关卡重开或改用静帧时：
playback.stop()
```

`play()` 先停止旧动画再启动新动画，启动函数同步返回取消函数。自然完成时，由驱动停止后调用 `finish()` 释放播放位；播放中的回调出错时，`onError: finish` 也会释放播放位，但不会执行成功逻辑或吞掉异常。过期的 `finish()` 返回 `false`，不会清掉新播放。对于 `loopProgress()` 不需要完成回调，切换时调用 `stop()` 即可。[粒子实验台](../../apps/wevu-graphics-particles/src/pages/particles/index.vue)共用一个播放位切换 2D/3D 效果，[《浮阶谜径》](../../apps/wevu-graphics-games/src/games/monument.ts)重开时用它清理走桥动画。

这种按帧差更新的方式参照 [PixiJS `Ticker`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/ticker/Ticker.ts)。动画不直接读取浏览器、[微信](https://developers.weixin.qq.com/minigame/dev/api/render/frame/requestAnimationFrame.html)或[抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/drawing/frame-rate/request-animation-frame)的帧时间戳，也不探测支付宝、小红书或其他宿主的同名 API。可对照[粒子实验台的爆发动画](../../apps/wevu-graphics-particles/src/pages/particles/index.vue)和[《浮阶谜径》的走桥动画](../../apps/wevu-graphics-games/src/games/monument.ts)。

用 `createKeyframeTrack()` 可以把旋转、透明度或位置的变化写成独立的数值轨。普通页面从 `@wevu/pixijs` 导入，独立小游戏从 `@wevu/pixijs/game` 导入，同一条轨道可交给 `animateProgress()` 或 `graphics.animate()`：

```ts
const alphaAt = createKeyframeTrack([
  { at: 0.10, value: 0, ease: createCubicBezierEasing(0.22, 0.75, 0.3, 1) },
  { at: 0.22, value: 1 },
  { at: 0.55, value: 1 },
  { at: 0.90, value: 0 },
])
const stop = animateProgress(assets, 0.5, (progress) => {
  sprite.alpha = alphaAt(progress)
})
```

`at` 是严格递增的 `0–1` 进度，`value` 和采样进度都必须是有限数；首帧前和末帧后保持各自的端点值。在某帧设置 `ease(t)` 会改变**该帧到下一帧**的区间进度，不设置则线性插值。`ease` 可返回有限的超调值，关键帧本身仍精确返回原值。轨道创建后可正播、倒播或任意跳到某一位置，不自行启动时钟，也不修改传入的关键帧。与 [PixiJS `AnimatedSprite` 的帧更新](https://github.com/pixijs/pixijs/blob/v8.16.0/src/scene/sprite-animated/AnimatedSprite.ts)不同，这里采样的是连续数值，不切换贴图。

设计稿提供了 [CSS `cubic-bezier(x1, y1, x2, y2)`](https://www.w3.org/TR/css-easing-1/#cubic-bezier-easing-functions) 时，从相同入口导入 `createCubicBezierEasing()`，按相同顺序传入四个数即可。X 控制点必须在 `[0, 1]`；Y 控制点可超出以实现回弹。直接采样时，有限的区间外进度取端点，非有限输入报错。曲线使用双精度数值求值；幅度极大且符号相反的 Y 控制点可能抵消有效位。这是与宿主无关的进度变换，不依赖 DOM、CSS 或平台时钟；同一缓动可复用给 2D 和 3D 多条轨道。

需要像 [PixiJS `AnimatedSprite.currentFrame`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/scene/sprite-animated/AnimatedSprite.ts) 一样按档位切换时，从相同入口导入 `createStepsEasing(4, 'jump-end')`。它使用 [CSS `steps()`](https://www.w3.org/TR/css-easing-1/#step-easing-functions) 的跳变规则，支持 `jump-start`、`jump-end`（默认）、`jump-none`（至少两步）、`jump-both` 与 `start`／`end` 简写。可直接采样 `animateProgress` 的进度，也可作为关键帧的 `ease`；作为 `ease` 时，轨道仍精确保留关键帧本身的值。

采样先把有限进度钳到 `[0, 1]`，再用 JavaScript 双精度乘法计算档位；极接近跳点的输入可能舍入到跳点，取跳变后的值。不读取 CSS 动画的反向填充标志或宿主时钟。《靶场对抗》的整数充能显示不会提前触发充能提示或完成事件。

位置、尺寸与透明度等多个分量需要一起变化时，从相同入口导入 `createVectorKeyframeTrack()`。一组分量只定位一次区间、只调用一次该区间的缓动，并写入调用方复用的数组：

```ts
const move = createVectorKeyframeTrack([
  { at: 0, value: [20, 64], ease: t => 1 - (1 - t) ** 2 },
  { at: 1, value: [140, 24] },
])
const position = [0, 0]
animateProgress(assets, 0.5, (progress) => {
  move(progress, position)
  sprite.x = position[0]
  sprite.y = position[1]
})
```

关键帧向量及输出数组必须等长、非空，关键帧分量必须为有限数。输出数组由调用方持有，轨道可在不同动画实例共享；每个实例用自己的输出，采样不会修改关键帧。[粒子实验台](../../apps/wevu-graphics-particles/src/pages/particles/flatEffects.ts)用它控制光晕半径和透明度，[《浮阶谜径》](../../apps/wevu-graphics-games/src/games/monument.ts)用它控制走桥的 X、Z 位置。

精灵图集从 `@wevu/pixijs/2d` 使用。`stage.sprite(image, { frame })` 只绘制原图中的指定区域。默认显示和拾取用转正后的裁剪块尺寸；帧若包含 `trim`，则使用未裁边的原始尺寸（含透明留白），只在相应偏移处绘制有效区域。

图集、整图精灵、规则分帧和 3D 纹理使用图片源尺寸。浏览器图片的 `naturalWidth/naturalHeight` 优先；微信等原生小游戏图片仍使用 `width/height`。调整网页中图片元素的 CSS 或 HTML 宽高不会改变裁剪和拾取；想缩放游戏中的精灵，显式设置精灵自身的 `width/height`。

用 `stage.sprite(image, { x, y, anchorX: 0.5, anchorY: 1 })` 把 `(x, y)` 设为精灵底部中心；两轴都为 `0.5` 时定位中心。未指定的轴跟随当前图集帧的 `anchor: { x, y }`；帧未提供有效锚点时按 `0`（左上角）。锚点按显示宽高计算，裁边帧使用裁边前尺寸；绘制、旋转、缩放和 `hitTest()` 共用同一原点。可单独修改任一轴，包括显式设为 `0`、小于 `0` 或大于 `1`；赋值 `undefined` 则恢复跟随素材。播放动画时，没有覆盖的轴会跟随各帧的素材锚点，无需在每次切帧时手工对齐。

可拉伸的按钮或面板沿用精灵：`stage.sprite(image, { width: 180, height: 56, slice: { left: 12, right: 12, top: 12, bottom: 12 } })`。与 [PixiJS `NineSliceSprite`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/scene/sprite-nine-slice/NineSliceSprite.ts) 一样，拉伸只改变边条和中心；显示尺寸太小时，四角等比缩小而不互相覆盖。边宽以**转正、未裁边的源图像素**计（`@2x` 图集的 12 源图像素是 6 逻辑像素）；省略的边为 0。横向和纵向都必须给源图留出可拉伸的中段。

同一个 `slice` 可用于整张图、图集帧、旋转帧和裁边帧。锚点和 `hitTest()` 继续使用显示矩形，透明留白也在这个范围内。绘制依赖宿主 Canvas 的 [`drawImage()`](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/drawImage) 源／目标矩形；各块独立合成，不依赖 `Path2D`，也不创建额外画布。

```ts
const torch = stage.sprite(image)
const flicker = createSpriteAnimation(torch, sliceSpriteSheet(image, 4), { fps: 16, loop: false })
flicker.play(0)
// 在已有的 frame(seconds) 中推进，再用原有渲染器绘制。
flicker.update(seconds)
```

`sliceSpriteSheet(image, columns, rows)` 适用于整像素的规则图集。自定义帧可以分别提供 `frame`、`image` 和以秒计的 `duration`，不需要固定图集布局。`pause()` 保留进度，`seek()` 选择帧。库不创建全局计时器，页面和小游戏都可以使用自己的时钟。

让多个贴图动画共用进度时，用 `seekProgress(t)`，其中 `t` 为 `[0, 1]` 内的有限数。每个精灵或贴片按自己的帧时长选帧，并记住已走过的帧内时间；以后调用 `play()` 可从该位置继续。`0` 和 `1` 分别是当前方向的起点、终点，倒放时从最后一个逻辑帧开始。定位不改变播放状态，也不补发循环或完成回调。通过同一段 `animateProgress()` 驱动时，让贴图控制器保持暂停，避免两套订阅同时推进：

```ts
const actorClip = createSpriteAnimation(sprite, atlas.animation('walk'))
const beaconClip = createSpriteAnimation(plane, atlas.animation('blink'))
const stop = animateProgress(assets, 0.8, (t) => {
  actorClip.seekProgress(t)
  beaconClip.seekProgress(t)
})
```

[《浮阶谜径》](../../apps/wevu-graphics-games/src/games/monument.ts)把 2D 绘制的三个计分状态放进同一张图集，过桥时让 3D 路牌定位到对应画面，不重新上传画布纹理。

参考 PixiJS 的 `animationSpeed`，可在创建时传入倍率，也可修改 `animation.animationSpeed`。`2` 是两倍速，`-1` 倒放，`0` 定格且停止续帧，保留进度和方向；恢复非零倍率且动画仍在播放时会自动续帧，首个订阅回调不会补算定格时间。变速不重置进度，倒放沿用各帧自己的时长；首次播放或播完再 `play()` 从当前方向的起点开始。一次性动画正放停在末帧，倒放停在首帧。显式 `play(index)` 或 `seek(index)` 从该帧沿当前方向完整播放。`update(seconds)` 仍接收非负秒数。

换到倒放时会检查各帧时长在倒放顺序中仍可区分；若浮点精度会让一个极短的帧时长消失，抛出 `RangeError` 并保留原播放状态，不静默跳帧。

要跟随画面切换碰撞区域或更新状态，可在 `createSpriteAnimation()` 传 `onFrameChange(index)`。回调在图片、裁剪和帧号都更新后同步执行，对 `update()`、`seek()`、`seekProgress()`、`play(index)`、`setFrames()` 和 `playFrames()` 生效，且在该轮的 `onComplete()` 之前。创建时的初始帧、未变动的帧和跨过的中间帧都不通知；它不适用要求逐帧必达的业务事件。回调内可继续暂停或跳帧，重绘请求会在回调结束后合并交付。

参考 [PixiJS `AnimatedSprite.onLoop`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/scene/sprite-animated/AnimatedSprite.ts)，2D 精灵和 3D 贴片都可以传 `onLoop()` 做循环衔接，例如播放一声提示。正放、倒放都按实际播放时间判断；即使掉帧后落在同一帧，跨过多圈也只通知一次。它在新画面选好、`onFrameChange` 执行后通知；帧变更回调里如果暂停、定格、跳帧或切换序列，即使立即恢复，也不再通知旧循环。手动跳帧、启动、切换序列以及一次性动画都不会产生循环事件。

已有 2D 精灵或 3D 贴片要停在静止动作时，用 `animation.setFrames(atlas.animation('idle'))`，与 [PixiJS 替换 `AnimatedSprite.textures`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/scene/sprite-animated/AnimatedSprite.ts#L916-L938) 一样显示新序列第 0 帧并停止。要换动作并立即播放，用 `animation.playFrames(atlas.animation('walk'), startFrame?)`：不先显示第 0 帧，省略帧号时正放从首帧开始、倒放从末帧开始。两种方式都复用时钟、播放倍率及原节点；新片段即使帧号不变也会通知换帧。时长或起始帧不合法、贴片无法显示选中帧时，旧播放保持不变。在末帧回调中换序列不会触发旧序列的 `onComplete()`。帧数组按只读使用；修改素材时应传新的数组。

如果自己推进 `update(seconds)`，可传 `{ invalidate: assets.invalidate }` 与按需绘制配合。传 `ticker` 则由实例时钟推进，无需手动 `update()`；动画不直接调用任一平台的帧 API。

[《火把地牢》](../../apps/wevu-graphics-games/src/games/dungeon.ts)按名称选择图集动画，不再按列数切分：

```ts
import { createSpriteAnimation, loadSpriteAtlas } from '@wevu/pixijs/2d'

// assets 是普通页面 mount() 或小游戏启动回调的第二个参数。
const atlas = await loadSpriteAtlas('assets/torch.json', assets)
const torch = stage.sprite(atlas.image)
const flicker = createSpriteAnimation(torch, atlas.animation('idle'), { ticker: assets, loop: false })
flicker.playFrames(atlas.animation('step'))
```

把 `torch` 换成 `scene.plane({ texture: atlas.image })` 即可给 WebGL 贴片播放同一序列。参考 [PixiJS `AnimatedSprite`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/scene/sprite-animated/AnimatedSprite.ts) 的播放时订阅、暂停时解绑机制；Wevu 使用页面或游戏实例的时钟，不使用全局 `Ticker.shared`。播放会唤醒按需绘制，暂停或完成后不再续帧；暂停时 `seek()` 会刷新显示帧。切后台不推进，恢复不补算后台时间。游戏仍在自己的 `frame()` 绘制，页面由 `useGraphicsPage()` 绘制；提前移除精灵或贴片时先 `pause()`。

图集帧条目的 `duration` 用毫秒（例如 Aseprite 导出的 `150`），`atlas.animation(name)` 会转换为 `SpriteAnimationFrame2D.duration` 的秒数。支持 1 到 2,147,483,647 毫秒，也可用 `62.5` 这样的数值；缺失或无效的时长沿用 `fps`（默认 12）。传 `{ fps: 24, useFrameDurations: false }` 可强制统一节奏。手写 `SpriteAnimationFrame2D` 的 `duration` 仍用秒，例如 `0.15`。

`loadSpriteAtlas()` 默认从 `meta.image` 查找图片。相对路径以 JSON 所在目录为准；URL 的 `/` 路径以同一来源为准。图片可自带查询参数，但不会从 JSON 地址复制查询参数。默认读取发布者声明的图片地址；需要限制来源或改写路径时，由业务提供自己的加载器或 `image` 选项。小游戏上下文复用微信的本地 UTF‑8 文件读取和原生图片加载，代码包路径从包根写起；其他资源系统可以自行决定虚拟路径含义。无需全局注册，也不创建额外缓存。

TexturePacker 多页图集可直接加载入口 JSON。参考 [PixiJS Spritesheet Loader](https://github.com/pixijs/pixijs/blob/v8.16.0/src/spritesheet/spritesheetAsset.ts)，库读取入口 `meta.related_multi_packs` 声明的相对路径，逐页解析各自的图片、帧坐标与 `meta.scale`。只读取入口的直接关联页，不递归跟随子页的互链；无需手工绘制大画布拼接纹理。包内、H5／App WebView 与原生小游戏 URL 素材仍走各自的 `assets` 加载接口。

```ts
const atlas = await loadSpriteAtlas('assets/actor-0.json', assets)
const { image, frame } = atlas.frameSource('walk-01')
const actor = stage.sprite(image, { frame })
createSpriteAnimation(actor, atlas.animation('walk'), { ticker: assets }).play()
```

入口的 `animations.walk` 可按顺序引用多个图页的帧；改用 `scene.plane({ texture: image, frame })` 即可播放同一序列。`atlas.frame(name)` 只读当前页，仍可与 `atlas.image` 配对；`atlas.frameSource(name)` 在已加载的所有页中查找，原图和裁剪一起返回。只在子页定义的动画从 `atlas.linkedSheets` 对应页取得；库不猜测同名动画片段的合并顺序。帧名跨页必须唯一。任一图页失败会让整套候选失败，继续尝试下一套；取消或卸载场景则停止等待，不再读取后续图页。只需要当前页时传 `{ ignoreMultiPack: true }`。

关联 JSON 的路径保留各自的查询参数，不继承入口查询参数；仅片段不同的关联地址只读取一次。函数返回的 `SpriteAtlasPack2D` 兼容原有 `SpriteAtlas2D` 接口。

同一份玩法需要走 CDN 时，可传 `await loadSpriteAtlas({ url: 'https://assets.example/level/atlas.json' }, assets)`。JSON 与图片都走现成的 HTTPS 素材加载；原生小游戏沿用宿主下载与临时文件读取，H5／App WebView 沿用浏览器请求。图片地址以 JSON 的**请求地址**为基准，不继承 JSON 的查询参数，也不随下载后的临时路径变化。远程模式下的字符串 `image` 覆盖项也按 JSON URL 解析；已解码图片或图片 Promise 不变。项目仍须按宿主配置下载域名或 CORS。

需要离线备用时，可传 `await loadSpriteAtlas([{ url: 'https://assets.example/level/atlas.json' }, 'assets/level/atlas.json'], assets)`。按顺序尝试**整套图集**，每个候选从自己的 JSON 解析图片地址。读取、解码或帧校验失败才换下一套，不会将不同来源的 JSON 和图片混用；重复候选只尝试一次，不重试。候选模式可统一传 `resolution`，不允许覆盖 `image`；全部失败时，`error.cause` 按尝试顺序保留各次错误。备用素材要提前随代码包或 WebView 本地资源部署。

切换关卡时可传 `loadSpriteAtlas(sources, assets, { signal })`。使用 `createGameAbortController()` 或标准 `AbortController`；取消会拒绝本次加载，不再尝试备用图集，也不影响其他调用正在读取的同一素材。信号也会交给自定义加载器；即使加载器不使用它，图集仍会停止等待。

包内图集知道两份素材的路径时，可传 `{ image: 'assets/torch.png' }` 原样交给宿主并与 JSON 并行加载。《火把地牢》的小型 JSON 则随玩法一起打包，通过 `createSpriteAtlas()` 配合已解码图片使用。`image` 也可以是已解码的图片，或返回已解码图片的 Promise，例如：

```ts
const atlas = await loadSpriteAtlas('assets/torch.json', assets, {
  image: assets.loadImage(['assets/torch.webp', 'assets/torch.png']),
})
```

两张候选图须使用同一像素布局。图集并行读取 JSON，不再读取 `meta.image` 指向的图片；任一项失败都会返回该错误。如果图片和数据都已就绪，可同步调用 `createSpriteAtlas(image, data)`。

`frames` 支持 PixiJS/TexturePacker 的 `{ 帧名: { frame: { x, y, w, h } } }` 对象，也支持 Aseprite 的 `[{ filename, frame }]` 数组。`atlas.frame(name)` 按对象键或 `filename` 取帧；数组名称必须非空且不重复。裁边帧用 `sourceSize` 指定未裁边尺寸、`spriteSourceSize` 指定偏移，显式宽高会同步缩放裁剪块和偏移。

用 Aseprite [导出带标签的完整单精灵时间轴](https://www.aseprite.org/docs/cli/#list-tags)（不跳帧、不拆层）时，`atlas.animation(tagName)` 直接使用 `meta.frameTags`。`from` 和 `to` 是从 0 开始且包含两端的索引。支持 `forward`（默认）、`reverse`、`pingpong` 和 `pingpong_reverse`，往返不重复端点。无效标签会忽略，重复标签取首个有效序列。同名显式 `animations: { name: [帧名, …] }` 优先。是否循环仍由播放器的 `loop` 决定，不读取 Aseprite 的 `repeat`。

标签按数组顺序或对象键的枚举顺序读取。若对象包含 `2` 这类会被 JavaScript 提到最前的索引型帧名，库不会猜测标签顺序；直接取静态帧不受影响，播放时请用 JSON Array 或显式 `animations`。跳帧、分层或合并图集时也可用显式序列指定原本的播放顺序。

支持 PixiJS/TexturePacker 的 `rotated: true`：默认 `frame.w/h` 是转正后的裁剪块尺寸。若此解释越界，而且给定的 `sourceSize`、裁边偏移和图集图片只容许把 `frame.w/h` 解释成打包宽高，则使用打包宽高。`spriteSourceSize.x/y` 始终是转正后的偏移；冗余的 `w/h` 可省略，也可用任一顺序，但不能混写。手写 `SpriteFrame2D` 时，`frame.width/height` 填图集内实际占用的像素；裁边可另传 `trim: { offsetX, offsetY, originalWidth, originalHeight }`。两种解释都不符合边界时仍会报错。

`meta.scale` 为正数或数字字符串时，默认逻辑尺寸按它换算：例如 `scale: "2"` 的 8×6 源帧显示为 4×3，也按 4×3 拾取。裁边偏移随逻辑尺寸缩放，而源矩形、原图与元数据不变。无需改动 Canvas 的 DPR。显式 `sprite.width`、`sprite.height` 仍分别优先。若依赖旧尺寸，可给 `loadSpriteAtlas()` / `createSpriteAtlas()` 传 `{ resolution: 1 }`；也可传其他不会使逻辑尺寸溢出的有限正数。无有效 `meta.scale` 时仍按 1；手写帧可直接指定 `resolution`。

做像素风时，在现有 `createRenderer2D(canvas, { scaleMode: 'nearest' })` 或 `createRasterLayer2D(canvas, { scaleMode: 'nearest' })` 中关闭插值。3D 用同一选项：`createRenderer3D(canvas, { scaleMode: 'nearest' })` 或 `createScene3D(canvas, { scaleMode: 'nearest' })`；它应用于该渲染器的所有纹理，恢复 WebGL 上下文后仍有效。设置 `'linear'` 选择平滑插值。

不传时，2D 保留 Canvas 已有的采样设置，3D 保持线性过滤。2D 只在绘制期间修改宿主已有的 `imageSmoothingEnabled`，画完恢复；宿主没有该开关时保留其原有表现。该选项不改变图集坐标、逻辑尺寸或 DPR。使用平滑插值时，完全切掉透明边可能影响轮廓；想保留过渡可在导出图集时保留透明边。

### 把 2D 动画或计分牌贴到 3D 场景

小游戏用 `context.createOffscreenCanvas({ type: '2d', width: 64, height: 24 })` 获取独立画布；H5／App WebView 也可给 `createRenderer2D()` 传入同一文档创建的独立 Canvas。先绘好初始内容，再把画布作为 `createPlane({ texture: source })` 或 `scene.plane({ texture: source })` 的纹理。之后只在内容变化时调用 `renderer2D.render()` 和 `renderer3D.updateTexture(source)`（场景入口也提供 `scene.updateTexture(source)`），再沿用原有帧循环或请求重绘。

参照 [PixiJS `TextureSource.update()`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/rendering/renderers/shared/texture/sources/TextureSource.ts)，更新的是源图，所有共用这张图的网格一起刷新。刷新复用现有 WebGL 纹理，不重建网格，不改变 UV 或画布大小；像素尺寸变化时须换一张源图。还没有活跃纹理时返回 `false`；启用 WebGL 恢复时，下一次重建会读取源图的最新像素。

[微信混合渲染](https://developers.weixin.qq.com/minigame/dev/guide/performance/perf-action-render-bind.html)使用 WebGL 图像上传；[抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/basic-function/render)、[支付宝](https://opendocs.alipay.com/mini-game/091o6p?pathHash=14a5404f)、[小红书](https://miniapp.xiaohongshu.com/doc/DC608047)的画布规则仍由各宿主入口处理。宿主不能创建离屏画布或不能将其上传为纹理时，可像[《浮阶谜径》](../../apps/wevu-graphics-games/src/games/monument.ts)一样不显示可选计分牌，保留可玩的 3D 场景。

## 在微信小游戏中使用

在小游戏的 `game.js` 入口调用 `startMiniGame(createGame)`。库默认通过微信的 [`wx.createCanvas()`](https://developers.weixin.qq.com/minigame/dev/api/render/canvas/wx.createCanvas.html) 创建屏幕画布，然后驱动 `resize(viewport)`、`frame(seconds)` 和 `input(kind, x, y, pointerId)`。如果项目已经创建屏幕画布，就调用 `startMiniGame(createGame, { canvas })`；库直接复用它，也不指定用 2D、WebGL 还是自定义渲染器。

`layout` 可覆盖默认留白和缩放，不用自己重算触摸坐标。例如现有 HUD 自己避让胶囊时：

```ts
startMiniGame(createGame, {
  layout: () => ({ scale: 1, topInset: 0 }),
})
```

回调接收微信的窗口信息和 [`wx.getMenuButtonBoundingClientRect()`](https://developers.weixin.qq.com/minigame/dev/api/ui/menu/wx.getMenuButtonBoundingClientRect.html) 的只读数据。启动、回前台和收到 [`wx.onWindowResize()`](https://developers.weixin.qq.com/minigame/dev/api/ui/window/wx.onWindowResize.html) 时优先读取 [`wx.getWindowInfo()`](https://developers.weixin.qq.com/minigame/dev/api/base/system/wx.getWindowInfo.html)（基础库 2.20.1 起）；没有此接口时自动使用 [`wx.getSystemInfoSync()`](https://developers.weixin.qq.com/minigame/dev/api/base/system/wx.getSystemInfoSync.html)。回调只计算布局，不主动触发窗口变化。省略字段沿用原规则；可指定四边留白，但库不自动把竖屏 `safeArea` 转成横屏坐标。留白使用窗口逻辑像素，`scale` 是一个游戏单位占用的窗口逻辑像素，`pixelRatio` 可覆盖默认的窗口到画布像素倍率。

渲染器使用 `resize(viewport)` 收到的宽高和倍率；触摸、批量触点、滚轮位置按同一缩放换算。留白仅供游戏摆放视图，不平移画布、不裁剪输入。布局变化会取消旧手势，重复的窗口通知不额外重绘。

需要接入分享卡片、游戏入口或其他宿主场景时，在游戏对象上实现 `enter(entry, reason)`。`start` 在初始化布局后、首帧前调用，优先读取 [`wx.getEnterOptionsSync()`](https://developers.weixin.qq.com/minigame/dev/api/base/app/life-cycle/wx.getEnterOptionsSync.html)，旧宿主可回退到 `wx.getLaunchOptionsSync()`。`resume` 只在从后台回到前台时接收本次 [`wx.onShow`](https://developers.weixin.qq.com/minigame/dev/api/base/app/life-cycle/wx.onShow.html) 的参数，不重读上次启动参数。宿主未提供数据时 `entry` 为 `undefined`，未实现 `enter` 时不查询启动参数。

库不解析 `query`、不注册路由，也不重置游戏进度。[浮阶谜径](../../apps/wevu-graphics-games/src/games/monument.ts)只识别 `bridge=1` 或 `bridge=2`，普通回前台或参数无效都保留当前玩法状态；从第二座桥进入后重玩也留在这个起点。

如果宿主在注册监听时同步退后台并返回，库仍先把原来的挑战交给 `start`，首帧前再派发排队的 `resume`。无参数的 `resume` 不会覆盖或重放冷启动参数。

### 原生菜单转发

要自定义右上角的转发卡片，在游戏对象上定义 `share: () => ({ title, imageUrl, query: { bridge: 2 } })`。库只在玩家点击原生菜单时读取最新卡片，自动编码键值对象；也可传原生 `query` 字符串。`enter` 仍由玩法自行解释参数。

| 宿主 | 支持的自定义字段 |
| --- | --- |
| 微信 | `title`、`imageUrl`、`query`；也可传微信专有 `imageUrlId`、`path`、`toCurrentGroup` 或 `promise`。 |
| 百度 | [菜单转发](https://smartprogram.baidu.com/docs/game/api/share/onShareAppMessage/)只使用 `title`、网络 `imageUrl` 和 `query`；本地图片路径不转发。 |
| 京东 | [菜单分享](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/3015)从京东 App 13.2.2 起可用，使用 `title`、网络 `imageUrl` 和 `query`；没有网络封面时不提交自定义卡片，默认卡片由宿主决定。 |
| 小红书 | [站内菜单转发](https://miniapp.xiaohongshu.com/doc/DC550690)复用 `title`、网络 `imageUrl` 和 `query`。此入口不转发本地封面或独立分包 `path`。 |

何时显示菜单由项目通过各宿主的 `showShareMenu()` 决定。库要求监听和解绑同时可用，停止时只移除本局回调，不主动发消息或改菜单状态。H5／App WebView、抖音和支付宝入口暂不接管此菜单；已有转发接入时可省略 `share`。

微信、抖音和京东小游戏（京东 App 13.2.2 起）可用 `captureCanvas(canvas, { output: { width: 500, height: 400 } })` 导出已绘制的画面，得到宿主临时路径。接口复用 [微信](https://developers.weixin.qq.com/minigame/dev/api/render/canvas/Canvas.toTempFilePath.html)、[抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/drawing/picture/canvas-to-temp-file-path)和[京东](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/2992)的 `Canvas.toTempFilePath()`，自动识别 `tempFilePath` 或 `toTempFilePath` 结果字段。临时路径的用途由宿主决定；库不自动重绘、转发或保存到相册。

- `frame` 是裁剪区；传入 `viewport` 时使用游戏逻辑坐标，不传时使用画布像素。可通过 `format` 和 `quality` 选择输出格式及 JPEG 画质。
- 不传 `output` 时保留裁剪区的像素尺寸；传入尺寸默认居中裁剪、不拉伸，指定 `fit: 'stretch'` 则按目标尺寸拉伸指定裁剪区。
- 在已有可读画面的时机调用。WebGL 未保留绘图缓冲时，应在渲染后同一帧导出。库不会改变渲染器的上下文选项。[火把地牢](../../apps/wevu-graphics-games/src/games/dungeon.ts)生成 5:4 的棋盘预览，导出失败时保留普通转发卡片。

H5／App WebView 用同一个 `captureCanvas()`，显式选择图片字节，而非小游戏的临时路径：

```ts
const image = await captureCanvas(canvas, {
  as: 'blob',
  output: { width: 500, height: 400 },
})
```

普通画布用 `HTMLCanvasElement.toBlob()`，`context.createOffscreenCanvas()` 返回的原生离屏画布用 [`OffscreenCanvas.convertToBlob()`](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas/convertToBlob)，两者都返回 `Blob`。`frame`、`viewport`、缩放和裁剪规则一致；无需裁剪或缩放时直接编码原画布。库不创建对象 URL、不发起下载。若业务用 `URL.createObjectURL(image)` 预览，预览结束后自行释放。浏览器不允许读取受跨域污染的画布时，请求会拒绝，不会返回空白图掩盖错误。

小图预览可用 `await captureCanvas(canvas, { as: 'data-url' })`，直接按宿主默认格式编码整张画布。也可以传与 Blob 和临时文件相同的 `viewport`、`frame`、`output`，例如把游戏中的一块逻辑区域缩成 96×64 像素：

```ts
const preview = await captureCanvas(canvas, {
  as: 'data-url',
  viewport: { width: 360, height: 720 },
  frame: { x: 60, y: 190, width: 240, height: 160 },
  output: { width: 96, height: 64 },
})
```

H5／App WebView 的普通 Canvas 始终优先在所属文档中创建未挂载的 2D 画布；不需变换且源画布可编码时直接读取原画面。没有文档的小游戏画布可传 `createOffscreenCanvas: context.createOffscreenCanvas`，前提是新画布既能用 `drawImage()` 读取源画布，也支持 `toDataURL()`。[微信小游戏](https://developers.weixin.qq.com/minigame/dev/api/render/canvas/Canvas.toDataURL.html) 2.11.0 起和[京东小游戏](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/2992)的文档列出了 Canvas 编码接口，仍需验证对应设备上的离屏画布。其他宿主缺少相关能力时请求会拒绝，不伪造路径。浏览器原生 `OffscreenCanvas` 可直接用 `blob`，或提供能编码的中转画布来生成预览；大图或指定格式／画质优先用 Blob 或临时文件。预览字符串不是小游戏的分享封面文件。

`input` 收到 `start`、`move`、`end` 或 `cancel`，坐标为逻辑像素。默认只跟踪主触点，另一根手指不会抢占拖动；只需要点击的游戏处理 `start` 即可（例如[赛车](../../apps/wevu-graphics-games/src/games/kart.ts)的按钮也可拖动和松手）。需要双指缩放、虚拟摇杆同时开火等组合交互时，在 `createGame` 返回的对象上设置 `multiTouch: true`，按 [`Touch.identifier`](https://developers.weixin.qq.com/minigame/dev/api/device/touch-event/Touch.html) 对应的 `pointerId` 独立追踪触点。游戏自己决定怎么解释手势，[靶场对抗](../../apps/wevu-graphics-games/src/games/training.ts)用它处理同时按下的多个靶格。

需要拖动或压力输入时，`input(kind, x, y, pointerId, touch)` 的第五个参数包含 `startX/startY`（按下位置）、`deltaX/deltaY`（自上次事件的移动量）和微信原生的 `timeStamp`、`force`。宿主未上报的字段会省略，不把缺失值当作 `0`；`startMiniGame` 总是传入详情，手动调用 `input` 时可省略。赛车用按下时的高度定位方向控制区，拖离按钮也能继续转向。手势、阈值与拾取仍由应用决定。

如果同一画布要区分轻点与拖动，可把 `createDragGesture({ threshold: 8, onDrag, onTap })` 返回的函数接到 `@wevu/pixijs/game` 的 `input`。它只跟踪第一个触点，达到阈值后报告位移，正常抬起且未拖动才触发轻点；微信 [`wx.onTouchCancel`](https://developers.weixin.qq.com/minigame/dev/api/device/touch-event/wx.onTouchCancel.html) 等取消事件不会触发动作。库不接管镜头、动画或刷新。

按钮、菜单及棋子等需要等抬起再确认的操作，可把 `createTapGesture()` 接给 `input`：

```ts
const pick = stage.hitTest.bind(stage)
const input = createTapGesture({
  pick,
  onTap: target => actions.get(target)?.(),
})
```

`pick` 只做命中查询，在按下和有效抬起时调用。返回同一个节点或业务标识才算点击；未命中返回 `undefined`，玩法状态在 `onTap` 中更新。默认任一次移动达到 8 个逻辑像素就放弃本次点击，可调 `threshold`；设为 `Infinity` 只比较目标。启用 `multiTouch` 时各 `pointerId` 独立；取消不会触发。无需绑定 DOM 事件，游戏可以使用自己的拾取规则。每个游戏实例创建自己的手势。

需要显示按压状态时，传 `onPressChange(target, pressed, pointerId)`。按下命中目标时收到 `true`；达到拖动阈值、抬起或收到取消时收到一次 `false`。抬起时先用按压状态下的形状做命中查询，再清除反馈；只有有效轻点才会随后执行 `onTap`。可在反馈回调里改颜色或显示提示，再用当前场景的 `invalidate()` 请求重绘。与 [PixiJS 的 pointerdown、pointerupoutside 和 pointertap](https://github.com/pixijs/pixijs/blob/v8.16.0/src/events/EventBoundary.ts) 一样，按压状态和操作确认分开；App WebView、H5 和微信、抖音、支付宝、小红书等入口沿用已有的触点归一化。《火把地牢》的重开按钮与《浮阶谜径》的机关使用同一套回调。

需要同时计算多个触点时，可启用 `multiTouch: true` 并实现 `touchInput({ kind, touches, changedTouches, timeStamp })`。每次微信 [`wx.onTouchMove`](https://developers.weixin.qq.com/minigame/dev/api/device/touch-event/wx.onTouchMove.html) 等原生事件只发一批：`touches` 是更新后的游戏逻辑坐标，`changedTouches` 含这批变动（包括已抬起或取消的触点）。`input` 仍可独立使用，也可同时订阅。正常输入先派发逐指的 `input`，再发整批；切后台、布局变化或宿主未指明取消触点时，整批取消先发，避免旧手势残留。

可直接把 `createTapGesture()` 的返回值交给 `input`。手工转发时，把原始 `details` 作为手势的第五个参数；在 `touchInput` 里遍历 `changedTouches` 时则传原始 `frame`。这样，即使反馈回调同步切后台、关闭场景、改变布局或收到宿主取消，未确认的轻点也不会执行，不需要再订阅平台事件。

启用 `multiTouch: true` 后，可用 `touchInput: createPinchGesture({ onPinch, onPinchStart, singleInput })`。`onPinch(scale, centerX, centerY)` 给出相对双指初始距离的倍率和当前中心。用 `onTransform(scale, centerX, centerY, rotationDelta)` **替代** `onPinch`，可同时收到本次移动的转角（弧度，顺时针为正，取最短角度）；触点重合或刚分开时转角为 `0`，避免方向跳变。为兼容共享配置，如果提供了 `onPinch`，它仍优先。回调不移动节点、不修改相机、不安排刷新；应用可以只用自己需要的数值。

正常抬手也会补报尚未上报的缩放、中心和转角；以宿主提供的结束坐标为准，例如微信的 [`wx.onTouchEnd`](https://developers.weixin.qq.com/minigame/dev/api/device/touch-event/wx.onTouchEnd.html)。抬手坐标没变时不会重复回调；取消不会补报，也不会变成单指轻点。

`singleInput: createDragGesture(...)` 可保留单指轻点和拖动：第二指接管时取消单指，全部抬起后才开始下一次单指操作。[《榫卯营造》](../../apps/wevu-graphics-games/src/games/architecture.ts)用同一个回调实现双指缩放和旋转，仍支持单指绕看、轻点重开和 PC 滚轮。

需要按方向走格、翻页或切换视角时，为每个小游戏或 Canvas 分别创建 `createSwipeGesture({ onSwipe })`，用作小游戏的 `input`，或传给普通页面的 `surface.bindTouch({ input })`。两个入口分别从 `@wevu/pixijs/game` 和 `@wevu/pixijs` 导入：

```ts
const input = createSwipeGesture({
  threshold: 24,
  onSwipe: direction => moveOneTile(direction),
})
```

只跟踪首指，抬起时用按下到抬起的净位移判定 `left`、`right`、`up`、`down`；主轴至少移动 24 个逻辑像素，两个轴相同时取水平方向。途中经过阈值但又移回起点，不算滑动；取消不会触发，第二指不会接管。回调还可读取 `pointerId`，不需要读取宿主时间戳或设备像素比。参考 [PixiJS EventBoundary](https://github.com/pixijs/pixijs/blob/v8.16.0/src/events/EventBoundary.ts) 对按下、抬起与命中的分层；[微信](https://developers.weixin.qq.com/minigame/dev/api/device/touch-event/wx.onTouchEnd.html)、[抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/foundation/system/click-event/tt-on-touch-end)、[支付宝](https://opendocs.alipay.com/mini-game/08ux41?pathHash=3a6b61f2)和[小红书](https://miniapp.xiaohongshu.com/doc/DC014626)的结束事件差异由宿主适配层处理。支付宝以抬手前最后一个可用坐标为准。普通页面仍须按其 Canvas 能力绑定触控事件。

若玩法不依赖触点事件就换关、重开，或由另一种控制方式先改变位置，可调用 `input.reset()` 丢弃仍按住的滑动，避免旧手势应用到新状态。

切后台或逻辑布局变化（窗口宽高、玩法缩放或安全区）会取消当前触点，避免把旧手势带入新布局；切后台还会暂停帧循环。仅设备像素比改变时，画布按新倍率重绘，按住的触点仍可正常移动和抬起。返回的停止函数释放帧循环和宿主监听。不需要触摸，或者项目已自行处理原生触摸时，不实现 `input` 和 `touchInput`，库不会注册触摸监听。需要自定义宿主或测试时钟，可传入 `host` 和 `clock`，不需要注册全局适配器。

实体键盘统一用 `keyInput(kind, event)`。按下为 `down`，松开为 `up`，失去输入时为 `cancel`。用 `event.code` 判断物理键位，用 `event.key` 读取当前键值；`event.repeat` 区分长按。切后台会取消仍按住的键，按键映射和重复策略由玩法决定。未实现 `keyInput` 或宿主缺少完整的注册、解绑接口时不监听，不影响触控。

H5 给游戏画布加 `tabindex="0"` 及可理解的标签，例如 `<canvas tabindex="0" aria-label="弯道冲线"></canvas>`。玩家用 Tab 或点击聚焦后才会收到[浏览器键盘事件](https://www.w3.org/TR/uievents/#events-keyboardevents)；画布或窗口失焦会取消仍按住的键。库不抢焦点、不拦截浏览器默认操作，也不会读取其他输入框。App WebView 是否转发实体键盘事件取决于容器，未做真机验收。

微信 PC 使用 [`wx.onKeyDown`](https://developers.weixin.qq.com/minigame/dev/api/device/keyboard/wx.onKeyDown.html) 和 `wx.onKeyUp`（基础库 3.6.0+）；先点击前台游戏窗口才会收到按键。抖音使用[官方 PC 键盘接口](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/open-ability/pc-game/game-tutorial#能力支持)（基础库 3.54.0+），不会在移动端尝试注册。[《弯道冲线》](../../apps/wevu-graphics-games/src/games/kart.ts)的同一份 `keyInput` 用方向键或 A/W/D 换道，结算时按 Enter 重开。

自定义宿主的按下和松开若提供时间戳，应使用同一时钟。可成对实现 `onKeyBlur`、`offKeyBlur` 以转发独立的键盘失焦通知，不用把失焦模拟成切后台。

在 `frame()` 内调用 `getGamepads()` 即可读手柄。`startWebGame` 使用画布所在文档的 [`navigator.getGamepads()`](https://w3c.github.io/gamepad/#dom-navigator-getgamepads)，不需要自己注入宿主；微信 PC 使用 [`wx.getGamepads()`](https://developers.weixin.qq.com/minigame/dev/api/device/gamepad/wx.getGamepads.html)（基础库 3.6.4 起，官方列出 Windows 微信支持）。自定义宿主仍可用 `startMiniGame(create, { readGamepads })`。

手柄只在前台、调用时读取。宿主不支持时返回空列表；保留原始槽位、设备编号、摇杆轴和按键值，不自动建立帧循环、不合成键盘或触控，也不限制按键映射。底层可能复用对象，跨帧比较请保存需要的数值。[《弯道冲线》](../../apps/wevu-graphics-games/src/games/kart.ts)用左摇杆或方向键换道，标准布局的确认键开赛或重开；触控和键盘优先，新连接或回到前台时不会把已经按住的方向当作新操作。

浏览器可能要等玩家实际操作手柄后才会暴露设备；库不模拟用户输入。断开后的槽位仍可能保留 `null`，用 `getGamepads().find(pad => pad?.connected)` 找已连接的设备。宿主不支持、页面在后台或权限策略禁止时返回空列表。内嵌页面按浏览器的 `gamepad` 权限策略配置；App WebView 是否能读取外接手柄取决于容器和系统，未做实体手柄验收。

倾斜、平衡或体感玩法可声明 `accelerometer: { interval: 'game', onSample({ x, y, z }) { … } }`。微信、抖音移动端、支付宝和京东使用各自的原生传感器，要求完整的启动、停止、监听和解绑接口。H5／App WebView 使用画布所属窗口的浏览器运动事件。两类入口都只在前台交付采样，切后台或停局会停止本局采样；没有可用数据时，键盘和触控仍可用。

| 宿主 | 频率与限制 |
| --- | --- |
| 微信 | [`wx.startAccelerometer`](https://developers.weixin.qq.com/minigame/dev/api/device/accelerometer/wx.startAccelerometer.html) 支持 `game`、`ui`、`normal`；要求 [`wx.offAccelerometerChange`](https://developers.weixin.qq.com/minigame/dev/api/device/accelerometer/wx.offAccelerometerChange.html)（2.9.3+） |
| 抖音 | [`tt.onAccelerometerChange`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/device/jerkmeter/tt-on-accelerometer-change) 固定约 5 次/秒，不传 `interval`，要求 [`tt.offAccelerometerChange`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/device/jerkmeter/tt-off-accelerometer-change)（1.94.0+）；PC 不调用 |
| 支付宝 | [`my.startAccelerometer`](https://opendocs.alipay.com/mini-game/6006566c_my.startAccelerometer?pathHash=058705c5) 支持 `game`、`ui`、`normal`（2.1.57+）；文档注明开发者工具不支持 |
| 京东 | [加速度计](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/3226)支持 `game`、`ui`、`normal`（京东 App 13.2.0+）；解绑传回同一个回调 |
| H5／App WebView | 安全上下文内监听 [`devicemotion`](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicemotion_event)，读取 `accelerationIncludingGravity`（m/s²）；采样频率由浏览器决定，忽略 `interval` |

`onSample` 接收原始三轴快照，不换算单位、滤波、转轴或请求绘制。各宿主的量纲可能不同，例如[支付宝](https://opendocs.alipay.com/mini-game/08ujw7?pathHash=92c9bd73)报告 m/s²。《弯道冲线》按横向分量占总加速度的比例换道，不依赖宿主的数值刻度；按住触屏或键盘时优先手动控制。同一原生 SDK 的多局游戏共用传感器，最后一局结束采样时才停止硬件。

若浏览器提供 [`DeviceMotionEvent.requestPermission()`](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/requestPermission_static)，由应用在「启用体感」按钮的点击回调里请求，库不会自动弹出授权。只有三个轴都有有效数据时才会调用 `onSample`；没有传感器、未授权或 App WebView 不转发事件时，继续使用触控或键盘，无需切换玩法实现。

鼠标悬停、按下和松开共用玩法接口 `mouseInput: { move({ x, y }) { … }, down({ button }) { … }, up({ button }) { … } }`，只声明需要的回调。微信 PC 对接 [`wx.onMouseMove/Down/Up`](https://developers.weixin.qq.com/minigame/dev/api/device/mouse-event/wx.onMouseMove.html)，抖音 PC 对接 [`tt.onMouseMove/Down/Up`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/device/mouse/tt-on-mouse-move)（3.54.0+）。抖音移动端不注册。同一动作只需要对应的一对 `on`/`off` 接口；停止时只移除本游戏的监听。

H5 用画布的 [Pointer Events](https://w3c.github.io/pointerevents/#chorded-button-interactions)，不把触屏或手写笔当成鼠标。从画布按下后，在当前窗口内移出画布仍可收到移动和松开（只派发给操作开始的游戏）。失焦、切后台、浏览器取消或停止时结束跟踪，不伪造 `up`。App WebView 是否转发实体鼠标事件取决于容器，未做真机验收。

`x`、`y` 和触控共用游戏逻辑坐标；`movementX/Y`、`button` 和 `timeStamp` 保留宿主值（`button` 的 0/1/2 分别为左/中/右）。库不自动重绘，也不改变现有 `input`／`touchInput` 路径：H5 鼠标主键仍可操作只支持触控的游戏。若同时监听两条路径，同一个玩法动作只在一条路径处理。[《榫卯营造》](../../apps/wevu-graphics-games/src/games/architecture.ts)用鼠标移动高亮下一件构件，安装仍由原来的触控处理，不会安装两次。

需要滚轮时，在玩法返回对象上实现 `wheelInput({ x, y, deltaY, deltaMode })`。H5、微信 PC（[`wx.onWheel`](https://developers.weixin.qq.com/minigame/dev/api/device/wheel-event/wx.onWheel.html) / [`wx.offWheel`](https://developers.weixin.qq.com/minigame/dev/api/device/wheel-event/wx.offWheel.html)）和抖音 PC（[`tt.onWheel`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/device/wheel/tt-on-wheel) / [`tt.offWheel`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/device/wheel/tt-off-wheel)，基础库 3.54.0+）共用这一回调。

类似 [PixiJS EventSystem](https://github.com/pixijs/pixijs/blob/v8.16.0/src/events/EventSystem.ts)，库将 `x`、`y` 换算为游戏逻辑坐标，保留 `deltaX/Y/Z` 和宿主时间戳，不把滚动量乘上 DPR。浏览器提供 [`deltaMode`](https://developer.mozilla.org/en-US/docs/Web/API/WheelEvent/deltaMode)：`0` 像素、`1` 行、`2` 页；微信、抖音没有明示单位时省略它，玩法不要猜测刻度或单位。

H5 仅派发指针位于当前画布内的滚轮事件，不拦截页面滚动，带 Ctrl 或 Meta 的滚轮保留给浏览器。后台不派发、不补发，不模拟触摸或自动请求下一帧。未实现回调或宿主缺少完整监听对时不注册；抖音移动端不调用 PC 监听接口。

[《榫卯营造》](../../apps/wevu-graphics-games/src/games/architecture.ts)通关后可滚动查看建筑细节，重新开局恢复默认镜头。缩放范围、灵敏度与如何处理横向滚动由游戏决定。

连续动画无需配置。回合制、解谜等玩法可以返回 `frameMode: 'on-demand'`，然后在状态改变时调用启动回调第二个参数里的 `invalidate()`。库合并待执行的请求，并在首屏、窗口尺寸变化或游戏回到前台时自动补一帧；切到后台前已取出的旧回调即使晚到，也不会绘制或接管新帧。触摸本身不强制重绘，异步加载同样可以主动请求。自定义渲染器和 `clock` 仍然可用。

短动画可注册 `context.onFrame(update)`，类似 [PixiJS `TickerPlugin`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/app/TickerPlugin.ts) 在绘制前更新。更新接收与 `frame(seconds)` 相同的时间差，不创建独立定时器。按需模式下动画会唤醒游戏，并在仍有更新时保持运行；返回 `false` 或调用注册返回的取消函数可移除更新，最后一次更新的结果仍由当帧绘制。更新中新增的订阅从下一帧开始，后台不推进，停局清理全部订阅。

```ts
// 按业务需要更新；精灵帧动画可直接使用上文的 ticker 选项。
let elapsed = 0
const cancel = context.onFrame((seconds) => {
  elapsed += seconds
  cube.rotation[1] = Math.min(elapsed, 1) * Math.PI / 2
  if (elapsed >= 1) {
    return false
  }
})
// 提前离开当前关卡时可调用 cancel()。
```

[《浮阶谜径》](../../apps/wevu-graphics-games/src/games/monument.ts)用帧订阅推进 3D 走桥，并在重开时取消。窗口、输入、素材仍由选定的小游戏或 H5／App WebView 入口适配。

**每局限帧**：在 `createGame()` 返回的对象上写 `maxFrameRate: 30`，同一份玩法可在 H5、App WebView 和原生小游戏使用。值须为至少 1 的有限数字，启动时读取。它限制连续 `frame()` 的平均频率，不保证每两帧的间距完全相同，不修改宿主的 `requestAnimationFrame`，也不影响按需重绘。实际布局变化和回前台会在下一宿主帧立即重画；宿主慢于目标时不追帧。

**每局像素上限**：在同一个返回对象上写 `maxPixelRatio: 1.5`，用 `resize({ width, height, pixelRatio })` 收到的倍率调整渲染器。类似 [PixiJS `ViewSystem.resolution`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/rendering/renderers/shared/view/ViewSystem.ts)，画布缓冲区和逻辑坐标是两回事。值须为正有限数，启动时读取；低于上限的设备不会被放大。该字段只会进一步降低宿主布局算出的像素倍率（包括显式布局与微信启动选项），不改变逻辑宽高、触点或安全区。六个原生小游戏入口和 H5／App WebView 均复用此规则，无需在启动代码中写平台分支。

上限相对于**窗口逻辑像素**。短屏布局若把玩法逻辑宽高放大两倍，`resize()` 收到的像素倍率会再减半，两者相乘仍得到正确的画布缓冲区大小。

需要改变**原生宿主**的动画帧回调频率时，仍可用 `startMiniGame(createGame, { preferredFrameRate: 30 })`。使用默认时钟且宿主支持时，启动后调用一次微信 [`wx.setPreferredFramesPerSecond`](https://developers.weixin.qq.com/minigame/dev/api/render/frame/wx.setPreferredFramesPerSecond.html)，有效范围 1–60。不保证设备达到指定帧率；宿主不支持时仍按原有频率运行。该设置作用于宿主，不随单个游戏停止自动重置；项目已管理帧率时不要传这个选项，或传自己的 `clock`。

`frame(seconds)` 接收两次实际绘制之间的实测时间差，不根据目标帧率伪造时间。默认优先使用标准 `performance.now()` 毫秒时钟，宿主不提供时沿用 `Date.now()`。微信小游戏的性能分析接口 `wx.getPerformance().now()` 返回微秒，不会自动接入；自定义 `clock.now()` 仍应返回毫秒。时间差默认上限为 0.05 秒；限帧或设定较低的 `preferredFrameRate` 后，默认上限至少容纳一个预期间隔。可用 `maxFrameDelta` 显式指定秒数上限（`Infinity` 不截断）。首帧、回前台及按需唤醒仍以零时间差开始。

时钟若暂时返回 `NaN` 或无穷值，库仍允许刷新画面，但不推进游戏或页面动画；下一有效样本重新建立计时基准，不补算异常期间的时间。不要在运行中混用系统时间和相对时间。

物理、碰撞等需要固定步长时，可在现有 `frame(seconds)` 内用 `createFixedStep()`，不另起定时器：

```ts
import { createFixedStep } from '@wevu/pixijs/game'

const physics = createFixedStep(updatePhysics, { step: 1 / 60, maxSteps: 5 })
return {
  resize,
  frame(seconds) {
    const alpha = physics.advance(seconds)
    draw(alpha)
  },
}
```

`updatePhysics` 每次收到相同的秒数；两帧之间不足一步的时间会累积。单帧超出 `maxSteps` 时丢弃额外整步，只留下不足一步的余量。用返回的 `[0, 1)` 比例在上一个和当前固定步状态之间插值，例如 `sprite.x = previousX + (x - previousX) * alpha`；只在绘制时用插值结果，不把它写回碰撞或计分。前后两个状态相同可以跳过这次更新；重开或瞬移时对齐两个状态，避免画面补播旧位置。换关或重开可 `reset()`，在更新中重置也会停止当前帧剩余的模拟步。

参考 [PixiJS `Ticker.update()`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/ticker/Ticker.ts#L642-L700) 对实测时间和步长限制的处理，该工具只消费传入的秒差，不改变宿主帧率设置、首帧或后台规则。[《弯道冲线》](../../apps/wevu-graphics-games/src/games/kart.ts)的碰撞与计分用固定步，车身、按键位置和镜头共用插值后的画面位置；撞车或冲线直接绘制最终状态。

在游戏初始化时用 `loadImage('assets/torch.png')` 加载包内图片。默认用微信 [`wx.createImage()`](https://developers.weixin.qq.com/minigame/dev/api/render/image/wx.createImage.html)，等待 [`Image.onload`](https://developers.weixin.qq.com/minigame/dev/api/render/image/Image.html) 后返回原图，可直接交给 `stage.sprite(image)` 或用作 3D 纹理。

显式加载远程图片用 `loadImage({ url })`，可和包内路径放进同一个候选列表：

```ts
const image = await context.loadImage([
  { url: 'https://assets.example/torch.webp' },
  'assets/torch.png',
])
```

原生小游戏先下载 HTTPS 图片，再把宿主返回的临时路径交给图片解码；H5／App WebView 直接用浏览器的图片解码和 CORS，不生成临时路径。宿主实际加载失败才尝试下一项，同一来源只尝试一次，成功就返回原图。单字符串仍按原规则原样交给宿主；字符串与 `{ url }` 的缓存分开。全部失败时，`error.cause` 按尝试顺序保留各次错误，原生下载的 HTTP 错误包含 `statusCode`。库不探测格式、绕过域名限制或重复尝试失败候选。

如果离开场景时需要取消，加载时传 `loadImage(source, { signal: controller.signal })`，离开时调用 [`controller.abort()`](#按需加载小游戏分包)。取消只拒绝本次等待，也不再尝试后续候选图。已经开始的共享下载或解码会继续，其他调用仍能取得原图，已经交付的图片不受影响。

已有自己的资源系统时，可在 `startMiniGame` 提供 `loadImage(path)` 解码本地路径（含原生下载的临时文件），或 `loadRemoteImage(url)` 直接解码显式 HTTPS 图片。两者都返回目标画布可直接绘制的已解码对象，不会再调用原生图片工厂。相同来源共享加载，失败不缓存。停止后取消支持中止的下载、拒绝未完成的加载并清空本局缓存，不销毁已交付给场景的图片。

需要下载后自行处理宿主临时文件时，使用 `downloadAsset(url)`。

微信、抖音、支付宝、百度、京东和小红书使用各自的原生下载接口：[`wx.downloadFile`](https://developers.weixin.qq.com/minigame/dev/api/network/download/wx.downloadFile.html)、[`tt.downloadFile`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/network/download/tt-download-file)、[`my.downloadFile`](https://opendocs.alipay.com/mini-game/08uo7r)、[`swan.downloadFile`](https://smartprogram.baidu.com/docs/game/api/net/downloadFile/)、[`jd.downloadFile`](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/2995) 或 [`xhs.downloadFile`](https://miniapp.xiaohongshu.com/doc/DC597780)。项目仍需遵守目标宿主的下载域名规定。宿主报告非 2xx HTTP 状态时，用 `MiniGameDownloadHttpError`（带 `statusCode`）拒绝；支付宝从 `fail` 报告的 HTTP 错误保留原始响应于 `error.cause`。未报告 HTTP 错误状态的原生失败原样传出。临时路径由宿主管理，不保证跨启动；库不自动持久保存、删文件、重试或复用请求。

| 选项 | 支持范围 |
| --- | --- |
| `header`、`signal` | 上述六个宿主共用；`signal` 至少可取消等待 |
| `onProgress` | 仅当宿主返回可监听进度的下载任务时报告，数值保持原样 |
| `filePath` | 微信、支付宝、百度、京东、小红书；省略时返回临时路径 |
| `timeout` | 微信、支付宝、小红书、抖音（抖音基础库 3.83.0+）；使用宿主超时机制 |
| `enableHttp2`、`enableQuic` | 微信；其他原生入口会拒绝这些选项，不默默忽略 |

支付宝只在 HTTP 200 时调用原生 `success`；旧基础库可能只返回 `apFilePath` 而省略 `statusCode`，库仍会返回该临时路径。指定写入路径、超时和原生取消的最低版本见支付宝文档。

京东要求 HTTPS，请求头不能设置 `Referer`，单次下载上限为 50 MB。京东回调 `success` 不代表 HTTP 成功，仍会检查 `statusCode`；`timeout`、`enableHttp2`、`enableQuic` 不受支持。

小红书小游戏没有公开可监听进度或中止传输的下载任务。`signal` 或停局会结束等待并忽略晚到回调，宿主传输和临时文件由平台管理。小红书入口没有接入文件读取，因此 `loadJson({ url })`、`loadText({ url })` 和 `loadBytes({ url })` 会在请求前拒绝；远程图片不受此限制。

游戏停止或 `signal` 取消时，拒绝在途 Promise 并停止派发进度；宿主提供 `abort()` 时中止原生任务。自定义宿主可只实现 `host.downloadFile`；原生任务没有进度解绑方法时，库仍会在结算后断开玩法回调。`downloadAsset` 不在 H5／App WebView 伪造本地路径。

游戏初始化时从上下文调用 `createPath2D()`。微信设备使用 [`wx.createPath2D`](https://developers.weixin.qq.com/minigame/dev/api/render/canvas/wx.createPath2D.html)（小游戏基础库 2.24.6 起）；微信开发者工具使用模拟器的全局 `Path2D`，避免调用底层构造器不可用的 SDK 工厂。用 `moveTo`、`arc` 或贝塞尔曲线构建一次，传给 `stage.path()`。宿主不支持或创建失败时返回 `undefined`，游戏可改用精灵或矩形。自定义 `host.createPath2D` 仍使用自己的工厂。[《火把地牢》](../../apps/wevu-graphics-games/src/games/dungeon.ts)以矢量火焰等待图集加载，没有路径能力时仍可游玩。

自定义 Canvas 字体用 `await loadFont('assets/ember-digits.ttf')`；远程字体可用 `await loadFont({ url: 'https://assets.example/ember-digits.ttf' })`。成功返回可用于 `ctx.font` 的字体名；不支持或原生未能注册时返回 `null`，可继续用系统字体。下载和 Web 解码失败会拒绝。相同来源共享成功或进行中的请求，失败不缓存。

和 `loadImage()` 一样，字体可以按优先顺序提供候选；不需要检查平台或声明格式优先级：

```ts
const family = await context.loadFont([
  { url: 'https://assets.example/title.woff2' },
  'assets/title.ttf',
])
```

每个来源只尝试一次，采用首个成功注册的字体；远程不受宿主支持、返回 `null` 或加载失败时继续尝试下一项。如果没有候选成功，只有全部返回 `null` 才会返回 `null`，玩法可改用系统字体；否则拒绝，并在 `error.cause` 中按尝试顺序保留错误。候选需在任何请求发出前通过校验；停局不会启动下一个候选。

远程字体在微信和抖音先下载，再把临时路径传给 [`wx.loadFont`](https://developers.weixin.qq.com/minigame/dev/api/render/font/wx.loadFont.html) 或 [`tt.loadFont`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/drawing/font/tt-load-font)。H5／App WebView 使用 Fetch 和 [`FontFace`](https://developer.mozilla.org/en-US/docs/Web/API/FontFace)。支付宝、百度和京东暂不接入远程字体，原有包内字体行为不变。仍需配置下载域名或 CORS。

自定义宿主可为 `startMiniGame` 提供 `loadFont(path)` 或 `loadRemoteFont(url)`，各自替换字符串路径或显式 HTTPS 来源。原生 `loadFont` 确认接受下载临时路径的自定义宿主也可设置 `host.supportsDownloadedFonts`。停止时拒绝尚未完成的请求；已经注册的原生字体不会被卸载，Web 只移除当前局注册的字体。按需绘制的游戏切换 `ctx.font` 后自行调用 `invalidate()`。[《火把地牢》](../../apps/wevu-graphics-games/src/games/dungeon.ts)用包内字体绘制火光读数。

用 `await context.loadText('assets/dialogue.txt')` 读取对白、文本关卡或 GLSL 源码。返回 UTF-8 字符串，去掉文件开头的 BOM，保留空格和换行；库不解析、不执行，也不缓存内容。字符串参数沿用现有规则：H5／App WebView 按页面的资源基准 URL 读取，原生小游戏接受代码包路径或宿主本地路径。

用 `await loadJson('assets/market.json')` 读取结构化素材，返回 `unknown`；第二个参数可传同步或异步解码器，校验数据并推断结果类型。微信小游戏默认通过 [`wx.getFileSystemManager()`](https://developers.weixin.qq.com/minigame/dev/api/file/wx.getFileSystemManager.html) 的 [`readFile`](https://developers.weixin.qq.com/minigame/dev/api/file/FileSystemManager.readFile.html) 异步读 UTF-8。代码包路径从包根写起（如 `assets/market.json`，不是 `./assets/market.json`）。读取、解析和校验错误原样拒绝。

同一局并发读取同一路径时，`loadText()` 和 `loadJson()` 共用一次底层读取，不用调用方自行缓存 Promise。本地路径与 `{ url }` 分开；每次 `loadJson()` 独立解析和校验，修改返回对象不会影响另一个调用。读取完成或失败后不保留内容；下一次调用重新读取。

离开关卡时，可以用同一个 `createGameAbortController()` 取消三种文件读取；也接受标准 `AbortSignal`。信号只取消当前等待，不中止已启动的下载、读取或异步解码，不影响同路径的其他调用。若取消时 JSON 解码还没开始，就不会再调用解码器。

原生远程文本和 JSON 下载结束时，如果已经没有调用在等待，就不再读取临时文件；若有新的或仍在等待的调用，则继续共用这次下载。

```ts
const { signal, abort } = createGameAbortController()
const intro = context.loadText('assets/dialogue.txt', { signal })
const level = context.loadJson('assets/level.json', decodeLevel, { signal })
const header = context.loadBytes('assets/level.bin', { position: 8, length: 16, signal })
// 离开关卡时调用 abort()；这些未完成的 Promise 会拒绝。
```

无需解码器时用 `context.loadJson('assets/level.json', { signal })`。

同一份玩法显式读取远程文本或关卡 JSON 时，传入绝对 HTTPS 地址：

```ts
const level = await context.loadJson({ url: 'https://assets.example/level.json' }, decodeLevel)
const intro = await context.loadText({ url: 'https://assets.example/intro.txt' })
```

微信、抖音、支付宝、百度和京东先用各自的小游戏下载接口取得临时路径，再读文本；H5／App WebView 使用 Fetch，不生成临时路径。仍受宿主合法下载域名或浏览器 CORS 约束；已知的非 2xx HTTP 状态通过 `MiniGameDownloadHttpError.statusCode` 返回。库不缓存、不重试、不保存临时文件。停局会拒绝未完成的加载，并在宿主支持时中止下载或 Fetch。
为兼容没有 `URL` 构造器的小游戏，`{ url }` 使用 ASCII 主机名或标准 IPv4 地址，可带端口，不接受内嵌账号密码。跨端部署建议使用已配置的 HTTPS 域名。

已有虚拟文件系统或测试数据时，可为 `startMiniGame` 提供 `readAssetText(path)`，同步或异步读取本地路径（包括原生下载产生的临时路径）；`readRemoteAssetText(url)` 则替换显式远程文本来源。停止游戏后不会再开始文件读取或 JSON 校验；原生读取无取消句柄时忽略迟到的结果。[《章鱼行情》](../../apps/wevu-graphics-games/src/games/anime.ts)读取包内价格表，读取失败仍可用默认价格玩；首笔成交或切换到下一天后，迟到的价格表留到下一轮采用。

网格、地图或自定义二进制素材用 `await loadBytes('assets/level.bin')` 读取 `ArrayBuffer`。远程素材和文本一样传 `{ url }`，不用自行处理临时文件：

```ts
const header = await context.loadBytes({ url: 'https://assets.example/level.bin' }, { position: 8, length: 16 })
```

上例跳过开头 8 字节，读取 16 字节。小游戏先下载完整素材；微信等支持区间读取的宿主在临时文件上直接读区间，其他宿主读完整文件后再切片。H5／App WebView 指定 `length` 时，在浏览器提供响应流的情况下，拿到所需字节就返回，不等待剩余内容；省略 `length` 则读到文件末尾。不发送 HTTP `Range` 请求，不转 Base64，也不缓存或解码。已知 HTTP 错误、域名权限和停止行为与远程文本相同。

已有二进制资源系统的项目可在 `startMiniGame` 提供 `readAssetBytes(path, range)`，用于本地路径及原生下载的临时路径；`readRemoteAssetBytes(url, range)` 可直接替换显式远程来源。若自定义宿主的 `readFile` 只支持文本，使用 `loadBytes` 时须提供相应的二进制读取器。停止时会拒绝未完成的读取并忽略晚到的回调。微信的 [`FileSystemManager.readFile`](https://developers.weixin.qq.com/minigame/dev/api/file/FileSystemManager.readFile.html) 区间读取依赖基础库 2.10.0+。

收到[微信](https://developers.weixin.qq.com/minigame/dev/api/device/memory/wx.onMemoryWarning.html)或[支付宝](https://opendocs.alipay.com/mini-game/2b435749_my.onMemoryWarning?pathHash=51ce35c1)小游戏内存告警时，库先清除本局已解码的图片缓存。告警前开始的加载仍然完成并交付，但不重新进入缓存。场景持有的图片、GPU 纹理和游戏进度都不受影响。

玩法可再实现 `memoryWarning({ level })` 降低画质或卸载场景纹理。Android 可提供 `5`、`10`、`15`，未提供等级时 `level` 为 `undefined`。宿主须同时支持注册和解绑；关闭图片缓存且没有回调时不监听。前后台均可收到，停局只移除本局监听。支付宝文档列出的主体是企业，基础库要求为 2.1.51+；未提供原生告警的宿主保持原有缓存规则。

`clearImageCache(source?)` 只移除本局已解码的缓存项，返回实际移除数。可直接复用 `loadImage()` 的路径、`{ url }` 或候选列表，不必记录哪个候选加载成功。重复项只计一次，空列表不清理，省略参数才清除整局图片缓存。

六个小游戏、H5 和 App WebView 都可用 `{ maxCachedImages: 32, maxCachedImageBytes: 8 * 1024 ** 2 }` 设置图片缓存预算（已有画布时与 `canvas` 一起传）。普通 Canvas 页面可把同样的选项传给 `useGraphicsPage()`，上限按每个已挂载场景独立计算。两项都须是非负安全整数；任一项为 `0` 时只合并在途请求，省略的上限不生效。小游戏的本地和 HTTPS 图片共用预算，优先保留最近经 `loadImage()` 读取的图片。

字节预算按「原图宽 × 原图高 × 4」估算，不使用压缩后文件大小、画布 DPR 或精灵展示尺寸。[微信](https://developers.weixin.qq.com/minigame/dev/api/render/image/Image.html)、[抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/drawing/picture/tt-create-image)和[支付宝](https://opendocs.alipay.com/mini-game/091ukq)使用现有图片对象的尺寸，H5／App WebView 优先读 DOM 图片的原始尺寸；不会为估算调用额外的宿主 API。单张超预算或无法取到尺寸的图片仍正常交付，但不进有限字节缓存，也不挤走其他缓存项。

此规则参考 [PixiJS 的资源闲置回收](https://github.com/pixijs/pixijs/blob/v8.16.0/src/rendering/renderers/shared/GCSystem.ts)，但只限制加载器持有的已解码缓存，不限制进程内存或 GPU 纹理，也不销毁已交付给 2D 精灵或 3D 网格的图片。不包含网络缓存、下载文件或正在进行的解码；淘汰后再次加载可能重新解码或请求网络。

手动清理不取消进行中的加载，也不影响已交付的图片或宿主的网络缓存。要释放 GPU 纹理，仍由玩法清除 `mesh.texture` 或销毁对应网格。《榫卯营造》收到告警后换用纯色屋顶，保留进度，不再手动清图片缓存。

## 跨端短音效

在玩家操作时调用 `context.playSound('assets/hit.wav')`。可用 `volume`、`loop` 调整单次播放，或调用返回的停止函数。多个音效可以重叠；顺序播放同一音效时可复用已结束的播放器。切后台或停止游戏时释放当前音效，返回前台不重播。返回停止函数表示已发起请求，不表示已出声；播放失败通过 `onError` 报告原始错误，未提供时记录警告。宿主销毁音效时的异常单独记录，不会覆盖播放错误。

换关、离开场景或重开时，用 `context.stopSounds()` 一次停止并释放本局通过 `playSound()` 分配的音效，包括循环音效。它不停止游戏、不更改音量，也不影响其他游戏或项目自管的音乐；之后仍可播放新音效。《靶场对抗》重开时用它停止上一局残留的命中音。

类似 [PixiJS Sound 的 `HTMLAudioInstance`](https://github.com/pixijs/sound/blob/main/src/htmlaudio/HTMLAudioInstance.ts)，每次并发播放使用独立播放器。这里不引入全局音效注册、混音器或 Web Audio 解锁流程。

微信、百度和京东使用原生 `createInnerAudioContext()`（[微信](https://developers.weixin.qq.com/minigame/dev/api/media/audio/wx.createInnerAudioContext.html)、[百度](https://smartprogram.baidu.com/docs/game/api/media/audio/)、[京东](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/3005)），不会修改系统静音或混音策略。京东 App 的 iOS 端不支持 WAV，跨设备短音效可用 MP3。H5 使用浏览器 [`HTMLMediaElement.play()`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/play)，路径相对于页面的 `baseURI`；优先在 `click`、`keydown` 或触点抬起事件内同步调用，别等素材回调后再播放。浏览器或 App WebView 可能限制自动播放、音量或音源；原生 App 的离线音频、来电中断尚未验收。

不返回 Promise 的旧 WebView 也可以通过 `playSound()` 播放。此时 `onError` 只能收到浏览器实际发出的媒体错误；没有返回值本身不算播放失败。

小红书试验入口使用 [`xhs.createInnerAudioContext()`](https://miniapp.xiaohongshu.com/doc/DC806216)，支持 [`InnerAudioContext`](https://miniapp.xiaohongshu.com/doc/DC092632) 的音量和循环，只销毁本局创建的实例；不接管系统音频中断。官方示例使用 MP3，Chromium 模拟的播放结果不代表小红书客户端已验证相同的格式和并发行为。

抖音小游戏使用独立的 [`tt.createInnerAudioContext()`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/media/audio/tt-create-inner-audio-context)。[`InnerAudioContext.volume`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/media/audio/InnerAudioContext/inner-audio-context) 官方标为只读：省略 `volume` 按宿主默认音量播放，可循环、停止；显式传 `volume`（包括 `0` 或 `1`）会通过 `onError` 报错并返回 `undefined`，不会播放或修改系统音量。支付宝小游戏的[工厂文档](https://opendocs.alipay.com/mini-game/08uug1?pathHash=a6eb7ef5)引用全局前景音频管理器，未确认独立实例能否重叠播放，暂不接入统一音效。

微信宿主具有完整的 [`wx.onAudioInterruptionBegin`](https://developers.weixin.qq.com/minigame/dev/api/base/app/app-event/wx.onAudioInterruptionBegin.html)、[`wx.onAudioInterruptionEnd`](https://developers.weixin.qq.com/minigame/dev/api/base/app/app-event/wx.onAudioInterruptionEnd.html) 和对应解绑接口时，库释放已分配的音效实例，且中断期间的请求直接返回 `undefined`。回到前台不解除仍在进行的中断；收到结束事件后，只有新请求才会播放，循环音效也不会自动重播。自管音频的项目可用 `startMiniGame(createGame, { manageAudioInterruption: false })` 关闭自动监听。

共用同一 `host` 的运行实例会共享已观察到的中断状态，但各自释放自己的音效；停止其中一个不会解除其他实例的监听。若某次中断发生在库开始监听之前，是否能收到事件取决于宿主。

长音乐、混音和其他原生控制由项目自行管理。自定义宿主可实现 `host.createInnerAudioContext`；若音量只读，同时设置 `host.supportsSoundVolume: false`。[靶场对抗](../../apps/wevu-graphics-games/src/games/training.ts)用随包 WAV 播放命中反馈。

## 跨端触感反馈

玩家操作成功时调用 `void context.vibrate()`，默认短轻振；需要知道宿主是否接受请求时可 `await context.vibrate('light')`。`true` 不表示设备一定振动。切后台或停止游戏后，新请求返回 `false`；已发出的请求仍由宿主报告结果。宿主不支持或请求遭拒也返回 `false`，不影响玩法。

| 宿主 | 可请求的反馈 |
| --- | --- |
| 微信 | `light`、`medium`、`heavy` 对应原生 [`wx.vibrateShort`](https://developers.weixin.qq.com/minigame/dev/api/device/vibrate/wx.vibrateShort.html) 强度（强度参数需基础库 2.13.0+）；`long` 调用 [`wx.vibrateLong`](https://developers.weixin.qq.com/minigame/dev/api/device/vibrate/wx.vibrateLong.html)。 |
| 支付宝 | 默认短振和长振使用原生接口。[`my.vibrateShort`](https://opendocs.alipay.com/mini-game/08v96s?pathHash=38e92cdc) 确认接收 `type` 后才发送中振或重振（支付宝客户端 10.5.10+）；设备不支持强度时，支付宝可能按默认强度振动。 |
| 抖音、百度 | [抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/device/shake/tt-vibrate-short)和[百度](https://smartprogram.baidu.com/docs/game/api/device/vibrate/)只有固定短振／长振：支持 `light` 和 `long`，不支持 `medium` 与 `heavy`。抖音 PC 不调用振动接口；部分手机上的抖音 SDK 可能自行把短振换成长振。 |
| 京东 | [固定短振和长振](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/3230)对应 `light` 和 `long`（京东 App 13.2.0+）；不将 `medium`、`heavy` 降级成短振。 |
| 小红书 | `light`、`medium`、`heavy` 调用 [`xhs.vibrateShort`](https://miniapp.xiaohongshu.com/doc/DC007898)（15 ms，文档注明 iPhone 7／7 Plus 及更新机型、Android 机型）；`long` 调用 [`xhs.vibrateLong`](https://miniapp.xiaohongshu.com/doc/DC537276)（400 ms）。 |
| H5 / App WebView | 宿主提供 [`navigator.vibrate`](https://w3c.github.io/vibration/#vibration-interface) 时，`light` 请求 15 ms，`long` 请求 400 ms；不模拟中振或重振。浏览器要求先有用户操作，Safari 等宿主不提供此接口；不加 App 原生桥。 |

库不会自动触发、重试、替换失败的振动或恢复前台后补振；停止游戏也不会主动取消设备上其他振动。自定义宿主可提供 `host.vibrateShort` 和／或 `host.vibrateLong`，使用回调或 Promise，以首次完成为准。《榫卯营造》仅在构件装到正确位置时给出反馈。

## 复制纯文本

在“复制挑战码”等按钮的点击或触点抬起事件里直接调用 `await context.copyText(code)`；不要先等待网络请求，以免浏览器丢失本次用户手势。返回 `true` 才显示“已复制”；返回 `false` 时显示可手动选取的原文。文字不会被裁剪或改写，库不会读取剪贴板、自动复制或重试。

- 微信和抖音调用小游戏的 [`wx.setClipboardData`](https://developers.weixin.qq.com/minigame/dev/api/device/clipboard/wx.setClipboardData.html)／[`tt.setClipboardData`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/device/pasting-board/tt-set-clipboard-data)，权限及提示由宿主控制。
- 支付宝小游戏使用 [`my.setClipboard({ text })`](https://opendocs.alipay.com/mini-game/08uiqa?pathHash=f968cde9)。官方仅向企业小游戏开放；个人小游戏权限被拒时，`copyText()` 返回 `false`。
- H5／App WebView 使用画布所在窗口的 [`navigator.clipboard.writeText`](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/writeText)，要求安全上下文并受宿主权限限制；不加 App 原生桥。百度、京东、小红书未接入此能力。
- 不支持、宿主拒绝、在后台或停止后发起的请求返回 `false`；已提交的请求仍由宿主报告结果。自定义宿主可实现 `host.setClipboardData`，用回调或 Promise 报告结果，以首次完成为准。

## 跨端小型本地存档

小型本地存档从启动回调中取 `createSave`。键名由游戏定义，`decode` 校验读取的原始数据，也可把旧格式转换为新格式；`encode` 可选，用来控制写入格式。

```ts
let canSave = true
const record = createSave('training:best-score', {
  decode: value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined,
  onError: () => {
    canSave = false
  },
})
let best = record.read() ?? 0

function finish(score: number) {
  if (score > best) {
    best = score
    if (canSave) {
      record.write(best)
    }
  }
}
```

`read()` 读不到有效存档时返回 `undefined`；`write()` 和 `remove()` 只有宿主未报告失败时才返回 `true`。`remove()` 只删除当前键。存储或编解码异常交给 `onError(error, operation)`；支付宝返回的错误对象保留在 `error.cause`。库不会自动重试、覆盖旧记录或把内存回退当成持久化。

微信、抖音、支付宝、百度和京东使用各自的原生同步存储（[微信](https://developers.weixin.qq.com/minigame/dev/api/storage/wx.getStorageSync.html)、[抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/data-caching/tt-get-storage-sync)、[支付宝](https://opendocs.alipay.com/mini-game/08uvp0?pathHash=99a63bf2)、[百度](https://smartprogram.baidu.com/docs/game/api/storage/getStorageSync/)、[京东](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/3212)）。H5 使用当前页面同源的 [`localStorage`](https://html.spec.whatwg.org/multipage/webstorage.html#the-localstorage-getter)，键名使用 `wevu:save:` 前缀；App WebView 是否持久化取决于 App 容器。iOS 和 Android 离线示例都启用了持久化，不需要为玩法另写存档接口。自定义宿主可以在 `startMiniGame(createGame, { storage })` 中替换后端。

京东和百度使用保留的 `wevu:save:v1:` 键前缀存储新纪录，且只认标记为同一业务键的记录。没有可信的新纪录时，`read()` 把旧原生值原样交给 `decode`。新键被其他数据占用时，`write()` 返回 `false`，应用可选用未占用的业务键并自行迁移；宿主缺少键枚举时也不能创建新纪录，但仍可读取旧值或更新已有的可信纪录。`remove()` 删除旧键和已确认属于当前存档的新键，保留其他原生数据。

小红书试验入口使用原生[同步读取](https://miniapp.xiaohongshu.com/doc/DC333340)、[同步写入](https://miniapp.xiaohongshu.com/doc/DC880701)和[键枚举](https://miniapp.xiaohongshu.com/doc/DC058198)，新纪录使用相同的保留键前缀。无法确认新键空闲时不覆盖已有数据。同步删除的调用契约未确认；`remove()` 返回 `false` 并通过 `onError` 报告，不尝试异步删除。

跨端存档用 JSON 数据，键按游戏取名，例如 `dungeon:best-score`。它是本机数据，不在账号、设备或宿主之间同步。只在开局、结算或设置变化时读写，不要在每帧读写。

示例只在结算时调用 `finish()`。读失败不等于没有存档：如果读取失败但写入仍可用，保留旧数据，当前纪录只保存在内存里。

## 缓存 2D 静态图层

像 PixiJS 的 [`cacheAsTexture`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/scene/container/container-mixins/cacheAsTextureMixin.ts) 一样，可以只在内容变化时重绘静态背景、地图或装饰。

在普通微信小程序中，用 `createWeappOffscreenCanvas({ type: '2d', width: 640, height: 360 })` 调用专用的 [`wx.createOffscreenCanvas`](https://developers.weixin.qq.com/miniprogram/dev/api/canvas/wx.createOffscreenCanvas.html)（基础库 2.16.1 起的对象签名）。默认请求 2D，也可指定 `webgl`；自定义组件可传 `compInst: this`。返回原生画布，仍可调用它自己的 `createImage()`。宿主不支持时返回 `undefined`，不会转去创建屏幕画布。

微信小游戏则用启动上下文的 `createOffscreenCanvas()`。[`wx.createCanvas()`](https://developers.weixin.qq.com/minigame/dev/api/render/canvas/wx.createCanvas.html) 第一次创建屏幕、后续才创建离屏画布；传入已有 `{ canvas }` 时，库不会再调用它。已确认小游戏原生屏幕已创建时，可传 `{ createOffscreenCanvas: () => wx.createCanvas() }`；这个旧工厂继续无参调用。新项目需要按类型选择自定义后端时，可传 `offscreenCanvasFactory(options)`，它优先于旧工厂。创建请求的宽高是非负整数物理像素；库不提前调用 `getContext`，无参请求保留初始尺寸。

H5／App WebView 使用同一个 `context.createOffscreenCanvas()`。未指定类型或指定 `2d` 时，优先用浏览器的 `OffscreenCanvas`，缺少构造器时用屏幕画布所属文档中未挂载的 `<canvas>`。显式指定 `webgl` 时也使用未挂载的 `<canvas>`，避免部分 WebView 的 `OffscreenCanvas` 只支持 2D。Web 端默认初始大小为 1×1，不会向页面插入第二块画布，也不会先占用绘图上下文；实际能否获取 `webgl` 仍取决于宿主。

```ts
import { createRasterLayer2D, createRenderer2D } from '@wevu/pixijs/2d'

const renderer = createRenderer2D(canvas)
renderer.resize(320, 180, 2)

const surface = createOffscreenCanvas({ type: '2d', width: 640, height: 360 })
const background = surface && createRasterLayer2D(surface)
const stage = background?.stage ?? renderer.stage
stage.rect({ width: 320, height: 180, color: '#202330' })
if (background) {
  background.resize(320, 180, 2)
  background.render()
  renderer.stage.addChild(background.sprite)
}
renderer.render()
```

`sprite` 是普通精灵，可移动、缩放、换层或移除。修改了内部场景或画布尺寸时，显式调用图层的 `render()` 再绘制主场景；按需帧游戏仍由应用决定何时 `invalidate()`。图层不绑定小游戏，任何能被目标 2D 上下文用作图像源的离屏画布都可传入；没有自动缓存、逐帧刷新、事件转发或子节点拾取。[火把地牢](../../apps/wevu-graphics-games/src/games/dungeon.ts)仅缓存静态墙面，火光和火把仍实时绘制。

工厂不可用或分配失败会返回 `undefined`。如果宿主返回的画布无法取得 2D 上下文或无法设置尺寸，[火把地牢](../../apps/wevu-graphics-games/src/games/dungeon.ts)则改用主场景直接绘制；业务可自行决定何时降级。

## 按需加载小游戏分包

微信、抖音、支付宝、百度、京东和小红书小游戏的启动入口共用 `loadBundle` 和 `loadSubpackage`。各项目按宿主的规则声明分包，玩法传同一个分包名：

```ts
const { map, palette } = await assets.loadBundle({
  map: () => assets.loadImage('level2/images/map.png'),
  palette: () => readCustomPalette('level2/palette.bin'),
}, {
  subpackage: 'level2',
  onProgress: ({ loaded, total }) => updateLoadingBar(loaded / total),
})
```

`loadBundle` 在原生小游戏先等待指定分包，再并行运行各素材加载器，按原键返回推断出的结果类型。H5／App WebView 用同一个调用：不执行原生分包入口，直接通过各加载器访问已部署的素材 URL。也可不传 `subpackage`，直接组合包内素材或自己的同步、异步加载器。库不注册全局清单、不自动重试或缓存整组结果；单项缓存沿用各加载器的策略。失败原样传出，停局时拒绝未完成的组合加载，不会取消自定义加载器已经开始的工作。

按照[抖音小游戏低版本兼容规则](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/basic-function/subpackages/basic#低版本兼容)，没有 `tt.loadSubpackage` 的旧客户端使用整包；`loadBundle()` 直接运行素材加载器，沿用原包内路径，不报告原生分包进度。宿主提供该接口时仍等待原生成功，失败不回退。直接调用 `loadSubpackage()` 的旧客户端仍会报不支持：库不会替玩法 `require()` 或执行分包 JS。

换关或离开加载页时，从 `@wevu/pixijs/game` 导入 `createGameAbortController()`：

```ts
import { createGameAbortController } from '@wevu/pixijs/game'

const loading = createGameAbortController()
const assetsReady = assets.loadBundle(loaders, { subpackage: 'level2', signal: loading.signal })
// 离开关卡时调用 loading.abort()；在 await assetsReady 时处理取消拒绝。
```

同一控制器只能取消一次；新一轮加载应新建控制器。`abort(reason)` 可指定拒绝原因；不传则沿用对应操作的取消错误。`loadBundle()` 停止对应的等待和进度，不取消共享分包或未使用该信号的调用；`downloadAsset()` 在宿主支持时也会中止原生下载。仍可直接传宿主的原生 `AbortSignal`。这个游戏信号不是浏览器原生对象，不要直接传给 `fetch()`。

`onProgress({ loaded, total })` 适用于原生小游戏、H5 和 App WebView，按素材成功完成的顺序报告项数。未提供的加载器不计入总数；加载器成功返回 `undefined` 仍算一项。空组不发进度；组合被拒绝或游戏停止后不再发进度。用返回的 Promise 判断资源是否可用。素材、分包和远程下载都不会等待进度回调；回调抛错或返回的 Promise 被拒绝时只记录错误，不影响加载结果。

原生小游戏还可单独指定 `onPackageProgress`，监听分包下载的百分比和字节数。原生分包进度到 100% 不表示分包已执行，更不会推进素材项数；支付宝等未提供分包进度的宿主仍可使用素材项数。

把加载器声明成普通对象的字段；已有类方法可用 `image: () => loader.image()` 直接组合。可选字段为 `undefined` 时视为未提供，加载器主动返回 `undefined` 则仍保留对应键。`then` 如需返回函数，请改用别的键，避免与 JavaScript 的 Promise 协议冲突。

| 宿主 | 原生 API | 分包名称 |
| --- | --- | --- |
| 微信 | [`wx.loadSubpackage`](https://developers.weixin.qq.com/minigame/dev/api/base/subpackage/wx.loadSubpackage.html) | `game.json` 的 [`subpackages`](https://developers.weixin.qq.com/minigame/dev/guide/base-ability/subPackage/useSubPackage.html) 接受 `name` 或 `root` |
| 抖音 | [`tt.loadSubpackage`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/subpackages/tt-loadsubpackage)，基础库 1.88.0+ | `game.json` 的 [`subPackages`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/basic-function/subpackages/basic) 接受 `name` 或 `root`，注意大写 `P` |
| 支付宝 | [`my.loadSubpackage`](https://opendocs.alipay.com/mini-game/0iq1me?pathHash=5a7e4100)，基础库 2.1.15+ | `game.json` 的 [`subpackages`](https://opendocs.alipay.com/mini-game/08uo7z?pathHash=55a76c85) 使用分包名 |
| 百度 | [`swan.loadSubpackage`](https://smartprogram.baidu.com/docs/game/api/subpackages/loadSubpackage/) | 使用文档支持的分包名，不依赖 `root` 别名 |
| 京东 | [`jd.loadSubpackage`](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/3207)，京东 App 13.2.0+ | 使用 `game.json` 的 [`subpackages`](https://mp-docs.jd.com/doc/minigame/gamdedev/gameguide/3233) 所声明的 `name`；宿主自动执行分包入口 |
| 小红书 | [分包加载指南](https://miniapp.xiaohongshu.com/doc/DC827859)中的 `xhs.loadSubpackage` | 使用 [`game.json`](https://miniapp.xiaohongshu.com/doc/DC519814) 声明的普通分包 `name`；不支持独立分包 |

只需要加载分包时，用 `await loadSubpackage('level2', { onProgress, signal: loading.signal })`。同一局、同一分包名共享原生加载；传 `signal` 只取消本次等待和进度，不取消宿主下载或其他调用。停局会拒绝本局所有未完成的等待。原生错误原样传出，失败不缓存。进度保留宿主百分比和字节数；素材是否可用以 Promise 为准，不以 `100%` 为准。

支付宝的加载接口只提供成功和失败回调，不报告进度。成功表示已经下载并执行，不把 `my.preDownloadSubpackage()` 当作加载完成。

京东分包进度中的数字字符串会转成数字。没有有效百分比或字节数的进度事件不派发，不影响加载结果。

小红书使用原生任务报告分包进度，不把 100% 当作可用信号；只有宿主调用 `success` 后才读包内素材。小红书入口仍为试验状态，示例只完成模拟验收。

H5／App WebView 使用 `loadBundle` 时可保留非空的 `subpackage` 名称，不用在玩法里判断平台。项目仍需部署对应的文件；`onPackageProgress` 不会触发，独立调用 `loadSubpackage()` 也仍会被拒绝。除上述抖音旧整包兼容外，原生小游戏缺少 `loadSubpackage` 时，显式分包请求（包括 `loadBundle` 的分包门槛）会被拒绝。自定义宿主可实现 `host.loadSubpackage`。

## 底层和兼容范围

- 根入口依赖 `wevu`，也提供 `createGraphicsPage(hooks, options)` 以接入自定义生命周期。两个函数复用同一个画布和动画实现；`mount` 也可接收自定义渲染器工厂。
- 独立使用 `/2d`、`/3d` 或 `/game` 不需要安装 `wevu`。
- `getWeappCanvas` 提供微信 Canvas 节点及 `node.createImage()`；使用已加载的原生图片创建精灵。图集可用独立的 `loadSpriteAtlas`，无需 PixiJS 全局 `Assets`。不提供 SVG 栅格化。
- `createRenderer3D` 支持自定义顶点 `Float32Array`：每个顶点包含 `x, y, z, r, g, b`，每三个顶点组成三角形，颜色分量为 0–1。自行创建渲染器时由调用者 `resize`、渲染及 `dispose`。
- 自管渲染列表时，用 `renderer.pickBox(x, y, [dial, beacon], camera)` 只拾取这两个机关，装饰网格不会挡住操作；`scene.pick(x, y)` 则检查场景登记的盒子。传与渲染相同的相机和小游戏 `input` 提供的逻辑坐标，无需自行处理 `pixelRatio`。可随玩法更新候选列表，也可使用不参与绘制的独立盒子作为触控区。自定义三角网格不参加盒子拾取；《浮阶谜径》在没有命中盒子时仍保留原有的触控容错。
- 需要在命中点放置提示或粒子时，复用 `const hit: BoxHit3D = { point: [0, 0, 0], depth: 0 }`，传给 `renderer.pickBox(x, y, boxes, camera, hit)` 或 `scene.pick(x, y, hit)`。返回值仍是命中的盒子；命中后 `hit.point` 是盒体表面的世界坐标，`hit.depth` 是沿相机前向的深度。没有命中时不改写 `hit`。2D 中对应的操作是 `stage.hitTest()` 后用 `node.toLocal()` 转到节点局部。参考 [PixiJS `EventBoundary`](https://github.com/pixijs/pixijs/blob/v8.16.0/src/events/EventBoundary.ts) 的事件命中边界；微信、抖音、支付宝和小红书的触点由各自入口归一化，玩法不必换算 DPR。
- 路标、零件插槽等不必建拾取网格：`renderer.pickProjected(x, y, targets, target => target.anchor, { camera, radius: 32 })` 返回屏幕上最近的原始候选。锚点可以是业务坐标，也可以是网格的 `position`，返回 `undefined` 可跳过该候选。坐标与半径都用逻辑像素，不乘 DPR；半径边界不计入，同距保留列表中第一个。省略半径时可用于选择最近车道。它只比较投影距离，不检查遮挡或视口裁剪；需要按实际体积选取时用 `pickBox()`，需要其他规则可继续用 `project()` 自行决定。[榫卯营造](../../apps/wevu-graphics-games/src/games/architecture.ts)与[弯道冲线](../../apps/wevu-graphics-games/src/games/kart.ts)分别使用有限半径和最近车道。
- 同一组控制点需要不同触控范围时，传 `radiusOf: target => target.touchRadius`。它可以缩小全局 `radius`，返回 `undefined` 沿用全局值，返回 `0` 不接受该目标。重叠时只在各自范围内比较距离。《浮阶谜径》先用 `pickBox()` 命中真实盒体来获取接触点，没命中才用 `pickProjected()` 给小机关扩展逻辑触控范围；2D 对应 `hitArea`，都不必放大画出来的对象。
- 地面点选、拖动物件或发射粒子可用 `scene.unprojectToPlane(x, y, { point: [0, 0, 0], normal: [0, 1, 0] }, out)` 将触点投到世界空间的地面。自管渲染器用 `renderer.unprojectToPlane(x, y, plane, camera, out)` 并传渲染时的相机。输入直接用 `bindTouch()` 或小游戏 `input` 提供的逻辑像素；这和 [PixiJS 事件使用渲染器坐标](https://github.com/pixijs/pixijs/blob/v8.16.0/src/events/FederatedMouseEvent.ts)的边界一致。该方法不测试网格遮挡，允许拖出画布；射线与平面平行、法线无效或交点不在近远裁剪面之间时返回 `null`，不改写可复用的 `[x, y, z]`。在[粒子实验台](../../apps/wevu-graphics-particles/src/pages/particles/index.vue)的喷泉模式，点按喷泉周围的地面即可移动发射器。
- 3D 盒子直接指定 `{ texture: image }`，自定义网格通过 `createMesh(vertices, { uvs, texture: image })` 传入每个顶点的 UV。UV 使用左上角为 `(0, 0)` 的图片坐标，支持图集子区域；贴图 RGB 与顶点色相乘，白色保留原色。
- 路牌、叶片或特效贴片可用 `scene.plane({ width: 2, height: 1, texture: image, alphaCutoff: 0.5 })`，不需要手写顶点或 UV；自管渲染列表用 `renderer.createPlane()`。矩形位于局部 XY 平面、以原点为中心，两面可见，不随相机自动转向。宽高默认各为 1 个世界单位，换图保留尺寸；可先用 `color` 绘制，再赋值 `mesh.texture`。放置或转向用 `position` 和 `rotation`，平面不参与盒子拾取。
- 2D 和 3D 可复用同一份图集：`scene.plane({ texture: atlas.image, frame: atlas.frame('spark'), alphaCutoff: 0.5 })`。图集旋转会转正，裁边留白仍占原来的世界尺寸；2D 的 `resolution` 和素材 `anchor` 不改变 3D 世界坐标。创建时须提供已解码的图集。只赋值 `plane.texture` 会保留当前帧，新图须使用相同的源像素尺寸与图集布局。
- 用 `plane.setFrame(atlas.frame('next'))` 在同一图集内换帧；用 `plane.setFrame(otherAtlas.frame('next'), otherAtlas.image)` 同时换图和裁剪区，不需要重建平面。省略帧显示整图，省略图片保留当前纹理，第二个参数传 `null` 则恢复顶点色。放置、尺寸和透明度仍由原网格控制。手动换帧后可调用 `invalidate()`，或用同一套 `createSpriteAnimation()` 播放序列。
- 纯顶点色的半透明网格可用 `renderer.createMesh(vertices, { alpha: 0.45 })`，不需要图片或占位 UV。若准备在图片加载后再赋值 `mesh.texture`，创建网格时仍需传入 `{ uvs }`。
- 带透明边的路牌、叶片或特效贴片，可在创建时传 `{ texture: image, alphaCutoff: 0.5 }`；自定义网格还需传 `uvs`。图片 alpha 低于阈值的像素不写入颜色或深度，后景可透出；其余仍使用 `mesh.alpha`。阈值为 0–1，默认 `0`（继续忽略贴图 alpha）。这是硬边裁切，不是逐像素混合，也不改变盒子拾取范围。
- `mesh.alpha = 0.45` 可淡入淡出，不用改尺寸或上传新网格。默认 `1`；非正值和 `NaN` 不绘制也不参与盒子拾取，超过 `1` 按 `1`。不透明网格先写入深度；半透明网格继续接受深度测试，不写入深度，默认按传入列表绘制。像[粒子实验台](../../apps/wevu-graphics-particles/src/pages/particles/spaceEffects.ts)一样，在 `createRenderer3D` 或 `createScene3D` 配置 `transparentSort: 'back-to-front'`，即可按网格原点在当前相机视线方向上的深度从远到近绘制，等深保留原顺序。该选项不重排输入列表，也不逐三角面排序；有自定义叠放规则时继续用默认的 `'input'` 并传入自己的顺序。已有透明画布需沿用 WebGL 默认的预乘 alpha（`premultipliedAlpha: true`）；不透明渲染不受此限制。
- `image` 使用小游戏 `await loadImage('assets/roof.png')`，也可以用微信 [`wx.createImage()`](https://developers.weixin.qq.com/minigame/dev/api/render/image/wx.createImage.html) 或小程序 `canvas.createImage()` 解码后的原生图片。可以先创建纯色网格，加载后再赋值 `mesh.texture = image`；赋值 `undefined` 恢复顶点色。按需渲染时赋值后调用 `invalidate()`；加载和出错策略由应用决定。同一个渲染器中，使用相同图片对象的网格共享 GPU 纹理，最后一个引用移除时释放。换内容请用新的图片对象。
- 3D 需要宿主实际返回 [`getContext('webgl')`](https://developers.weixin.qq.com/minigame/dev/api/render/canvas/Canvas.getContext.html)，不包含 WebGPU、灯光、自定义着色器、模型加载、物理或骨骼动画。普通小程序页面请查[页面 Canvas 支持表](#在-wevu-页面中使用)，不要套用小游戏平台状态。

在 `startMiniGame` 回调中用原生图片加载器；普通小程序页面可以使用 `canvas.createImage()`：

```ts
const box = scene.box({ color: 0xFFFFFF })
const image = await loadImage('assets/roof.png')
box.texture = image
invalidate()
```

### WebGL 上下文恢复

持续渲染可用 `createRenderer3D(canvas, { contextRecovery: true })` 或 `createScene3D(canvas, { contextRecovery: true })`。开启后保留创建网格时的顶点与 UV 快照；宿主恢复同一 WebGL 上下文后，下次渲染会重建缓冲、着色程序和纹理，原网格、变换及游戏状态保持不变。未开启时不保留额外几何副本。首次创建仍需要可用的 WebGL1 上下文。

对支持标准 Canvas 事件的宿主，库会监听 `webglcontextlost` / `webglcontextrestored`；可传 `contextRecovery: { onRestored: invalidate }` 让按需渲染请求下一帧。微信小游戏的[画布和上下文文档](https://developers.weixin.qq.com/minigame/dev/api/render/canvas/RenderingContext.html)未承诺浏览器的 DOM 事件。画布不提供事件接口时，即使两帧之间丢失又恢复，开启恢复后下次绘制也能重建失效的 GPU 资源。已有帧循环但不每帧绘制的游戏可读取 `renderer.needsContextRecovery`，只在已恢复、需要重画时绘制。

非 DOM 宿主可用 `contextRecovery.subscribe(onLost, onRestored)` 替换默认 Canvas 监听，并返回解绑函数。如果只收到 WebGL 已恢复的可靠信号，每次恢复调用一次 `onRestored()` 即可；不需要补发 `onLost()`，也不要求在丢失期间绘制。若转发了 `onLost()`，恢复后必须再通知 `onRestored()`；库不会用轮询抢在宿主通知前恢复绘制。不要把普通 `wx.onShow` 当作 WebGL 恢复通知。库不强制宿主恢复，也不创建计时器；没有恢复事件时，完全空闲的按需场景仍需等到现有帧循环或下一次重绘才会恢复画面。

## 本地验证

```sh
pnpm --filter @wevu/pixijs test:types
pnpm --filter @wevu/pixijs test
pnpm --filter @wevu/pixijs exec playwright install chromium
pnpm --filter @wevu/pixijs test:render
pnpm --filter wevu-vue-demo build -p weapp
```

像素检查使用 Chromium，不能替代微信宿主验收。在微信开发者工具中打开 `apps/wevu-vue-demo`，进入 `pages/api-demos/graphics/index`，点击图形或旋转按钮观察两个画布。
