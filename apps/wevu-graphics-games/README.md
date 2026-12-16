# Wevu Graphics 小游戏集

14 个微信小游戏，复用 `@wevu/pixijs`。每款有自己的 `game.js`，由微信小游戏宿主提供画布、触摸和帧循环。《火把地牢》还提供抖音、支付宝、百度、京东、小红书小游戏和 H5／App WebView 构建，各入口复用同一份玩法和图集。《浮阶谜径》也提供百度、小红书小游戏和 H5 构建。

| 玩法参考 | 本地游戏 | 入口 | 操作 |
| --- | --- | --- | --- |
| [纪念碑谷](https://79cyydskkncr4.space.mcode.cn) | 浮阶谜径 | `monument` · WebGL | 转动桥面，连起道路，走到出口。 |
| [二次元](https://9i2lqy2aeg4ls.space.mcode.cn) | 章鱼行情 | `anime` · 2D | 在虚构市场买卖潮珠，六日后达到积分目标。 |
| [火把地牢](https://itb5cu1qdcmzt.space.mcode.cn) | 火把地牢 | `dungeon` · 2D | 点相邻地砖，先找火盆，再找到出口。 |
| [杀戮尖塔](https://xiikkqf10i7ug.space.mcode.cn) | 余烬尖塔 | `spire` · 2D | 用能量打出攻击和格挡牌，击败守灵。 |
| [炉石传说](https://is66ab09u5kbm.space.mcode.cn) | 炉边对决 | `hearth` · 2D | 选牌、部署到三路、结束回合，攻破对方炉火。 |
| [骗子酒馆](https://cg7xa5px3xa0z.space.mcode.cn) | 雾杯酒馆 | `tavern` · 2D | 扣牌或质疑对手；只有质疑才揭牌。 |
| [跑跑卡丁车](https://e2qa0iq2onzzx.space.mcode.cn) | 弯道冲线 | `kart` · WebGL | 触摸按钮开赛和换道；支持加速度计的手机开赛后可左右倾斜换道；微信 PC 支持方向键或 A/W/D、Enter 重开。 |
| 原创坦克对战 | 赤沙突围 | `tanks` · 3D | 左侧摇杆或 WASD / 方向键移动，长按右侧开火键或空格自动瞄准连射。击破木箱，躲开红色弹道，清掉三波巡逻车。 |
| 原创海上护航 | 千帆渡 | `fleet` · 2D | 在五片海域护送船队，拖动领航，快划突进。可选领航人、护航船和阵型。 |
| [小丑牌](https://v9z4yl6jxyagf.space.mcode.cn) | 章鱼牌 | `joker` · 2D | 保留、换牌、提交牌型，在有限手数内达标。 |
| [饥荒](https://3ucnkzwf0yxo5.space.mcode.cn) | 荒野入夜 | `survival` · 2D | 采浆果和木柴，吃饱、生火，熬到天亮。 |
| [DNF](https://t1s8ki9ejttuy.space.mcode.cn) | 旧日地下城 | `dnf` · 2D | 左右移动，在攻击范围内清完两波敌人。 |
| [CS](https://8uwxf5lpdsnk3.space.mcode.cn) | 靶场对抗 | `training` · 2D | 同时点多个亮靶会独立计分并播放音效；结算时保存最高纪录。 |
| [中式建筑](https://18mk0v09gq0cf.space.mcode.cn) | 榫卯营造 | `architecture` · WebGL | 按正确顺序放置构件，搭完楼阁。 |

这是各自可玩的一局玩法示例，不是原作移植；没有联机、商业化、真实交易或账号功能。

## 千帆渡

先运行 `pnpm --filter @wevu/pixijs build`。`pnpm --filter wevu-graphics-games dev:web --mode fleet` 可直接试玩；`build:web --mode fleet` 输出静态站点 `dist/web/fleet`，`build fleet` 输出微信小游戏，`build:container fleet` 输出 `dist/container/fleet`。将容器目录用 `container-pack <目录> --game --out <包目录>` 打包。容器版内联两张原创图集，Web 和微信版从本地 `assets` 读取，不需要联网取图。

点「整备船队」选择领航人、护航船、阵型，出港后点击或拖动海面领航，快划突进，接近红帆会自动交战。首航请靠近灯标，击退第一波后选择修复或增援。守卫要保住灯火，破围要退敌后抵达灯标，引航每波都要点灯。五片海域共一百站，通关后本地记录进度，航海图可重游。没有可用的同步存储时仍可在本局继续航行。

Web 版回车整备与出港，方向键或 WASD 移动，Shift 突进，空格护阵，F 变阵，P 暂停或继续，数字 1、2 选择补给。

## 赤沙突围

先运行 `pnpm --filter @wevu/pixijs build`。用 `pnpm --filter wevu-graphics-games dev:web --mode tanks` 试玩，或用 `pnpm --filter wevu-graphics-games build tanks` 生成微信小游戏。点战场可以指定移动位置；右上角或 P 暂停，结算后点击重开或按 Enter。

三个入口都用 `@wevu/pixijs/2d` 的场景树绘制地面、状态栏和操控盘，用 `@wevu/pixijs/3d` 的 `createProjection3D` 映射触点和模型。微信小游戏和 weapp-container 通过 `projectBox` 把可见面绘制为多边形，屏幕只用一块 Canvas 2D，不需要 WebGL 深度缓冲。Web 版有带深度缓冲的独立 WebGL 画布时，用 `createRenderer3D` 绘制模型并以精灵合成；上下文丢失期间使用同一套单画布投影。

测试 weapp-container 时，用 `pnpm --filter wevu-graphics-games build:container` 生成 `dist/container/tanks`。不要直接打包微信入口：容器 `game.event` 触点提供 `x/y`，微信入口需要 `clientX/clientY`。用容器的 `container-pack <小游戏目录> --game --out <包目录>` 打包，再运行 `weapp-simulator run --pack <包目录> --snapshot <快照文件>` 查看首帧。可追加 `--script <JSONL 文件>` 派发触摸或键盘事件并推进宿主时钟。

## 构建和导入

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games build
```

微信开发者工具选择「小游戏 → 导入」，目录选择 `apps/wevu-graphics-games/dist/<入口>`。未设置 AppID 时生成的 `touristappid` 仅用于本地构建与浏览器检查，不是微信分配的小游戏测试号。微信工具提示「不存在此 AppID」时，请使用自己获授权的**小游戏** AppID 重新构建；没有正式账号可在开发者工具的「小游戏」创建界面选择[官方测试号](https://developers.weixin.qq.com/minigame/dev/guide/develop/start.html)。不要使用普通小程序 AppID。

示例默认优先使用 [`wx.getWindowInfo()`](https://developers.weixin.qq.com/minigame/dev/api/base/system/wx.getWindowInfo.html)（基础库 2.20.1 起）；缺少该接口的基础库会自动用 [`wx.getSystemInfoSync()`](https://developers.weixin.qq.com/minigame/dev/api/base/system/wx.getSystemInfoSync.html) 取得窗口尺寸。2.20.1 不是所有玩法的最低基础库版本；WebGL 游戏还要求设备支持带深度缓冲的 WebGL 1。

把获授权的小游戏 AppID 写入 `apps/wevu-graphics-games/.env.local`，以后构建微信小游戏时会自动读取。这个文件已被 Git 忽略，不要把真实配置写进会提交的文件。运行时的 `game.js` 不会包含 AppID；它只写入微信导入用的 `project.config.json`。

```dotenv
WEVU_MINIGAME_APPID=你的小游戏AppID
```

如需临时切换项目，命令行设置优先于本地文件：

```sh
WEVU_MINIGAME_APPID=你的小游戏AppID pnpm --filter wevu-graphics-games build
```

只构建单款时，将入口加在命令末尾，例如 `pnpm --filter wevu-graphics-games build monument`。

以《火把地牢》作为首款微信小游戏时，只需构建和检查这一款，不需要先构建其他游戏：

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games build dungeon
pnpm --filter wevu-graphics-games test:wx
```

`test:wx` 在 Chromium 模拟微信小游戏宿主，检查这份构建产物能通关、重开并保存记录，不是微信验收。微信开发者工具以「小游戏」导入 `apps/wevu-graphics-games/dist/dungeon`：确认出现棋盘，沿左侧向下取火，再沿底边往右、向上到达出口；看到胜利结算后点重开。切后台再返回时应保留位置，仍能继续走格。真机预览请使用本游戏获授权的 AppID 重新构建同一目录；使用本仓库 CI 预览已构建的产物见[预览说明](../../docs/miniprogram-ci.md)。

### 微信开发者工具验收

已在 macOS 的微信开发者工具 `2.02.2612010 Stable` 验证以下场景，不等同于手机真机验收：

- **《浮阶谜径》**：用 `build monument` 生成 `dist/monument`，以「小游戏」导入并普通编译。点桥上的金色机关旋转桥面，再点站台上方的金色信标过桥；两座桥走完后，终点信标升起。通关后再点场景，回到第一座桥。
- **《火把地牢》缺图回退**：用 `build dungeon` 生成 `dist/dungeon`，将产物复制到一个独立目录，只在副本中移除 `assets/torch.png`。以「小游戏」导入副本并普通编译。出现「素材未加载 · 使用简版火把」后，确认圆滑的矢量火焰仍显示，点相邻格能移动且火光减少。调试器不应出现 `Path2D is not a constructor`。原始构建产物不需要改动。

需要随包发布的素材放在 `public/<入口>/`。例如 `public/dungeon/assets/torch.png` 由 Vite 放进 `dist/dungeon/assets/torch.png`；游戏中通过 `loadImage('assets/torch.png')` 使用，不依赖外部下载。

小型图集的元数据可直接 `import`。火把地牢的帧数据随玩法打包，六个小游戏、H5 和 App WebView 都用 `createSpriteAtlas(await loadImage('assets/torch.png'), torchAtlas)`，不需要运行时读取 JSON，也不用针对宿主改入口。需要独立更新或按需下载的图集仍可用 `loadSpriteAtlas()` 读取。

《火把地牢》可以点按相邻地砖，也可以从火把所在格向上、下、左、右滑动一步。两种操作检查同一套墙壁、耗光、火盆和通关规则。滑动使用 `createSwipeGesture()`；手指正常抬起才移动，切后台或触点取消不会额外走一步。

《火把地牢》用同一份 `createSave()` 逻辑保存已通关的最高分。存储被禁用或读取错误时仍可玩，不覆盖读取失败的旧数据。iOS 和 Android 离线示例都启用了 WebView 持久化存储，退出并重新启动 App 时可读回纪录。

《榫卯营造》的瓦纹随 `roof/` 原生分包发布。主包不等分包就能绘制并开始拼装；分包加载成功后，游戏直接读取 `roof/roof-tiles.png`，不需要导入宿主执行的 `roof/game.js`。两层屋顶共用贴图，下载或图片失败时仍可用纯色通关。

### 检查各宿主的入口包

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games test:entry-bundles
```

检查六个小游戏入口和 H5／App WebView 从 `@wevu/pixijs/game` 各自命名导入启动函数时，Vite 产物只保留对应适配器和不依赖微信的共用运行逻辑。检查在内存中构建最小入口，不覆盖示例产物，不检查上传包的体积上限，也不替代原生验收。

## 在抖音小游戏中玩《火把地牢》

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games build:tt
pnpm --filter wevu-graphics-games test:tt
```

`build:tt` 默认构建《火把地牢》，输出 `apps/wevu-graphics-games/dist/tt/dungeon`，包含 `game.js`、竖屏 `game.json`、`project.config.json` 和本地素材，不会覆盖微信或 H5 产物。未设置 `WEVU_DOUYIN_GAME_APPID` 时，项目配置不写 `appid`。`test:tt` 用 Chromium 加载这份 `game.js`，模拟 `tt` 的画布、素材、触摸和前后台事件，检查到达出口和重开；它不是抖音开发者工具或真机验收。

`pnpm --filter wevu-graphics-games build:tt architecture` 构建《榫卯营造》到 `dist/tt/architecture`。`game.json` 使用抖音的 `subPackages` 声明 `roof/`，玩法与微信版共用 `loadBundle({ … }, { subpackage: 'roof' })`。导入时使用抖音小游戏工程配置，不能复用微信的 `game.json`。

构建后运行 `pnpm --filter wevu-graphics-games test:tt-roof`：Chromium 模拟 `tt` 延迟交付分包并自动执行实际 `roof/game.js`，不向主包提供入口导出。检查玩家可以先拼装、随后加载瓦纹；分包失败仍可纯色通关、重开再通关。该检查不替代抖音开发者工具或真机。

按[抖音官方新手教程](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/dev-guide/newbie-tutorial)安装并登录抖音开发者工具，以「小游戏」导入 `apps/wevu-graphics-games/dist/tt/dungeon`。导入或真机预览需要 AppID 时，使用该账号获授权的抖音**小游戏** AppID；若平台向账号提供了测试小游戏，可使用它分配的 AppID。不要使用微信 AppID、普通小程序 AppID 或自造测试号。

```sh
WEVU_DOUYIN_GAME_APPID=你的抖音小游戏AppID pnpm --filter wevu-graphics-games build:tt
```

在模拟器和真机中确认棋盘及火把可见、切回前台保留位置、取火后到达出口并能重开。没有工具或获授权 AppID 时，只能完成本地构建和 Chromium 回归。

## 在支付宝小游戏中玩《火把地牢》

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games build:my
pnpm --filter wevu-graphics-games test:my
```

`build:my` 默认构建《火把地牢》，输出 `apps/wevu-graphics-games/dist/my/dungeon`，包含 `game.js`、竖屏 `game.json` 和本地素材。火把帧数据随代码打包，不需要为这个图集配置 `mini.project.json` 的 `include`。`test:my` 在 Chromium 中模拟支付宝 `my` 宿主，检查 PNG 和字体、回前台保留位置、通关及重开。

`pnpm --filter wevu-graphics-games build:my architecture` 构建《榫卯营造》到 `dist/my/architecture`。`game.json` 使用支付宝的 `screenOrientation` 和全小写 `subpackages`。运行 `pnpm --filter wevu-graphics-games test:my-roof` 可用实际构建产物验证分包晚到、下载失败后的纯色通关及重开。

参照[支付宝小游戏开发工具操作说明](https://layaair.com/3.3/doc/released/miniGame/alipaygame/readme.html)，在支付宝开发者工具中以「小游戏」打开该目录，预览时选择当前账号有权限的支付宝小游戏应用，不要选择普通小程序。Chromium 回归不代表已在支付宝开发者工具或真机验证。

## 在百度小游戏中构建示例

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games build:swan
pnpm --filter wevu-graphics-games test:swan
```

`build:swan` 默认构建《火把地牢》，入口使用 `@wevu/pixijs/game` 的 `startBaiduGame`。输出目录为 `apps/wevu-graphics-games/dist/swan/dungeon`，包含 `game.js`、竖屏 `game.json`、指定小游戏入口的 `project.swan.json` 和本地素材。

参照[百度官方开发指南](https://smartprogram.baidu.com/docs/game/tutorials/howto/dev/)，在百度开发者工具中以「小游戏」导入该目录。未设置 `WEVU_BAIDU_GAME_APPID` 时，配置不写 `appid`，可使用官方无 AppID 模式；预览、权限等功能受限。真机预览请使用当前账号获授权的百度**小游戏** AppID 重新构建：

```sh
WEVU_BAIDU_GAME_APPID=你的百度小游戏AppID pnpm --filter wevu-graphics-games build:swan
```

`test:swan` 在 Chromium 中只模拟 `swan` 宿主，运行实际构建的 `game.js` 和包内素材，检查棋盘、火把、切后台后忽略触摸、返回前台继续通关，以及重开再通关。它不验证百度开发者工具能否导入、预览，也不替代百度 App 真机验收。

```sh
pnpm --filter wevu-graphics-games build:swan monument
pnpm --filter wevu-graphics-games test:swan-share
```

《浮阶谜径》输出到 `apps/wevu-graphics-games/dist/swan/monument`，需要支持带深度缓冲的 WebGL 1。示例入口仅在 `swan` 同时提供分享监听、解绑和菜单显示接口时调用 `swan.showShareMenu({})`，不会主动发送卡片。玩家从宿主菜单分享当前桥段；收件人打开卡片后可直接挑战该桥段。真机预览时，在 `build:swan monument` 命令中使用获授权的百度小游戏 AppID。

`test:swan-share` 在 Chromium 中仅模拟 `swan`，运行实际构建产物，检查 WebGL 场景、转发卡片的标题和当前桥段、后台不覆盖默认卡片，以及打开挑战后继续游玩。它不验证百度开发者工具、真机菜单或卡片投递。

## 小红书小游戏构建与模拟

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games build:xhs
pnpm --filter wevu-graphics-games test:xhs
```

`build:xhs` 默认构建《浮阶谜径》到 `apps/wevu-graphics-games/dist/xhs/monument`，输出 `game.js` 和小游戏 `game.json`，不生成普通小程序配置或 AppID。示例需要 WebGL；仅在宿主具备成对的分享监听和移除接口时，用 [`xhs.showShareMenu({ shareTypes: 'normal' })`](https://miniapp.xiaohongshu.com/doc/DC750930) 显示站内转发，不主动发送卡片。

`test:xhs` 以 Chromium 的 `xhs` 模拟验证从菜单分享当前桥段、接收方冷启动或回前台进入对应桥段、后台暂停、通关和重开。它不验证 IDE、真机菜单或平台投递。小红书[官方概述](https://miniapp.xiaohongshu.com/doc/DC102989)仍写明暂不支持接入；已有合法小游戏 AppID 的项目也须另行验收客户端。

```sh
pnpm --filter wevu-graphics-games build:xhs dungeon
pnpm --filter wevu-graphics-games test:xhs-dungeon
```

《火把地牢》输出到 `dist/xhs/dungeon`，与其他端共用内嵌火把帧和包内 PNG，不依赖文件读取。数字用系统字体。`test:xhs-dungeon` 检查真实图集像素、后台暂停、通关存档和重开；它不提供文件读取或字体接口，也不代表客户端验收。

```sh
pnpm --filter wevu-graphics-games build:xhs architecture
pnpm --filter wevu-graphics-games test:xhs-roof
```

《榫卯营造》输出到 `apps/wevu-graphics-games/dist/xhs/architecture`，在 `game.json` 声明 [`roof` 普通分包](https://miniapp.xiaohongshu.com/doc/DC827859)。`test:xhs-roof` 在 Chromium 中验证可先开始建造，再加载屋顶纹理，分包失败仍可完成、重开；还检查正确安装构件时请求振动，宿主拒绝或没有振动接口也能通关。它不验证小红书客户端的分包交付或实体振动。

短音效可用 `pnpm --filter wevu-graphics-games build training` 生成《靶场对抗》的测试音源，再运行 `pnpm --filter wevu-graphics-games test:xhs-audio`。此检查用 Chromium 播放器模拟 `xhs.createInnerAudioContext`，验证音效重叠与释放；不验证小红书客户端的音频格式、自动播放策略或真机出声。

## 在京东小游戏中构建示例

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games build:jd
pnpm --filter wevu-graphics-games test:jd
```

`build:jd` 默认构建《火把地牢》，也可显式指定 `dungeon`、`monument`、`architecture` 或 `kart`。地牢输出到 `apps/wevu-graphics-games/dist/jd/dungeon`，包含 `game.js`、包内素材，以及与[京东官方原生示例](https://mp-docs.jd.com/doc/minigame/gamdedev/gameguide/3232)一致的竖屏 2D `game.json`。示例共用 `@wevu/pixijs/game` 的 `startJdGame`，不生成项目凭据配置。本地构建和检查不需要 AppID 或上传令牌；京东平台预览、上传需要另行获得授权。

`test:jd` 在 Chromium 中仅模拟 `jd` 宿主，读取实际包内的 PNG 和二进制图集 JSON，验证存档读写、切后台忽略触摸、回前台继续通关以及重开再通关。京东入口使用系统字体，不加载包内字体。该检查不验证京东开发者工具或命令行上传，也不替代京东 App 真机验收。

```sh
pnpm --filter wevu-graphics-games build:jd architecture
pnpm --filter wevu-graphics-games test:jd-roof
```

《榫卯营造》输出到 `apps/wevu-graphics-games/dist/jd/architecture`。`game.json` 按[京东原生分包规范](https://mp-docs.jd.com/doc/minigame/gamdedev/gameguide/3233)使用小写 `subpackages` 声明 `roof/`，其中包含由宿主自动执行的 `roof/game.js` 和瓦纹 `roof/roof-tiles.png`。它不写 `canvasType`，而是通过[原生画布接口](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/2992)使用带深度缓冲的 WebGL 1。

`test:jd-roof` 在 Chromium 中仅模拟 `jd` 宿主：用实际产物验证先拼装、再由宿主执行分包入口并显示瓦纹，以及分包失败后纯色通关、重开再通关。这不是京东开发者工具或真机验收；真机需在支持 WebGL 的设备上使用京东 App 13.2.0 或更高版本。

`pnpm --filter wevu-graphics-games build:jd kart` 将《弯道冲线》输出到 `dist/jd/kart`。触屏开赛后，可用手动换道或左右倾斜；只有京东宿主同时提供[加速度计的启动、停止、监听和解绑](https://mp-docs.jd.com/doc/minigame/gamdedev/gameapi/3226)，游戏才会开启体感。

## 六端小游戏、H5 和 App 共用《弯道冲线》

构建 `@wevu/pixijs` 后，微信用 `build kart`，抖音、支付宝、百度、京东和小红书分别用 `build:tt kart`、`build:my kart`、`build:swan kart`、`build:jd kart` 和 `build:xhs kart`。对应的 `test:render --wx-kart`、`--tt-kart`、`--my-kart`、`--swan-kart`、`--jd-kart`、`--xhs-kart` 在 Chromium 中加载真实入口，检查短帧插值、切后台保持画面、撞车、触屏通关和重开。目标端需要 WebGL 1；没有体感或手柄接口时仍可触屏。

```sh
pnpm --filter wevu-graphics-games build:web-kart
pnpm --filter wevu-graphics-games build:ios --game kart
pnpm --filter wevu-graphics-games build:android --game kart
```

通过 HTTP(S) 访问 `dist/web/kart`；原生壳直接打包这份产物，输出 `dist/ios/Kart.app` 和 `dist/android/Kart.apk`，应用标识 `dev.wevu.kart`。`pnpm --filter wevu-graphics-games test:app-kart` 串行检查 iOS 离线首屏和回前台显示，以及 Android 系统触屏开赛、撞车状态跨前后台保留、重开。模拟器结果不等同于真机。

## 验收 App WebView

在同时具备 Xcode、iOS Simulator 和下文 Android SDK／JDK／Emulator 环境的 macOS 上，运行：

```sh
pnpm --filter wevu-graphics-games test:app
```

命令从当前代码重建 `@wevu/pixijs` 和一份 H5《火把地牢》，再串行运行 iOS 与 Android 的独立模拟器验收，不使用手动打开的模拟器。两端都检查包内素材离线可用、切后台恢复、通关重开和结束进程后读回最高分。只验一端时，先重建包和 H5，再使用 `test:ios` 或 `test:android`；它们直接消费已构建的 H5 产物。

在相同工具链下运行 `pnpm --filter wevu-graphics-games test:app-monument`，可串行验收《浮阶谜径》的 iOS 和 Android 离线包。iOS 用系统截图检查 3D 首屏和前后台恢复。Android 在飞行模式下用系统触控旋转并走过两座桥，检查显示尺寸和密度一起改变、恢复，再切回前台后仍在第二座桥，以及通关信标升起、重开回到第一座桥。只验一端时，重建包和 `build:web-monument`，再给 `test:ios` 或 `test:android` 加 `--game monument`。

Android 壳接管窗口尺寸、布局和显示密度变化，保留同一个 WebView；在测试的 Android 35 模拟器中，只改密度、不改物理尺寸时，系统 WebView 会缩放旧布局，物理尺寸变化后才重新排版。其他系统配置若导致 Activity 重建，或游戏进程被杀，仍由游戏自身的存档规则恢复。

如需指定 iOS 运行时，把 `WEVU_IOS_RUNTIME` 设为 `xcrun simctl list runtimes` 中已安装的运行时标识；不指定时使用列表中第一个可用的 iPhone 运行时。

`WEVU_GAME_SCREENSHOTS` 可指向已存在的目录（例如 `$(mktemp -d)`）。iOS 与 Android 使用同一输出规则：接受系统临时根目录的别名，不接受链接目录或链接截图文件。两端都保存模拟器主屏；验收失败且仍可截图时，会保存 `*-failure.png` 供排查。只有能完整解码的 PNG 才会替换上一次同名文件。

## 在 iOS App 中离线玩《火把地牢》

在装有 Xcode 和 iOS 模拟器的 macOS 上，先构建同一份 H5 产物：

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games build:web
pnpm --filter wevu-graphics-games build:ios
```

`build:ios` 输出 `apps/wevu-graphics-games/dist/ios/Dungeon.app`（仅模拟器）。用专用模拟器运行示例；将下面的 `SIMULATOR_UDID` 替换为 `xcrun simctl list devices booted` 显示的专用设备 ID，避免覆盖其他模拟器上的应用：

```sh
xcrun simctl install "$SIMULATOR_UDID" apps/wevu-graphics-games/dist/ios/Dungeon.app
xcrun simctl launch "$SIMULATOR_UDID" dev.wevu.dungeon
```

[原生 `WKURLSchemeHandler`](https://developer.apple.com/documentation/webkit/wkurlschemehandler) 从 App 包内 `Game/` 提供 H5 文件。玩法继续用 `startWebGame` 和 `createSave()`；WebView 使用[持久化数据存储](https://developer.apple.com/documentation/webkit/wkwebsitedatastore/default())，不需要开发服务器、JS 桥或放宽文件访问权限。`test:ios` 使用独立模拟器和真实 `WKWebView` 加载包内素材，用合成触点通关，验证前后台恢复、重开以及结束 App 进程后恢复最高分。它不等同于真机触控或 App Store 发布验收。

## 在 Android App 中离线玩《火把地牢》

设置 `ANDROID_HOME` 和 `JAVA_HOME`。示例使用已安装的 Android 35 SDK、Build Tools 35.0.0 和 JDK 17 或更新版本；打包流程不下载 SDK，不需要 Gradle。

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games build:web
pnpm --filter wevu-graphics-games build:android
```

`build:android` 输出 `apps/wevu-graphics-games/dist/android/Dungeon.apk`。这是用于本地安装的示例包，每次构建使用临时签名，不用于应用商店，也不能覆盖用另一把密钥签名的旧包。

Android 壳通过 [`WebViewClient.shouldInterceptRequest`](https://developer.android.com/reference/android/webkit/WebViewClient#shouldInterceptRequest(android.webkit.WebView,%20android.webkit.WebResourceRequest)) 从 `https://appassets.androidplatform.net/game/` 读取包内文件。与官方 [`WebViewAssetLoader`](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content) 一样使用 HTTPS 本地源；这个小示例只依赖系统 WebView，不开放网络、文件 URL 或 JS 桥。玩法与 iOS 和 H5 共用 `startWebGame`。

`pnpm --filter wevu-graphics-games test:android` 使用已安装的 Android Emulator、Android 35 Google APIs 镜像和命令行工具，在专用虚拟设备上安装本地包。它关闭网络，用系统触摸和屏幕像素检查离线加载、切后台恢复、通关和重开，并在重启游戏进程后检查最高分。它不使用或修改现有虚拟设备。可以用 `WEVU_ANDROID_IMAGE` 指定另一个已安装的系统镜像。

## 在 H5 中玩《火把地牢》

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games dev:web
```

打开 Vite 打印的本地地址，不需要 AppID，也无需安装微信开发者工具。`pnpm --filter wevu-graphics-games build:web` 输出 `dist/web/dungeon`，可部署到静态站点的子路径。通过 HTTP(S) 浏览，不要双击 `index.html`：游戏需要从同源 URL 加载包内图片和字体。

先构建，再用 `pnpm --filter wevu-graphics-games test:web` 在 Chromium 分别用鼠标和触屏经过出口、重开、调整画布大小。这个入口直接使用浏览器 API，不构造 `window.wx`，与下面的微信产物回归不是同一个检查。

验证短音效时，先用 `pnpm --filter wevu-graphics-games build training` 生成《靶场对抗》的 WAV，再运行 `pnpm --filter wevu-graphics-games test:web-audio`。这个检查使用已构建的 `@wevu/pixijs/game` 和真实浏览器音频播放器，验证自动播放被拦截、音效重叠、错误回调和退出释放。不代表厂商 IDE 或 App 扬声器验收。

`pnpm --filter wevu-graphics-games test:web-keys` 使用构建后的 `@wevu/pixijs/game` 检查浏览器真实按键、双画布焦点、输入框文本编辑和失焦后的按键取消。不代表抖音 PC 客户端或 App 外接键盘验收。

`pnpm --filter wevu-graphics-games test:web-haptics` 使用构建后的 `@wevu/pixijs/game` 检查 Chromium 的原生振动返回值，以及 API 缺失、后台启动不提交请求、停止后无新请求的分支。不检测设备有没有实际振动。

`pnpm --filter wevu-graphics-games test:web-mouse` 使用构建后的 `@wevu/pixijs/game`，验证 Chromium 的鼠标悬停、组合按键、画布外松开、触屏事件隔离、真实页面滚动及停止后的监听释放。不代表抖音 Windows 客户端或 App 外接鼠标验收。

`pnpm --filter wevu-graphics-games test:web-gamepads` 验证 H5 使用画布所在窗口的手柄 API，保留原始手柄槽位和数值，且被浏览器权限策略禁止时返回空列表。测试在 Chromium 注入控制器读数，权限拦截由浏览器实际执行；不代表实体手柄或 App WebView 验收。

`pnpm --filter wevu-graphics-games test:web-accelerometer` 向 Chromium 的画布所属窗口派发运动事件，检查三轴读数、前后台和停局解绑。测试不代表真实传感器、系统授权提示或 App WebView 验收。

## 六个小游戏宿主、H5 和 App 共用《浮阶谜径》

《浮阶谜径》只用共享的 3D 场景、触控和入口参数，不直接调用宿主 SDK。微信用 `build monument`；抖音、支付宝、百度、京东、小红书用对应的 `build:tt`、`build:my`、`build:swan`、`build:jd`、`build:xhs` 加上 `monument`。在需要的宿主上导入各自产物，不能混用项目配置。

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games build monument
pnpm --filter wevu-graphics-games test:render --wx-monument
for target in tt my swan jd xhs; do
  pnpm --filter wevu-graphics-games "build:$target" monument
  pnpm --filter wevu-graphics-games test:render "--$target-monument"
done
```

六个平台用同一条 3D 回归：在 Chromium 模拟对应宿主，加载真实构建的 `game.js`，直接进入第二段桥；模拟小游戏不接收 WebGL 上下文事件，检查画面能自行恢复、随后可通关和重开。微信的 `test:render monument` 仍覆盖分享与完整玩法；百度的 `test:swan-share` 和小红书的 `test:xhs` 继续单独检查平台分享行为。这些检查不替代原生开发者工具或手机真机验收。

```sh
pnpm --filter wevu-graphics-games build:web-monument
```

先构建 `@wevu/pixijs`。此命令使用 Vite 的 `monument` 模式，将与小游戏共用的玩法构建到 `apps/wevu-graphics-games/dist/web/monument`。默认 `dev:web`、`build:web` 和 App 打包命令仍使用《火把地牢》。

通过 HTTP(S) 提供该目录，在支持带深度缓冲的 WebGL 1 的浏览器打开 `index.html?bridge=2`，直接挑战第二段桥。不带 `bridge` 时从第一段开始。构建后可运行 `pnpm --filter wevu-graphics-games test:web-entry`，在 Chromium 中检查从链接进入挑战和切回前台的行为。

同一份 H5 构建也可交给离线 App 壳，不需要另写 Swift、Java 或游戏入口：

```sh
pnpm --filter wevu-graphics-games build:ios --game monument
pnpm --filter wevu-graphics-games build:android --game monument
```

产物为 `dist/ios/Monument.app`（iOS 模拟器）和 `dist/android/Monument.apk`（本地签名）。两者用 `dev.wevu.monument`，不会替换《火把地牢》的 `dev.wevu.dungeon`。安装仍按上面的平台说明；《火把地牢》的 `test:ios` 和 `test:android` 存档旅程不变。

## 在 H5 中玩《榫卯营造》

构建 `@wevu/pixijs` 后运行 `pnpm --filter wevu-graphics-games build:web --mode architecture`，再通过 HTTP(S) 打开 `dist/web/architecture`。Web 和原生小游戏使用同一个 `loadBundle({ … }, { subpackage: 'roof' })`：Web 直接访问部署的 `roof/roof-tiles.png`，原生小游戏先加载分包。瓦纹未到或不可用时仍可以拼装。

## 验证

```sh
pnpm --filter wevu-graphics-games typecheck
pnpm --filter @wevu/pixijs test
pnpm --filter wevu-graphics-games exec playwright install chromium
pnpm --filter wevu-graphics-games test:render
```

浏览器检查逐款用真实 `dist` 产物打通获胜、失败和两种重开路径，并分别重玩到胜利。截图与明确的玩法结算交叉校验；不会修改小游戏状态来跳过操作。它不替代微信小游戏模拟器或真机验证。
