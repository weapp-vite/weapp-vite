# @weapp-vite/upload

在没有 `weapp-vite` 编译器的情况下，把已经构建好的小程序项目上传或预览到各平台。构建仍由你自己的工作流负责；本包负责产物校验、凭据准备、官方 SDK 调用，以及上传命令的版本/说明准备与 JSON 报告。

## 安装

```bash
pnpm add -D @weapp-vite/upload
```

六端 SDK（`miniprogram-ci`、`minidev`、`tt-ide-cli` 等）仍从你的项目依赖中解析，本包不会内置。

## 使用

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

`cwd` 与 `env` 默认取当前工作目录和 `process.env`；`projectPath`、`outDir` 为相对路径时以 `cwd` 为基准。需要读取项目 `.env` 时，先用 `loadUploadEnv` 加载再合并进 `env`。

上传前会校验平台项目文件的代码目录指向本次产物，不会读取旧目录。`action` 传入 `'preview'` 时生成预览二维码。

低层 API（`validateUploadProject`、`prepareUpload`、`executeUpload`、`loadUploadEnv`、`resolveUploadTimeout`）也已导出，便于自定义进度、超时与中断处理。CLI 适配所需的 `prepareAutoUploadMetadata`（`--bump`/`--git-desc`）与 `outputUploadReport`（JSON 报告）同样可用。

凭据通过环境变量或项目 `.env` 文件提供；各平台的变量名与 `weapp-vite upload` 一致。
