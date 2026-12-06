# Wevu Graphics 微信小游戏集

12 个独立小游戏，复用 `@wevu/pixijs`。每款有自己的 `game.js`，由小游戏宿主通过 `wx.createCanvas()`、触摸事件和帧循环运行；不需要小程序页面、DOM 适配层、服务器或第三方素材。

| 玩法参考 | 本地游戏 | 入口 | 操作 |
| --- | --- | --- | --- |
| [纪念碑谷](https://79cyydskkncr4.space.mcode.cn) | 浮阶谜径 | `monument` · WebGL | 转动桥面，连起道路，走到出口。 |
| [二次元](https://9i2lqy2aeg4ls.space.mcode.cn) | 章鱼行情 | `anime` · 2D | 在虚构市场买卖潮珠，六日后达到积分目标。 |
| [火把地牢](https://itb5cu1qdcmzt.space.mcode.cn) | 火把地牢 | `dungeon` · 2D | 点相邻地砖，先找火盆，再找到出口。 |
| [杀戮尖塔](https://xiikkqf10i7ug.space.mcode.cn) | 余烬尖塔 | `spire` · 2D | 用能量打出攻击和格挡牌，击败守灵。 |
| [炉石传说](https://is66ab09u5kbm.space.mcode.cn) | 炉边对决 | `hearth` · 2D | 选牌、部署到三路、结束回合，攻破对方炉火。 |
| [骗子酒馆](https://cg7xa5px3xa0z.space.mcode.cn) | 雾杯酒馆 | `tavern` · 2D | 扣牌或质疑对手；只有质疑才揭牌。 |
| [跑跑卡丁车](https://e2qa0iq2onzzx.space.mcode.cn) | 弯道冲线 | `kart` · WebGL | 触摸按钮开赛和换道；支持加速度计的手机开赛后可左右倾斜换道；微信 PC 支持方向键或 A/W/D、Enter 重开。 |
| [小丑牌](https://v9z4yl6jxyagf.space.mcode.cn) | 章鱼牌 | `joker` · 2D | 保留、换牌、提交牌型，在有限手数内达标。 |
| [饥荒](https://3ucnkzwf0yxo5.space.mcode.cn) | 荒野入夜 | `survival` · 2D | 采浆果和木柴，吃饱、生火，熬到天亮。 |
| [DNF](https://t1s8ki9ejttuy.space.mcode.cn) | 旧日地下城 | `dnf` · 2D | 左右移动，在攻击范围内清完两波敌人。 |
| [CS](https://8uwxf5lpdsnk3.space.mcode.cn) | 靶场对抗 | `training` · 2D | 同时点多个亮靶会独立计分并播放音效；结算时保存最高纪录。 |
| [中式建筑](https://18mk0v09gq0cf.space.mcode.cn) | 榫卯营造 | `architecture` · WebGL | 按正确顺序放置构件，搭完楼阁。 |

这是各自可玩的一局玩法示例，不是原作移植；没有联机、商业化、真实交易或账号功能。

## 构建和导入

```sh
pnpm --filter @wevu/pixijs build
pnpm --filter wevu-graphics-games build
```

微信开发者工具选择「小游戏 → 导入」，目录选择 `apps/wevu-graphics-games/dist/<入口>`。默认产物使用本地体验标识；若工具要求小游戏 AppID、或者需要真机预览，用已授权的**小游戏** AppID 重新构建，不要用普通小程序 AppID。

游戏使用 `wx.getWindowInfo()`，基础库至少需要 2.20.1；WebGL 游戏还要求设备支持带深度缓冲的 WebGL 1。

```sh
WEVU_MINIGAME_APPID=你的小游戏AppID pnpm --filter wevu-graphics-games build
```

只构建单款时，将入口加在命令末尾，例如 `pnpm --filter wevu-graphics-games build monument`。

需要随包发布的素材放在 `public/<入口>/`。例如 `public/dungeon/assets/torch.png` 由 Vite 放进 `dist/dungeon/assets/torch.png`；游戏中通过 `loadImage('assets/torch.png')` 使用，不依赖外部下载。

《榫卯营造》的瓦纹随 `roof/` 原生分包发布，`roof/game.js` 导出图片在游戏包中的路径。主包不等分包就能绘制并开始拼装；加载完成后两层屋顶共用贴图，下载或图片失败时仍可用纯色通关。

## 验证

```sh
pnpm --filter wevu-graphics-games typecheck
pnpm --filter @wevu/pixijs test
pnpm --filter wevu-graphics-games exec playwright install chromium
pnpm --filter wevu-graphics-games test:render
```

浏览器检查逐款用真实 `dist` 产物打通获胜、失败和两种重开路径，并分别重玩到胜利。截图与明确的玩法结算交叉校验；不会修改小游戏状态来跳过操作。它不替代微信小游戏模拟器或真机验证。
