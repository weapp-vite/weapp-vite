---
title: '@weapp-vite/upload'
description: 在不运行 weapp-vite 编译器时上传或预览已经构建好的小程序项目。
keywords: [weapp-vite, upload, preview, ci, miniprogram]
---

# @weapp-vite/upload

`@weapp-vite/upload` 负责上传与预览的执行层：校验已构建产物、准备凭据并调用目标平台的官方 SDK，同时提供上传命令的版本/说明准备与 JSON 报告。构建仍由你自己的工作流负责，因此可以在 CI、脚本或其他构建器中使用，不需要安装或启动 `weapp-vite` 编译器。

## 安装与使用

```bash
pnpm add -D @weapp-vite/upload
```

```ts
import { uploadProject } from '@weapp-vite/upload'

await uploadProject({
  platform: 'weapp',
  // 含 project.config.json 的项目目录
  projectPath: 'miniprogram',
  // 可选：实际产物目录；省略时与 projectPath 相同
  outDir: 'miniprogram/dist',
  appid: 'wx...',
  version: '1.2.3',
  desc: 'ci release',
})
```

`cwd` 与 `env` 默认取当前工作目录和 `process.env`；`projectPath`、`outDir` 为相对路径时以 `cwd` 为基准。需要读取项目 `.env` 时，先用 `loadUploadEnv` 加载再合并进 `env`；各平台变量名与 `weapp-vite upload` 一致。

## 边界

- 六端官方 SDK（`miniprogram-ci`、`minidev`、`tt-ide-cli` 等）从你的项目依赖中解析，本包不内置。
- 上传前会校验平台项目文件的代码目录指向本次产物并包含 `app.json`，不会读取旧目录。
- `action` 传入 `'preview'` 时生成预览二维码；上传只产生开发版本，不自动提审或正式发布。
- 低层 API（`validateUploadProject`、`prepareUpload`、`executeUpload`、`loadUploadEnv`、`resolveUploadTimeout`）也已导出，便于自定义进度、超时与中断处理。CLI 适配所需的 `prepareAutoUploadMetadata`（`--bump`/`--git-desc`）与 `outputUploadReport`（JSON 报告）同样可用。
