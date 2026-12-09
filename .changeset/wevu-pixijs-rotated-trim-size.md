---
"@wevu/pixijs": patch
---

fix(pixijs): 兼容旋转裁边图集的两种宽高写法

导入 PixiJS 格式图集时，旋转帧可接受 `spriteSourceSize` 的转正宽高或打包宽高，无需手改导出文件。混写宽高和越界裁边仍会报错，绘制与拾取尺寸不变。
