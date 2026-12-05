---
"@mpcore/simulator": patch
---

fix(simulator): 支持 rpx 尺寸的滚动内容盒和固定宽度的横向 flex 行

滚动范围按窗口宽度换算内联 rpx 尺寸，支持多块纵向堆叠和明确开启 `enable-flex` 的不缩放横向布局。未知样式布局不做推测。
