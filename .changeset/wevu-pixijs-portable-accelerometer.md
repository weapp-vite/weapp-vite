---
"@wevu/pixijs": minor
---

feat(pixijs): 支持抖音和支付宝小游戏体感输入

沿用 `@wevu/pixijs/game` 的 `accelerometer.onSample()`，由抖音移动端和支付宝提供原始三轴数据。切后台及停止时释放采样；抖音 PC 或缺少完整接口时不启动传感器。《弯道冲线》按倾斜比例换道，不依赖宿主使用的量纲。
