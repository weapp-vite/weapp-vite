# 第三方软件声明

weapp-vite 不再打包 Chokidar 或 readdirp。开发服务器与构建器使用的文件监听由宿主 Vite/Rolldown 自带实现提供，其声明和许可证随宿主分发。仓库内的 Chokidar 补丁只用于本工作区的宿主监听验证。
