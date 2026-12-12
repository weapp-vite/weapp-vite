---
"@wevu/pixijs": patch
---

fix(pixijs): Web 素材区间读取不再等待完整文件

H5 和 App WebView 的 `loadBytes(source, { position, length })` 在支持响应流的浏览器中读到所需字节即返回；既有小游戏接口和服务端配置不变。
